import { PanelTransparency } from './panel.js';
import { OverviewBlur } from './blur.js';
import { LofiToggle } from './lofi.js';
import { TelaAbove } from './tela.js';

// Cada parte liga/desliga ao vivo pela sua chave no GSettings.
const PARTS = [
    ['panel-transparent', PanelTransparency],
    ['overview-blur', OverviewBlur],
    ['lofi-quick-toggle', LofiToggle],
    ['tela-enabled', TelaAbove],
];

// Código real da extensão. O extension.js só carrega esta pasta (ver deploy.sh).
export default class Impl {
    constructor(ext) {
        this._ext = ext;
    }

    enable() {
        this._settings = this._ext.getSettings();
        this._parts = new Map();
        this._settingsIds = PARTS.map(([key, Part]) => {
            const sync = () => this._sync(key, Part);
            sync();
            return this._settings.connect(`changed::${key}`, sync);
        });
    }

    disable() {
        this._settingsIds.forEach(id => this._settings.disconnect(id));
        for (const part of this._parts.values())
            part.disable();
        this._parts = null;
        this._settingsIds = null;
        this._settings = null;
    }

    _sync(key, Part) {
        const want = this._settings.get_boolean(key);
        const part = this._parts.get(key);
        if (want && !part) {
            const p = new Part(this._settings, this._ext.path);
            p.enable();
            this._parts.set(key, p);
        } else if (!want && part) {
            part.disable();
            this._parts.delete(key);
        }
    }
}
