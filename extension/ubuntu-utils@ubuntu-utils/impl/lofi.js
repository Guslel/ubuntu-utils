// Bloco "Ubuntu Utils" na barra de cima: player de lofi (via MPRIS) e chaves do visual.
// Não toca nada aqui: o áudio fica no processo lofi-player.js.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { Slider } from 'resource:///org/gnome/shell/ui/slider.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';

const BUS_NAME = 'org.mpris.MediaPlayer2.UbuntuUtilsLofi';
const OBJ = '/org/mpris/MediaPlayer2';
const IFACE = 'org.mpris.MediaPlayer2.Player';
const APP_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'ubuntu-utils', 'app']);
const PLAYER = GLib.build_filenamev([APP_DIR, 'lofi-player.js']);
const APP = GLib.build_filenamev([APP_DIR, 'ubuntu-utils.js']);
const PREFS = GLib.build_filenamev([GLib.get_user_config_dir(), 'ubuntu-utils', 'lofi.json']);
const CATEGORIES = [['lofi', 'Lofi hip hop'], ['jazz', 'Jazz lofi'], ['chillhop', 'Chillhop'],
    ['synthwave', 'Synthwave'], ['sleep', 'Para dormir']];
const VISUAL = [['panel', 'Barra transparente'], ['blur', 'Blur no overview'], ['dock', 'Dock central e oculto']];
const MAX_TITLE = 22;
const ICON_MODES = [['random', 'Aleatório (muda a cada música)'], ['cat', 'Gatinho 8-bit'], ['disc', 'Disco girando'],
    ['eq', 'Equalizador'], ['notes', 'Notinhas'], ['cassette', 'Fita cassete'], ['ghost', 'Fantasminha'],
    ['slime', 'Geleinha'], ['heart', 'Coração batendo'], ['frog', 'Sapinho pulando'], ['penguin', 'Pinguim gingando'], ['skull', 'Caveirinha'],
    ['icon', 'Ícone normal']];
// Ícones de 4 quadros (icons/<id>-<n>.svg, gerados por tools/gen-icons.js); o disco gira.
const FRAME_ANIMS = ['cat', 'eq', 'notes', 'cassette', 'ghost', 'slime', 'heart', 'frog', 'penguin', 'skull'];
const ANIMATED = [...FRAME_ANIMS, 'disc'];

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

function readPrefs() {
    try {
        const [, b] = GLib.file_get_contents(PREFS);
        return JSON.parse(new TextDecoder().decode(b)) ?? {};
    } catch {
        return {};
    }
}

// Favoritar a música atual: mesmo formato do app (lofi/catalog.js toggleFavorite).
function toggleFavorite(t) {
    const prefs = readPrefs();
    prefs.favorites ??= [];
    const on = !prefs.favorites.some(f => f.id === t.id);
    if (on)
        prefs.favorites.push({ id: t.id, title: t.title ?? t.id, channel: t.channel ?? '', duration: null, thumb: null, live: !!t.live });
    else
        prefs.favorites = prefs.favorites.filter(f => f.id !== t.id);
    GLib.mkdir_with_parents(GLib.path_get_dirname(PREFS), 0o755);
    GLib.file_set_contents(PREFS, JSON.stringify(prefs));
    return on;
}

const isFavorite = id => (readPrefs().favorites ?? []).some(f => f.id === id);
const starIcon = on => on ? 'starred-symbolic' : 'non-starred-symbolic';

function spawn(argv) {
    try {
        return Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    } catch (e) {
        console.warn(`ubuntu-utils: ${e.message}`);
        return null;
    }
}

const shorten = (t, n) => t.length > n ? `${t.slice(0, n - 1)}…` : t;

const Block = GObject.registerClass(
class Block extends PanelMenu.Button {
    _init(settings, path) {
        super._init(0.5, 'Ubuntu Utils');
        this._settings = settings;
        const icon = n => Gio.FileIcon.new(Gio.File.new_for_path(`${path}/icons/${n}.svg`));
        this._frames = Object.fromEntries(FRAME_ANIMS.map(n => [n, [0, 1, 2, 3].map(i => icon(`${n}-${i}`))]));
        this._disc = icon('disc');
        this.add_style_class_name('aesthetic-block');
        const box = new St.BoxLayout({ style_class: 'aesthetic-block-box' });
        this._icon = new St.Icon({ icon_name: 'audio-x-generic-symbolic', style_class: 'system-status-icon' });
        this._title = new St.Label({ y_align: Clutter.ActorAlign.CENTER, visible: false, style_class: 'aesthetic-block-title' });
        box.add_child(this._icon);
        box.add_child(this._title);
        this.add_child(box);
        this._icon.set_pivot_point(0.5, 0.5);
        this._settings.connectObject('changed::panel-icon', () => this._sync(), this);
        this._buildMenu();
        this._buildTile();
        this._cancel = new Gio.Cancellable();
        Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION, Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            null, BUS_NAME, OBJ, IFACE, this._cancel, (_o, res) => {
                try {
                    this._proxy = Gio.DBusProxy.new_for_bus_finish(res);
                } catch {
                    return;
                }
                this._proxy.connectObject('g-properties-changed', () => this._sync(),
                    'notify::g-name-owner', () => this._sync(), this);
                this._sync();
            });
    }

    _buildMenu() {
        // Tocando agora
        const now = new PopupMenu.PopupBaseMenuItem({ activate: false, style_class: 'aesthetic-now' });
        const col = new St.BoxLayout({ vertical: true, x_expand: true, style: 'spacing: 6px;' });
        this._nowTitle = new St.Label({ text: 'Nada tocando', style_class: 'aesthetic-now-title' });
        this._nowChannel = new St.Label({ text: 'Escolha uma categoria', style_class: 'aesthetic-now-channel' });
        const controls = new St.BoxLayout({ x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 12px;' });
        const button = (icon, cb) => {
            const b = new St.Button({ style_class: 'icon-button', can_focus: true,
                child: new St.Icon({ icon_name: icon, icon_size: 16 }) });
            b.connect('clicked', cb);
            return b;
        };
        controls.add_child(button('media-skip-backward-symbolic', () => this._call('Previous')));
        this._playBtnWidget = button('media-playback-start-symbolic', () => this._playPause());
        this._playBtn = this._playBtnWidget.child;
        controls.add_child(this._playBtnWidget);
        controls.add_child(button('media-skip-forward-symbolic', () => this._call('Next')));
        controls.add_child(button('media-playback-stop-symbolic', () => this._call('Stop')));
        this._starBtn = button('non-starred-symbolic', () => this._toggleStar());
        this._starBtn.accessible_name = 'Favoritar';
        controls.add_child(this._starBtn);
        const volRow = new St.BoxLayout({ style: 'spacing: 8px;' });
        volRow.add_child(new St.Icon({ icon_name: 'audio-volume-medium-symbolic', icon_size: 16 }));
        this._slider = new Slider(readPrefs().volume ?? 0.6);
        this._slider.x_expand = true;
        this._slider.connectObject('notify::value', () => !this._syncing && this._setVolume(this._slider.value), this);
        volRow.add_child(this._slider);
        col.add_child(this._nowTitle);
        col.add_child(this._nowChannel);
        col.add_child(controls);
        col.add_child(volRow);
        now.add_child(col);
        this._lofiSection = new PopupMenu.PopupMenuSection();
        this._lofiSection.addMenuItem(now);

        this._categories = new PopupMenu.PopupSubMenuMenuItem('Categorias', true);
        this._categories.icon.icon_name = 'view-list-symbolic';
        for (const [id, name] of CATEGORIES)
            this._categories.menu.addAction(name, () => this._start(['--category', id]));
        this._lofiSection.addMenuItem(this._categories);
        this._favorites = new PopupMenu.PopupSubMenuMenuItem('Favoritos', true);
        this._favorites.icon.icon_name = 'starred-symbolic';
        this._lofiSection.addMenuItem(this._favorites);
        this.menu.addMenuItem(this._lofiSection);

        this._lofiOff = new PopupMenu.PopupMenuItem('Lofi removido — ativar no app');
        this._lofiOff.connect('activate', () => spawn(['gjs', '-m', APP]));
        this.menu.addMenuItem(this._lofiOff);

        // Visual
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Visual'));
        const iconMenu = new PopupMenu.PopupSubMenuMenuItem('Ícone da música', true);
        iconMenu.icon.icon_name = 'emoji-people-symbolic';
        this._iconItems = ICON_MODES.map(([mode, label]) => {
            const preview = this._frames[mode]?.[0] ?? (mode === 'disc' ? this._disc
                : Gio.ThemedIcon.new(mode === 'random' ? 'media-playlist-shuffle-symbolic' : 'audio-x-generic-symbolic'));
            const item = iconMenu.menu.addAction(label, () => this._settings.set_string('panel-icon', mode), preview);
            item.mode = mode;
            return item;
        });
        this.menu.addMenuItem(iconMenu);
        this._switches = {};
        for (const [part, label] of VISUAL) {
            const item = new PopupMenu.PopupSwitchMenuItem(label, false);
            item.connect('toggled', (_i, on) => spawn(['gjs', '-m', APP, '--set', part, on ? 'on' : 'off']));
            this._switches[part] = item;
            this.menu.addMenuItem(item);
        }
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Abrir Ubuntu Utils', () => spawn(['gjs', '-m', APP]), 'preferences-system-symbolic');

        this.menu.connect('open-state-changed', (_m, open) => open && this._refreshMenu());
    }

    async _refreshMenu() {
        const prefs = readPrefs();
        this._favorites.menu.removeAll();
        const favs = prefs.favorites ?? [];
        if (!favs.length)
            this._favorites.menu.addMenuItem(new PopupMenu.PopupMenuItem('Nenhum favorito', { reactive: false }));
        for (const t of favs)
            this._favorites.menu.addAction(shorten(t.title ?? t.id, 40), () => this._start([t.live ? '--live' : '--play', t.id]));
        this._lofiSection.actor.visible = !prefs.disabled;
        this._lofiOff.visible = !!prefs.disabled;
        // Estado do visual vem do app (mesma lógica de backup).
        const p = spawn(['gjs', '-m', APP, '--state']);
        if (!p)
            return;
        try {
            const [out] = await p.communicate_utf8_async(null, null);
            const st = JSON.parse(out);
            for (const [part] of VISUAL) {
                const sw = this._switches?.[part];
                if (!sw)
                    return; // bloco destruído enquanto esperava
                sw.setToggleState(!!st[part]);
                sw.setSensitive(st[part] !== null);
            }
        } catch {}
    }

    // Bloco do player dentro do menu rápido (Wi-Fi, modo avião...), abaixo dos botões.
    _buildTile() {
        const tile = new St.BoxLayout({ style_class: 'aesthetic-qs-tile', x_expand: true });
        const info = new St.Button({ x_expand: true, can_focus: true, style_class: 'aesthetic-qs-info' });
        const row = new St.BoxLayout({ style: 'spacing: 10px;' });
        this._tileIcon = new St.Icon({ icon_name: 'audio-x-generic-symbolic', icon_size: 24, y_align: Clutter.ActorAlign.CENTER });
        const col = new St.BoxLayout({ vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER });
        this._tileTitle = new St.Label({ text: 'Lofi', style_class: 'aesthetic-now-title' });
        this._tileSub = new St.Label({ text: 'Nada tocando', style_class: 'aesthetic-now-channel' });
        col.add_child(this._tileTitle);
        col.add_child(this._tileSub);
        row.add_child(this._tileIcon);
        row.add_child(col);
        info.child = row;
        info.connect('clicked', () => {
            Main.panel.statusArea.quickSettings?.menu.close();
            this.menu.open();
        });
        tile.add_child(info);
        const button = (icon, cb) => {
            const b = new St.Button({ style_class: 'icon-button', can_focus: true, y_align: Clutter.ActorAlign.CENTER,
                child: new St.Icon({ icon_name: icon, icon_size: 16 }) });
            b.connect('clicked', cb);
            tile.add_child(b);
            return b;
        };
        button('media-skip-backward-symbolic', () => this._call('Previous'));
        this._tilePlay = button('media-playback-start-symbolic', () => this._playPause()).child;
        button('media-skip-forward-symbolic', () => this._call('Next'));
        this._tileStar = button('non-starred-symbolic', () => this._toggleStar()).child;
        this.tile = tile;
    }

    _sync() {
        const running = !!this._proxy?.g_name_owner;
        const get = n => this._proxy?.get_cached_property(n)?.recursiveUnpack();
        const status = running ? get('PlaybackStatus') : 'Stopped';
        const title = running ? get('Metadata')?.['xesam:title'] : null;
        const channel = running ? get('Metadata')?.['xesam:artist']?.[0] : null;
        const playing = status === 'Playing';
        const md = running ? get('Metadata') ?? {} : {};
        const id = /[?&]v=([\w-]{11})/.exec(md['xesam:url'] ?? '')?.[1];
        this._track = id && status !== 'Stopped' ? { id, title, channel, live: !!md['ubuntuutils:live'] } : null;
        const fav = !!this._track && isFavorite(id);
        this._starBtn.child.icon_name = starIcon(fav);
        this._starBtn.visible = !!this._track;
        if (this._tileStar) {
            this._tileStar.icon_name = starIcon(fav);
            this._tileStar.get_parent().visible = !!this._track;
        }
        this._title.text = title ? shorten(title, MAX_TITLE) : '';
        this._title.visible = !!title && status !== 'Stopped';
        this._setAnimation(playing, title);
        this._playBtn.icon_name = playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        if (this._tileTitle) {
            this._tileTitle.text = title ? shorten(title, 30) : 'Lofi';
            this._tileSub.text = channel ?? (running ? 'Carregando…' : 'Nada tocando');
            this._tilePlay.icon_name = this._playBtn.icon_name;
            this._tileIcon.icon_name = playing ? 'media-playback-start-symbolic' : 'audio-x-generic-symbolic';
        }
        this._nowTitle.text = title ? shorten(title, 44) : 'Nada tocando';
        this._nowChannel.text = channel ?? (running ? 'Carregando…' : 'Escolha uma categoria');
        const vol = get('Volume');
        if (running && typeof vol === 'number') {
            this._syncing = true;
            this._slider.value = vol;
            this._syncing = false;
        }
    }

    // Gatinho: troca 4 quadros (250 ms). Disco: uma rotação feita pela GPU. Só enquanto toca.
    _setAnimation(playing, track) {
        let mode = this._settings.get_string('panel-icon');
        for (const item of this._iconItems)
            item.setOrnament(item.mode === mode ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
        if (mode === 'random') {
            // Sorteia um ícone diferente do atual a cada música nova.
            if (!this._randPick || (track && track !== this._randTrack)) {
                const pool = ANIMATED.filter(m => m !== this._randPick);
                this._randPick = pool[Math.floor(Math.random() * pool.length)];
            }
            if (track)
                this._randTrack = track;
            mode = this._randPick;
        }
        const key = playing ? mode : 'stopped';
        if (key === this._animKey)
            return;
        this._animKey = key;
        this._stopAnimation();
        const frames = this._frames[key];
        if (frames) {
            let f = 0;
            this._icon.gicon = frames[0];
            this._frameId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                f = (f + 1) % 4;
                this._icon.gicon = frames[f];
                return GLib.SOURCE_CONTINUE;
            });
        } else if (key === 'disc') {
            this._icon.gicon = this._disc;
            this._icon.rotation_angle_z = 0;
            this._icon.ease({ rotation_angle_z: 360, duration: 1800, mode: Clutter.AnimationMode.LINEAR, repeatCount: -1 });
        } else {
            this._icon.icon_name = playing ? 'media-playback-start-symbolic' : 'audio-x-generic-symbolic';
        }
    }

    _stopAnimation() {
        if (this._frameId)
            GLib.source_remove(this._frameId);
        this._frameId = 0;
        this._icon.remove_all_transitions();
        this._icon.rotation_angle_z = 0;
    }

    _toggleStar() {
        if (!this._track)
            return;
        toggleFavorite(this._track);
        this._sync();
    }

    _start(args) {
        spawn(['gjs', '-m', PLAYER, ...args]);
    }

    _call(method) {
        if (this._proxy?.g_name_owner)
            this._proxy.call(method, null, Gio.DBusCallFlags.NONE, -1, null, null);
    }

    _playPause() {
        if (this._proxy?.g_name_owner)
            this._call('PlayPause');
        else
            this._start(['--resume']);
    }

    _setVolume(v) {
        if (!this._proxy?.g_name_owner)
            return;
        this._proxy.call('org.freedesktop.DBus.Properties.Set',
            new GLib.Variant('(ssv)', [IFACE, 'Volume', new GLib.Variant('d', v)]),
            Gio.DBusCallFlags.NONE, -1, null, null);
    }

    destroy() {
        this._cancel?.cancel();
        this._stopAnimation();
        this._settings.disconnectObject(this);
        this._proxy?.disconnectObject(this);
        this._proxy = null;
        this._switches = null;
        this._tileTitle = null;
        super.destroy();
    }
});

export class LofiToggle {
    constructor(settings, path) {
        this._settings = settings;
        this._path = path;
    }

    enable() {
        if (!GLib.file_test(PLAYER, GLib.FileTest.EXISTS))
            return; // app não instalado
        this._block = new Block(this._settings, this._path);
        Main.panel.addToStatusArea('ubuntu-utils', this._block, 0, 'right');
        this._indicator = new QuickSettings.SystemIndicator();
        this._indicator.quickSettingsItems.push(this._block.tile);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator, 2);
    }

    disable() {
        this._indicator?.quickSettingsItems.forEach(i => i.destroy());
        this._indicator?.destroy();
        this._indicator = null;
        this._block?.destroy();
        this._block = null;
    }
}
