// Blur estático do papel de parede atrás do overview (um ator por monitor).
// Shell.BlurMode.ACTOR borra só o próprio papel de parede: é calculado quando
// a imagem muda, não a cada quadro, e só existe dentro do overviewGroup.
import Shell from 'gi://Shell';

import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const RADIUS = 30;
const BRIGHTNESS = 0.6;
const FOLDER_CLASS = 'aesthetic-blur';

export class OverviewBlur {
    enable() {
        this._managers = [];
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this._rebuild());
        Main.layoutManager.overviewGroup.add_style_class_name(FOLDER_CLASS);
        this._rebuild();
    }

    disable() {
        Main.layoutManager.disconnect(this._monitorsId);
        this._destroyManagers();
        Main.layoutManager.overviewGroup.remove_style_class_name(FOLDER_CLASS);
        this._managers = null;
    }

    _rebuild() {
        this._destroyManagers();
        const group = Main.layoutManager.overviewGroup;
        Main.layoutManager.monitors.forEach((_m, i) => {
            const manager = new Background.BackgroundManager({
                container: group,
                monitorIndex: i,
                controlPosition: true,
            });
            const style = () => this._style(manager.backgroundActor, i);
            style();
            // Troca de papel de parede cria um ator novo.
            const id = manager.connect('changed', style);
            this._managers.push([manager, id]);
        });
    }

    _style(actor, index) {
        actor.name = `aesthetic-blur-${index}`;
        actor.add_effect(new Shell.BlurEffect({
            mode: Shell.BlurMode.ACTOR,
            radius: RADIUS,
            brightness: BRIGHTNESS,
        }));
        actor.get_parent()?.set_child_below_sibling(actor, null);
    }

    _destroyManagers() {
        for (const [manager, id] of this._managers) {
            manager.disconnect(id);
            manager.destroy();
        }
        this._managers = [];
    }
}
