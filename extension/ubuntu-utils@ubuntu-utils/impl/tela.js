// Tela flutuante: mantém a janela do player (app/tela/tela.js) por cima das outras e lembra onde ela ficou.
// No Wayland só o Shell pode fazer isso; o player só pede pelas chaves tela-pinned e tela-sticky.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const TELA_APP_ID = 'io.github.ubuntu_utils.Tela';
const MARGIN = 24;

// GNOME 49+ trocou get_maximized() por is_maximized().
const isMaximized = w => w.is_maximized ? w.is_maximized() : w.get_maximized() !== 0;
const isTela = w => w?.get_gtk_application_id?.() === TELA_APP_ID || w?.get_wm_class?.() === TELA_APP_ID;

export class TelaAbove {
    constructor(settings) {
        this._settings = settings;
    }

    enable() {
        this._windows = new Map();
        this._pending = new Map();
        this._saveId = 0;
        this._signals = [
            [global.display, global.display.connect('window-created', (_d, w) => this._track(w))],
            [this._settings, this._settings.connect('changed::tela-sticky', () => this._applyAll())],
            [this._settings, this._settings.connect('changed::tela-pinned', () => this._applyAll())],
        ];
        for (const actor of global.get_window_actors())
            this._track(actor.meta_window, true);
    }

    disable() {
        if (this._saveId)
            GLib.source_remove(this._saveId);
        for (const [obj, id] of this._signals)
            obj.disconnect(id);
        for (const [w, id] of this._pending)
            w.disconnect(id);
        for (const [w, ids] of this._windows) {
            ids.forEach(id => w.disconnect(id));
            if (w.is_above()) w.unmake_above();
        }
        this._windows = null;
        this._pending = null;
        this._signals = null;
    }

    _track(w, existing = false) {
        if (!w || this._windows.has(w))
            return;
        // O app id do GTK chega um pouco depois de "window-created".
        if (!existing && !w.get_gtk_application_id() && !w.get_wm_class()) {
            if (!this._pending.has(w)) {
                this._pending.set(w, w.connect('notify::gtk-application-id', () => {
                    w.disconnect(this._pending.get(w));
                    this._pending.delete(w);
                    this._track(w);
                }));
            }
            return;
        }
        if (!isTela(w))
            return;
        const ids = [
            w.connect('position-changed', () => this._queueSave(w)),
            w.connect('size-changed', () => this._queueSave(w)),
            w.connect('unmanaged', () => {
                this._windows?.get(w)?.forEach(i => w.disconnect(i));
                this._windows?.delete(w);
            }),
        ];
        this._windows.set(w, ids);
        if (!existing)
            this._place(w);
        this._apply(w);
    }

    _apply(w) {
        const pinned = this._settings.get_boolean('tela-pinned');
        if (pinned && !w.is_above()) w.make_above();
        else if (!pinned && w.is_above()) w.unmake_above();
        const sticky = this._settings.get_boolean('tela-sticky');
        if (sticky && !w.is_on_all_workspaces()) w.stick();
        else if (!sticky && w.is_on_all_workspaces()) w.unstick();
    }

    _applyAll() {
        for (const w of this._windows.keys())
            this._apply(w);
    }

    // Abre onde estava da última vez; na primeira vez, no canto inferior direito.
    _place(w) {
        const [x, y, width, height] = this._settings.get_value('tela-geometry').deepUnpack();
        const monitor = Main.layoutManager.primaryIndex;
        const area = w.get_work_area_for_monitor(monitor);
        const fits = width > 0 && height > 0 && Main.layoutManager.monitors.some(m =>
            x >= m.x && y >= m.y && x + width <= m.x + m.width && y + height <= m.y + m.height);
        const firstFrame = w.connect('shown', () => {
            w.disconnect(firstFrame);
            if (fits) {
                w.move_resize_frame(true, x, y, width, height);
            } else {
                const r = w.get_frame_rect();
                w.move_frame(true, area.x + area.width - r.width - MARGIN, area.y + area.height - r.height - MARGIN);
            }
        });
    }

    _queueSave(w) {
        if (this._saveId)
            GLib.source_remove(this._saveId);
        this._saveId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
            this._saveId = 0;
            if (this._windows?.has(w) && !isMaximized(w) && !w.is_fullscreen()) {
                const r = w.get_frame_rect();
                this._settings.set_value('tela-geometry', new GLib.Variant('(iiii)', [r.x, r.y, r.width, r.height]));
            }
            return GLib.SOURCE_REMOVE;
        });
    }
}
