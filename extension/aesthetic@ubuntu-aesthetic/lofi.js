// Botão "Lofi" no menu rápido. Fala com o player pelo MPRIS; não toca nada aqui.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { QuickMenuToggle, SystemIndicator } from 'resource:///org/gnome/shell/ui/quickSettings.js';
import { Slider } from 'resource:///org/gnome/shell/ui/slider.js';

const BUS_NAME = 'org.mpris.MediaPlayer2.UbuntuStyleLofi';
const OBJ = '/org/mpris/MediaPlayer2';
const IFACE = 'org.mpris.MediaPlayer2.Player';
const ICON = 'audio-x-generic-symbolic';
const APP_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'ubuntu-aesthetic', 'app']);
const PLAYER = GLib.build_filenamev([APP_DIR, 'lofi-player.js']);
const PREFS = GLib.build_filenamev([GLib.get_user_config_dir(), 'ubuntu-aesthetic', 'lofi.json']);
const CATALOG = GLib.build_filenamev([GLib.get_user_cache_dir(), 'ubuntu-aesthetic', 'lofi-catalog.json']);

function readJSON(path) {
    try {
        const [, b] = GLib.file_get_contents(path);
        return JSON.parse(new TextDecoder().decode(b)) ?? {};
    } catch {
        return {};
    }
}

function spawn(argv) {
    try {
        Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
    } catch (e) {
        console.warn(`ubuntu-aesthetic: ${e.message}`);
    }
}

const Toggle = GObject.registerClass(
class Toggle extends QuickMenuToggle {
    _init(owner) {
        super._init({ title: 'Lofi', iconName: ICON, toggleMode: false });
        this.name = 'aesthetic-lofi';
        this._owner = owner;
        this.menu.setHeader(ICON, 'Lofi', 'Música só em áudio, direto do YouTube');

        // Volume só da música.
        const volItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        volItem.add_child(new St.Icon({ icon_name: 'audio-volume-medium-symbolic', style_class: 'popup-menu-icon' }));
        this._slider = new Slider(readJSON(PREFS).volume ?? 0.6);
        this._slider.x_expand = true;
        this._sliderId = this._slider.connect('notify::value', () => owner.setVolume(this._slider.value));
        volItem.add_child(this._slider);
        this.menu.addMenuItem(volItem);

        this._list = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addMenuItem(this._list);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Próxima', () => owner.call('Next'));
        this.menu.addAction('Parar', () => owner.call('Stop'));
        this.menu.addAction('Abrir Ubuntu Style', () => spawn(['gjs', '-m', GLib.build_filenamev([APP_DIR, 'ubuntu-aesthetic.js'])]));

        this.connect('clicked', () => owner.playPause());
        this.menu.connect('open-state-changed', (_m, open) => open && this._fillList());
    }

    setVolume(v) {
        this._slider.block_signal_handler(this._sliderId);
        this._slider.value = v;
        this._slider.unblock_signal_handler(this._sliderId);
    }

    _fillList() {
        this._list.removeAll();
        const prefs = readJSON(PREFS);
        const catalog = readJSON(CATALOG);
        const mixes = catalog[`${prefs.category ?? 'lofi'}:mix`]?.items ?? [];
        const items = [...(prefs.favorites ?? []).map(t => ({ ...t, fav: true })), ...mixes.slice(0, 5)];
        if (!items.length)
            this._list.addMenuItem(new PopupMenu.PopupMenuItem('Dê play para carregar as rádios', { reactive: false }));
        for (const t of items) {
            const label = `${t.fav ? '★ ' : ''}${t.title}`;
            this._list.addAction(label.length > 48 ? `${label.slice(0, 47)}…` : label,
                () => this._owner.start(['--play', t.id]));
        }
    }
});

const Indicator = GObject.registerClass(
class Indicator extends SystemIndicator {
    _init(owner) {
        super._init();
        this.name = 'aesthetic-lofi-indicator';
        this._icon = this._addIndicator();
        this._icon.icon_name = ICON;
        this._icon.visible = false;
        this.toggle = new Toggle(owner);
        this.quickSettingsItems.push(this.toggle);
    }

    setPlaying(playing) {
        this._icon.visible = playing;
    }
});

export class LofiToggle {
    enable() {
        if (!GLib.file_test(PLAYER, GLib.FileTest.EXISTS))
            return; // app não instalado: botão escondido
        this._indicator = new Indicator(this);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
        this._cancel = new Gio.Cancellable();
        Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION, Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            null, BUS_NAME, OBJ, IFACE, this._cancel, (_o, res) => {
                try {
                    this._proxy = Gio.DBusProxy.new_for_bus_finish(res);
                } catch {
                    return;
                }
                this._proxyIds = [
                    this._proxy.connect('g-properties-changed', () => this._sync()),
                    this._proxy.connect('notify::g-name-owner', () => this._sync()),
                ];
                this._sync();
            });
    }

    disable() {
        this._cancel?.cancel();
        this._proxyIds?.forEach(id => this._proxy.disconnect(id));
        this._indicator?.quickSettingsItems.forEach(i => i.destroy());
        this._indicator?.destroy();
        this._indicator = this._proxy = this._proxyIds = this._cancel = null;
    }

    _prop(name) {
        return this._proxy?.get_cached_property(name)?.recursiveUnpack();
    }

    _sync() {
        const t = this._indicator?.toggle;
        if (!t)
            return;
        const running = !!this._proxy?.g_name_owner;
        const status = running ? this._prop('PlaybackStatus') : 'Stopped';
        const title = running ? this._prop('Metadata')?.['xesam:title'] : null;
        t.checked = status === 'Playing';
        t.subtitle = title ?? (status === 'Paused' ? 'Pausado' : null);
        this._indicator.setPlaying(status === 'Playing');
        const vol = this._prop('Volume');
        if (running && typeof vol === 'number')
            t.setVolume(vol);
    }

    start(args) {
        spawn(['gjs', '-m', PLAYER, ...args]);
    }

    call(method) {
        if (this._proxy?.g_name_owner)
            this._proxy.call(method, null, Gio.DBusCallFlags.NONE, -1, null, null);
    }

    playPause() {
        if (this._proxy?.g_name_owner)
            this.call('PlayPause');
        else
            this.start(['--resume']);
    }

    setVolume(v) {
        if (this._proxy?.g_name_owner) {
            this._proxy.call('org.freedesktop.DBus.Properties.Set',
                new GLib.Variant('(ssv)', [IFACE, 'Volume', new GLib.Variant('d', v)]),
                Gio.DBusCallFlags.NONE, -1, null, null);
        }
    }
}
