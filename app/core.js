// Lógica do app: liga/desliga cada parte do visual, com backup por parte.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const UUID = 'ubuntu-utils@ubuntu-utils';
export const EXT_SCHEMA = 'org.gnome.shell.extensions.ubuntu-utils';
export const DOCK_SCHEMA = 'org.gnome.shell.extensions.dash-to-dock';
export const THIRD_PARTY = { panel: 'transparent-top-bar@zhanghai.me', blur: 'blur-my-shell@aunetx' };
const EXT_KEYS = { panel: 'panel-transparent', blur: 'overview-blur', lofi: 'lofi-quick-toggle', tela: 'tela-enabled' };

const V = (t, v) => new GLib.Variant(t, v);
export const DOCK_VALUES = {
    'dock-position': V('s', 'BOTTOM'),
    'extend-height': V('b', false),
    'dock-fixed': V('b', false),
    'autohide': V('b', true),
    'intellihide': V('b', false),
    'transparency-mode': V('s', 'FIXED'),
    'background-opacity': V('d', 0.0),
    'customize-alphas': V('b', true),
    'min-alpha': V('d', 0.0),
    'max-alpha': V('d', 0.0),
    'dash-max-icon-size': V('i', 40),
    'show-delay': V('d', 0.1),
    'hide-delay': V('d', 0.2),
};

export class Core {
    constructor({ settings, extensions, backupStore, extensionSource }) {
        this._s = settings;
        this._ext = extensions;
        this._store = backupStore;
        this._source = extensionSource;
    }

    state() {
        const extOn = this._ext.isEnabled(UUID) && this._s.hasSchema(EXT_SCHEMA);
        const key = part => {
            try {
                return extOn && this._s.get(EXT_SCHEMA, EXT_KEYS[part]).get_boolean();
            } catch {
                return false; // extensão instalada é de uma versão sem essa chave
            }
        };
        return { panel: key('panel'), blur: key('blur'), dock: this._dockState(), lofi: key('lofi'), tela: key('tela') };
    }

    setAll(on) {
        let needsRelogin = false;
        for (const part of ['panel', 'blur', 'dock']) {
            const dock = part === 'dock' ? this._dockState() : undefined;
            if (dock === null)
                continue;
            // Desligar tudo não reseta um dock que o app nunca configurou.
            if (!on && dock === false && !this._store.load().dock)
                continue;
            needsRelogin = this.setPart(part, on).needsRelogin || needsRelogin;
        }
        return { needsRelogin };
    }

    setPart(part, on) {
        if (part === 'dock')
            return this._setDock(on);
        return on ? this._extPartOn(part) : this._extPartOff(part);
    }

    _dockState() {
        if (!this._s.hasSchema(DOCK_SCHEMA))
            return null;
        return Object.entries(DOCK_VALUES).every(([k, v]) => this._s.get(DOCK_SCHEMA, k).equal(v));
    }

    _setDock(on) {
        if (!this._s.hasSchema(DOCK_SCHEMA))
            return { needsRelogin: false };
        const backup = this._store.load();
        if (on) {
            if (!backup.dock) {
                backup.dock = {};
                for (const k of Object.keys(DOCK_VALUES))
                    backup.dock[k] = this._s.get(DOCK_SCHEMA, k).print(true);
                this._store.save(backup);
            }
            for (const [k, v] of Object.entries(DOCK_VALUES))
                this._s.set(DOCK_SCHEMA, k, v);
        } else {
            for (const k of Object.keys(DOCK_VALUES)) {
                const saved = backup.dock?.[k];
                if (saved === undefined)
                    this._s.reset(DOCK_SCHEMA, k);
                else
                    this._s.set(DOCK_SCHEMA, k, GLib.Variant.parse(null, saved, null, null));
            }
            delete backup.dock;
            this._store.save(backup);
        }
        return { needsRelogin: false };
    }

    _extPartOn(part) {
        const backup = this._store.load();
        const third = THIRD_PARTY[part];
        if (third && !backup[part]) {
            backup[part] = { thirdPartyWasEnabled: this._ext.isEnabled(third) };
            this._store.save(backup);
        }
        this._ext.install(this._source);
        const wasOn = this._ext.isEnabled(UUID);
        if (!wasOn) {
            // Extensão nova ou desligada: só a parte pedida começa ligada.
            for (const [p, k] of Object.entries(EXT_KEYS))
                if (p !== 'lofi') this._s.set(EXT_SCHEMA, k, V('b', false));
        }
        this._s.set(EXT_SCHEMA, EXT_KEYS[part], V('b', true));
        if (third && this._ext.isEnabled(third))
            this._ext.disable(third);

        let needsRelogin = false;
        if (!wasOn) {
            if (this._ext.shellKnows(UUID)) {
                this._ext.enable(UUID);
            } else {
                this._ext.addToEnabledList(UUID);
                needsRelogin = true;
            }
        }
        return { needsRelogin };
    }

    _extPartOff(part) {
        const backup = this._store.load();
        if (this._s.hasSchema(EXT_SCHEMA)) {
            this._s.set(EXT_SCHEMA, EXT_KEYS[part], V('b', false));
            const anyOn = Object.values(EXT_KEYS).some(k => this._s.get(EXT_SCHEMA, k).get_boolean());
            if (!anyOn && this._ext.isEnabled(UUID))
                this._ext.disable(UUID);
        }
        if (backup[part]?.thirdPartyWasEnabled)
            this._ext.enable(THIRD_PARTY[part]);
        delete backup[part];
        this._store.save(backup);
        return { needsRelogin: false };
    }
}

// ---- Implementações reais ----

function run(argv) {
    try {
        const p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
        p.wait(null);
        return p.get_successful();
    } catch {
        return false;
    }
}

export function realBackends(appDir) {
    const extDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions', UUID]);
    const backupPath = GLib.build_filenamev([GLib.get_user_config_dir(), 'ubuntu-utils', 'backup.json']);
    const shell = new Gio.Settings({ schema_id: 'org.gnome.shell' });
    const cache = new Map();

    const lookup = id => {
        if (id === EXT_SCHEMA) {
            const dir = GLib.build_filenamev([extDir, 'schemas']);
            if (!GLib.file_test(GLib.build_filenamev([dir, 'gschemas.compiled']), GLib.FileTest.EXISTS))
                return null;
            const src = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
            return src.lookup(id, false);
        }
        return Gio.SettingsSchemaSource.get_default().lookup(id, true);
    };
    const obj = id => {
        if (!cache.has(id)) {
            const schema = lookup(id);
            if (!schema)
                return null;
            cache.set(id, new Gio.Settings({ settings_schema: schema }));
        }
        return cache.get(id);
    };

    const settings = {
        hasSchema: id => !!obj(id),
        get: (id, k) => obj(id).get_value(k),
        set: (id, k, v) => obj(id).set_value(k, v),
        reset: (id, k) => obj(id).reset(k),
    };

    const list = key => shell.get_strv(key);
    const extensions = {
        isEnabled: u => list('enabled-extensions').includes(u) && !list('disabled-extensions').includes(u),
        shellKnows: u => run(['gnome-extensions', 'info', u]),
        enable: u => {
            if (!run(['gnome-extensions', 'enable', u]))
                extensions.addToEnabledList(u);
        },
        disable: u => {
            if (!run(['gnome-extensions', 'disable', u]))
                shell.set_strv('enabled-extensions', list('enabled-extensions').filter(x => x !== u));
        },
        addToEnabledList: u => {
            const en = list('enabled-extensions');
            if (!en.includes(u))
                shell.set_strv('enabled-extensions', [...en, u]);
            shell.set_strv('disabled-extensions', list('disabled-extensions').filter(x => x !== u));
        },
        install: src => {
            GLib.mkdir_with_parents(extDir, 0o755);
            run(['bash', GLib.build_filenamev([src, '..', 'deploy.sh']), src, extDir]);
        },
    };

    const backupStore = {
        load: () => {
            try {
                const [, bytes] = GLib.file_get_contents(backupPath);
                const o = JSON.parse(new TextDecoder().decode(bytes));
                return o && typeof o === 'object' ? o : {};
            } catch {
                return {};
            }
        },
        save: o => {
            GLib.mkdir_with_parents(GLib.path_get_dirname(backupPath), 0o755);
            GLib.file_set_contents(backupPath, JSON.stringify(o, null, 2));
        },
    };

    const extensionSource = GLib.build_filenamev([appDir, '..', 'extension', UUID]);
    return { settings, extensions, backupStore, extensionSource };
}
