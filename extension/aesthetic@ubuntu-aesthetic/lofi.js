// Bloco "Ubuntu Style" na barra de cima: player de lofi (via MPRIS) e chaves do visual.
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

const BUS_NAME = 'org.mpris.MediaPlayer2.UbuntuStyleLofi';
const OBJ = '/org/mpris/MediaPlayer2';
const IFACE = 'org.mpris.MediaPlayer2.Player';
const APP_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'ubuntu-aesthetic', 'app']);
const PLAYER = GLib.build_filenamev([APP_DIR, 'lofi-player.js']);
const APP = GLib.build_filenamev([APP_DIR, 'ubuntu-aesthetic.js']);
const PREFS = GLib.build_filenamev([GLib.get_user_config_dir(), 'ubuntu-aesthetic', 'lofi.json']);
const CATEGORIES = [['lofi', 'Lofi hip hop'], ['jazz', 'Jazz lofi'], ['chillhop', 'Chillhop'],
    ['synthwave', 'Synthwave'], ['sleep', 'Para dormir']];
const VISUAL = [['panel', 'Barra transparente'], ['blur', 'Blur no overview'], ['dock', 'Dock central e oculto']];
const MAX_TITLE = 22;

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

function readPrefs() {
    try {
        const [, b] = GLib.file_get_contents(PREFS);
        return JSON.parse(new TextDecoder().decode(b)) ?? {};
    } catch {
        return {};
    }
}

function spawn(argv) {
    try {
        return Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    } catch (e) {
        console.warn(`ubuntu-aesthetic: ${e.message}`);
        return null;
    }
}

const shorten = (t, n) => t.length > n ? `${t.slice(0, n - 1)}…` : t;

const Block = GObject.registerClass(
class Block extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Ubuntu Style');
        this.add_style_class_name('aesthetic-block');
        const box = new St.BoxLayout({ style_class: 'aesthetic-block-box' });
        this._icon = new St.Icon({ icon_name: 'audio-x-generic-symbolic', style_class: 'system-status-icon' });
        this._title = new St.Label({ y_align: Clutter.ActorAlign.CENTER, visible: false, style_class: 'aesthetic-block-title' });
        box.add_child(this._icon);
        box.add_child(this._title);
        this.add_child(box);
        this._buildMenu();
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
        this._switches = {};
        for (const [part, label] of VISUAL) {
            const item = new PopupMenu.PopupSwitchMenuItem(label, false);
            item.connect('toggled', (_i, on) => spawn(['gjs', '-m', APP, '--set', part, on ? 'on' : 'off']));
            this._switches[part] = item;
            this.menu.addMenuItem(item);
        }
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Abrir Ubuntu Style', () => spawn(['gjs', '-m', APP]), 'preferences-system-symbolic');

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

    _sync() {
        const running = !!this._proxy?.g_name_owner;
        const get = n => this._proxy?.get_cached_property(n)?.recursiveUnpack();
        const status = running ? get('PlaybackStatus') : 'Stopped';
        const title = running ? get('Metadata')?.['xesam:title'] : null;
        const channel = running ? get('Metadata')?.['xesam:artist']?.[0] : null;
        const playing = status === 'Playing';
        this._title.text = title ? shorten(title, MAX_TITLE) : '';
        this._title.visible = !!title && status !== 'Stopped';
        this._icon.icon_name = playing ? 'media-playback-start-symbolic' : 'audio-x-generic-symbolic';
        this._playBtn.icon_name = playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        this._nowTitle.text = title ? shorten(title, 44) : 'Nada tocando';
        this._nowChannel.text = channel ?? (running ? 'Carregando…' : 'Escolha uma categoria');
        const vol = get('Volume');
        if (running && typeof vol === 'number') {
            this._syncing = true;
            this._slider.value = vol;
            this._syncing = false;
        }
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
        this._proxy?.disconnectObject(this);
        this._proxy = null;
        this._switches = null;
        super.destroy();
    }
});

export class LofiToggle {
    enable() {
        if (!GLib.file_test(PLAYER, GLib.FileTest.EXISTS))
            return; // app não instalado
        this._block = new Block();
        Main.panel.addToStatusArea('ubuntu-style', this._block, 0, 'right');
    }

    disable() {
        this._block?.destroy();
        this._block = null;
    }
}
