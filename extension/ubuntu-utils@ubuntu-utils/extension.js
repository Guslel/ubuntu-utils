import GLib from 'gi://GLib';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

// Carregador fixo: o código fica numa pasta com nome novo a cada atualização (arquivo "current",
// escrito pelo deploy.sh). Pasta nova = módulo novo, então desligar e religar a extensão
// aplica a atualização sem sair da sessão.
export default class UbuntuUtils extends Extension {
    enable() {
        let dir = 'impl';
        try {
            const [, b] = GLib.file_get_contents(`${this.path}/current`);
            const name = new TextDecoder().decode(b).trim();
            if (/^v-\d+$/.test(name) && GLib.file_test(`${this.path}/${name}/main.js`, GLib.FileTest.EXISTS))
                dir = name;
        } catch {}
        const gen = this._gen = (this._gen ?? 0) + 1;
        import(`./${dir}/main.js`).then(({ default: Impl }) => {
            if (gen !== this._gen)
                return; // desligada (ou religada) enquanto carregava
            this._impl = new Impl(this);
            this._impl.enable();
        }).catch(e => console.error(`ubuntu-utils: ${e.message}`));
    }

    disable() {
        this._gen = (this._gen ?? 0) + 1;
        this._impl?.disable();
        this._impl = null;
    }
}
