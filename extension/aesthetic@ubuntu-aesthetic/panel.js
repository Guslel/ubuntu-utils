// Barra de cima transparente; volta ao fundo do tema quando uma janela encosta.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const CLASS = 'aesthetic-transparent';
const MARGIN = 5; // px lógicos

export class PanelTransparency {
    enable() {
        this._signals = [];
        this._windowSignals = new Map();
        this._idleId = 0;

        const on = (obj, sig, cb) => this._signals.push([obj, obj.connect(sig, cb)]);
        const queue = () => this._queueUpdate();

        on(Main.overview, 'showing', queue);
        on(Main.overview, 'hiding', queue);
        on(Main.sessionMode, 'updated', queue);
        on(global.workspace_manager, 'active-workspace-changed', queue);
        on(global.window_group, 'child-added', (_g, actor) => this._watch(actor));
        on(global.window_group, 'child-removed', (_g, actor) => this._unwatch(actor));

        for (const actor of global.get_window_actors())
            this._watch(actor);

        this._update();
    }

    disable() {
        if (this._idleId)
            GLib.source_remove(this._idleId);
        this._idleId = 0;
        for (const [obj, id] of this._signals)
            obj.disconnect(id);
        for (const [actor, ids] of this._windowSignals)
            ids.forEach(id => actor.disconnect(id));
        this._signals = null;
        this._windowSignals = null;
        Main.panel.remove_style_class_name(CLASS);
    }

    _watch(actor) {
        if (!(actor instanceof Meta.WindowActor) || this._windowSignals.has(actor))
            return;
        const queue = () => this._queueUpdate();
        this._windowSignals.set(actor, [
            actor.connect('notify::allocation', queue),
            actor.connect('notify::visible', queue),
        ]);
        this._queueUpdate();
    }

    _unwatch(actor) {
        const ids = this._windowSignals.get(actor);
        if (ids) {
            ids.forEach(id => actor.disconnect(id));
            this._windowSignals.delete(actor);
        }
        this._queueUpdate();
    }

    // Agrupa rajadas de eventos (arrastar janela) num único recálculo.
    _queueUpdate() {
        if (this._idleId)
            return;
        this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleId = 0;
            this._update();
            return GLib.SOURCE_REMOVE;
        });
    }

    _update() {
        let transparent = true;
        if (!Main.overview.visible && Main.sessionMode.hasWindows && Main.layoutManager.primaryMonitor) {
            const ws = global.workspace_manager.get_active_workspace();
            const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const [, panelTop] = Main.panel.get_transformed_position();
            const limit = panelTop + Main.panel.get_height() + MARGIN * scale;
            transparent = !ws.list_windows().some(w =>
                w.is_on_primary_monitor() &&
                w.showing_on_its_workspace() &&
                !w.is_hidden() &&
                w.get_window_type() !== Meta.WindowType.DESKTOP &&
                w.get_frame_rect().y < limit);
        }
        if (transparent)
            Main.panel.add_style_class_name(CLASS);
        else
            Main.panel.remove_style_class_name(CLASS);
    }
}
