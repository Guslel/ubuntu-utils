#!/usr/bin/env -S gjs -m
// Player de lofi: só áudio (GStreamer), controlado por MPRIS no D-Bus.
// Uso: lofi-player.js [--resume | --category <id> | --play <id> | --uri <uri>]
// Se já houver um player rodando, repassa o pedido a ele e sai.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gst from 'gi://Gst?version=1.0';
import System from 'system';

import { Lofi, realLofiBackends, download, CACHE_DIR, CATEGORIES, SkipTrack } from './lofi/catalog.js';

const BUS_NAME = 'org.mpris.MediaPlayer2.UbuntuUtilsLofi';
const OBJ = '/org/mpris/MediaPlayer2';
const IDLE_EXIT = 30 * 60; // s pausado
const PLAY_FLAGS = 0x2 | 0x10; // só áudio + volume por software

const IFACE = `<node>
<interface name="org.mpris.MediaPlayer2">
  <method name="Raise"/><method name="Quit"/>
  <property name="CanQuit" type="b" access="read"/><property name="CanRaise" type="b" access="read"/>
  <property name="HasTrackList" type="b" access="read"/><property name="Identity" type="s" access="read"/>
  <property name="DesktopEntry" type="s" access="read"/>
  <property name="SupportedUriSchemes" type="as" access="read"/><property name="SupportedMimeTypes" type="as" access="read"/>
</interface>
<interface name="org.mpris.MediaPlayer2.Player">
  <method name="Next"/><method name="Previous"/><method name="Pause"/><method name="PlayPause"/>
  <method name="Stop"/><method name="Play"/>
  <method name="Seek"><arg direction="in" type="x"/></method>
  <method name="SetPosition"><arg direction="in" type="o"/><arg direction="in" type="x"/></method>
  <method name="OpenUri"><arg direction="in" type="s"/></method>
  <property name="PlaybackStatus" type="s" access="read"/><property name="Rate" type="d" access="readwrite"/>
  <property name="Metadata" type="a{sv}" access="read"/><property name="Volume" type="d" access="readwrite"/>
  <property name="Position" type="x" access="read"/>
  <property name="MinimumRate" type="d" access="read"/><property name="MaximumRate" type="d" access="read"/>
  <property name="CanGoNext" type="b" access="read"/><property name="CanGoPrevious" type="b" access="read"/>
  <property name="CanPlay" type="b" access="read"/><property name="CanPause" type="b" access="read"/>
  <property name="CanSeek" type="b" access="read"/><property name="CanControl" type="b" access="read"/>
</interface>
</node>`;

function requestFromArgs(args) {
    const val = flag => args[args.indexOf(flag) + 1];
    if (args.includes('--uri')) return val('--uri');
    if (args.includes('--play')) return `lofi:track/${val('--play')}`;
    if (args.includes('--live')) return `lofi:live/${val('--live')}`;
    if (args.includes('--category')) return `lofi:category/${val('--category')}`;
    return 'lofi:resume';
}

class Player {
    constructor(loop) {
        this._loop = loop;
        this._lofi = new Lofi(realLofiBackends());
        this._prefs = this._lofi.loadPrefs();
        this._queue = [];
        this._index = -1;
        this._track = null;
        this._status = 'Stopped';
        this._idleId = 0;
        this._token = 0;
        this._req = 0;
        this._fails = 0;

        GLib.set_application_name('Ubuntu Utils Lofi');
        Gst.init(null);
        this._bin = Gst.ElementFactory.make('playbin3', 'lofi');
        this._bin.flags = PLAY_FLAGS;
        this._bin.volume = this._prefs.volume;
        const sink = GLib.getenv('LOFI_AUDIO_SINK');
        if (sink)
            this._bin.audio_sink = Gst.ElementFactory.make(sink, null);
        const bus = this._bin.get_bus();
        bus.add_signal_watch();
        bus.connect('message::eos', () => this.Next());
        bus.connect('message::error', (_b, msg) => {
            const [err] = msg.parse_error();
            printerr(`lofi: erro no áudio: ${err.message}`);
            if (this._track?.id)
                this.Next();
            else
                this.Stop();
        });

        const info = Gio.DBusNodeInfo.new_for_xml(IFACE);
        this._root = Gio.DBusExportedObject.wrapJSObject(info.interfaces[0], this._rootImpl());
        this._dbus = Gio.DBusExportedObject.wrapJSObject(info.interfaces[1], this);
    }

    export(conn) {
        this._root.export(conn, OBJ);
        this._dbus.export(conn, OBJ);
    }

    _rootImpl() {
        return {
            Raise: () => Gio.Subprocess.new(['gjs', '-m', GLib.build_filenamev([APP_DIR, 'ubuntu-utils.js'])], 0),
            Quit: () => this.Stop(),
            CanQuit: true, CanRaise: true, HasTrackList: false,
            Identity: 'Ubuntu Utils Lofi', DesktopEntry: 'io.github.ubuntu_utils.App',
            SupportedUriSchemes: ['https', 'http', 'file', 'lofi'], SupportedMimeTypes: ['audio/webm', 'audio/ogg'],
        };
    }

    // ---- MPRIS ----
    get PlaybackStatus() { return this._status; }
    get Rate() { return 1.0; }
    set Rate(_v) {}
    get MinimumRate() { return 1.0; }
    get MaximumRate() { return 1.0; }
    get Position() { return 0; }
    get CanGoNext() { return this._queue.length > 1; }
    get CanGoPrevious() { return this._index > 0; }
    get CanPlay() { return true; }
    get CanPause() { return true; }
    get CanSeek() { return false; }
    get CanControl() { return true; }
    get Volume() { return this._prefs.volume; }
    set Volume(v) {
        this._savePrefs({ volume: Math.min(1, Math.max(0, v)) });
        this._bin.volume = this._prefs.volume;
        this._changed('Volume', new GLib.Variant('d', this._prefs.volume));
    }
    get Metadata() {
        const t = this._track;
        const md = { 'mpris:trackid': new GLib.Variant('o', `/io/github/ubuntu_utils/track/${(t?.id ?? 'none').replace(/[^\w]/g, '_')}`) };
        if (t) {
            md['xesam:title'] = new GLib.Variant('s', t.title ?? '');
            md['xesam:artist'] = new GLib.Variant('as', [t.channel || 'Lofi']);
            if (/^[\w-]{11}$/.test(t.id ?? '')) {
                md['xesam:url'] = new GLib.Variant('s', `https://www.youtube.com/watch?v=${t.id}`);
                md['ubuntuutils:live'] = new GLib.Variant('b', !!t.live);
            }
            if (t.artUrl)
                md['mpris:artUrl'] = new GLib.Variant('s', t.artUrl);
        }
        return md;
    }

    Play() {
        if (!this._track)
            return void this.OpenUri('lofi:resume');
        this._bin.set_state(Gst.State.PLAYING);
        this._setStatus('Playing');
    }

    Pause() {
        if (this._status !== 'Playing')
            return;
        this._bin.set_state(Gst.State.PAUSED);
        this._setStatus('Paused');
    }

    PlayPause() {
        if (this._status === 'Playing') this.Pause();
        else this.Play();
    }

    Stop() {
        this._bin.set_state(Gst.State.NULL);
        this._setStatus('Stopped');
        this._loop.quit();
    }

    Next() {
        if (this._queue.length)
            this._playIndex((this._index + 1) % this._queue.length);
    }

    Previous() {
        if (this._index > 0)
            this._playIndex(this._index - 1);
    }

    Seek() {}
    SetPosition() {}

    OpenUri(uri) {
        this._handle(uri).catch(e => {
            printerr(`lofi: ${e.message}`);
            if (this._status === 'Stopped')
                this.Stop();
        });
    }

    // ---- lógica ----
    async _handle(uri) {
        const req = ++this._req;
        if (!uri.startsWith('lofi:')) {
            this._queue = [{ id: null, title: GLib.path_get_basename(uri), channel: '', uri }];
            return this._playIndex(0);
        }
        if (uri === 'lofi:resume' && this._track) {
            this.Play();
            return;
        }
        await this._lofi.ensureYtDlp();
        if (req !== this._req)
            return;
        const [kind, arg] = uri.slice(5).split('/');
        const category = kind === 'category' ? arg : this._prefs.category;
        const items = await this._lofi.catalog(category, { live: false });
        if (req !== this._req)
            return;
        const shuffled = items.slice().sort(() => Math.random() - 0.5);
        let first = null;
        const wanted = kind === 'track' || kind === 'live' ? arg : (kind === 'resume' ? this._prefs.lastId : null);
        if (wanted) {
            const lives = kind === 'live' ? await this._lofi.catalog(category, { live: true }) : [];
            if (req !== this._req)
                return;
            first = [...this._lofi.loadPrefs().favorites, ...lives, ...items].find(t => t.id === wanted) ??
                { id: wanted, title: wanted, channel: '', live: kind === 'live' };
        }
        this._queue = first ? [first, ...shuffled.filter(t => t.id !== first.id)] : shuffled;
        this._savePrefs({ category: CATEGORIES.some(c => c.id === category) ? category : 'lofi' });
        if (!this._queue.length)
            throw new Error('Sem músicas: verifique a internet');
        await this._playIndex(0);
    }

    async _playIndex(i) {
        const token = ++this._token;
        this._index = i;
        const track = this._queue[i];
        this._track = { ...track };
        this._changed('Metadata', new GLib.Variant('a{sv}', this.Metadata));
        try {
            const uri = track.uri ?? await this._lofi.resolve(track);
            if (token !== this._token)
                return;
            this._bin.set_state(Gst.State.NULL);
            // Componente das lives instalado com o player já aberto: relê os plugins.
            if (!Gst.ElementFactory.find('avdec_aac'))
                Gst.update_registry();
            this._bin.uri = uri;
            this._bin.set_state(Gst.State.PLAYING);
            this._setStatus('Playing');
            this._fails = 0;
            if (track.id) {
                this._savePrefs({ lastId: track.id });
                this._fetchArt(track, token);
            }
        } catch (e) {
            printerr(`lofi: ${e.message}`);
            if (token !== this._token)
                return;
            this._fails++;
            if (e instanceof SkipTrack && this._fails < this._queue.length)
                this._playIndex((i + 1) % this._queue.length);
            else
                this.Stop();
        }
        this._changed('CanGoNext', new GLib.Variant('b', this.CanGoNext));
        this._changed('CanGoPrevious', new GLib.Variant('b', this.CanGoPrevious));
    }

    async _fetchArt(track, token) {
        if (!track.thumb)
            return;
        const path = GLib.build_filenamev([CACHE_DIR, 'thumbs', `${track.id}.jpg`]);
        try {
            if (!GLib.file_test(path, GLib.FileTest.EXISTS))
                await download(track.thumb, path);
            if (token !== this._token)
                return;
            this._track.artUrl = GLib.filename_to_uri(path, null);
            this._changed('Metadata', new GLib.Variant('a{sv}', this.Metadata));
        } catch {}
    }

    _setStatus(s) {
        this._status = s;
        this._changed('PlaybackStatus', new GLib.Variant('s', s));
        if (this._idleId)
            GLib.source_remove(this._idleId);
        this._idleId = 0;
        if (s === 'Paused') {
            this._idleId = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, IDLE_EXIT, () => {
                this._idleId = 0;
                this.Stop();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    // O app também escreve neste arquivo (favoritos): relê e muda só as chaves do player.
    _savePrefs(changes) {
        this._prefs = { ...this._lofi.loadPrefs(), ...changes };
        this._lofi.savePrefs(this._prefs);
    }

    _changed(prop, variant) {
        this._dbus.emit_property_changed(prop, variant);
        this._dbus.flush();
    }
}

const APP_DIR = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const request = requestFromArgs(ARGV);
const loop = new GLib.MainLoop(null, false);
let player = null;
let owner = false;

Gio.bus_own_name(Gio.BusType.SESSION, BUS_NAME, Gio.BusNameOwnerFlags.DO_NOT_QUEUE,
    conn => {
        player = new Player(loop);
        player.export(conn);
    },
    () => {
        owner = true;
        player.OpenUri(request);
    },
    () => {
        if (owner)
            return loop.quit();
        // Já existe um player: repassa o pedido e sai.
        try {
            Gio.bus_get_sync(Gio.BusType.SESSION, null).call_sync(BUS_NAME, OBJ,
                'org.mpris.MediaPlayer2.Player', 'OpenUri', new GLib.Variant('(s)', [request]),
                null, Gio.DBusCallFlags.NONE, 2000, null);
        } catch (e) {
            printerr(`lofi: não consegui falar com o player: ${e.message}`);
        }
        loop.quit();
    });

loop.run();
System.exit(0);
