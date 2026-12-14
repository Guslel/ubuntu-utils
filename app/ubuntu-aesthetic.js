#!/usr/bin/env -S gjs -m
// Ubuntu Aesthetic: liga/desliga o visual (barra, blur, dock).
// Uso: ubuntu-aesthetic.js [--version | --off]
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import System from 'system';

import { Core, realBackends, UUID } from './core.js';

const VERSION = '1.0';
const APP_ID = 'io.github.ubuntu_aesthetic.App';
const appDir = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const args = ARGV;

if (args.includes('--version')) {
    print(`ubuntu-aesthetic ${VERSION}`);
    System.exit(0);
}

const backends = realBackends(appDir);
const core = new Core(backends);

if (args.includes('--off')) {
    core.setAll(false);
    Gio.Settings.sync();
    System.exit(0);
}

const { default: Adw } = await import('gi://Adw?version=1');
const { default: Gtk } = await import('gi://Gtk?version=4.0');

const PARTS = [
    ['panel', 'Barra de cima transparente'],
    ['blur', 'Blur no overview e pastas'],
    ['dock', 'Dock central, oculto e transparente'],
];

const app = new Adw.Application({ application_id: APP_ID });

app.connect('activate', () => {
    if (app.active_window) {
        app.active_window.present();
        return;
    }

    const banner = new Adw.Banner({ title: 'Saia e entre na sessão para terminar de aplicar.' });
    const group = new Adw.PreferencesGroup();
    const main = new Adw.SwitchRow({ title: 'Visual aesthetic' });
    group.add(main);
    const rows = new Map();
    for (const [part, title] of PARTS) {
        const row = new Adw.SwitchRow({ title });
        rows.set(part, row);
        group.add(row);
    }

    let syncing = false;
    const refresh = (needsRelogin = false) => {
        syncing = true;
        const st = core.state();
        for (const [part, row] of rows) {
            if (st[part] === null) {
                row.sensitive = false;
                row.subtitle = 'Ubuntu Dock não encontrado';
                row.active = false;
            } else {
                row.active = st[part];
            }
        }
        main.active = [...rows].every(([part, row]) => st[part] === null || row.active);
        const pending = (st.panel || st.blur) && !backends.extensions.shellKnows(UUID);
        banner.revealed = needsRelogin || pending;
        syncing = false;
    };

    const act = fn => {
        if (syncing)
            return;
        const r = fn();
        Gio.Settings.sync();
        refresh(r.needsRelogin);
    };
    main.connect('notify::active', () => act(() => core.setAll(main.active)));
    for (const [part, row] of rows)
        row.connect('notify::active', () => act(() => core.setPart(part, row.active)));

    const page = new Adw.PreferencesPage();
    page.add(group);
    const header = new Adw.HeaderBar({ title_widget: new Adw.WindowTitle({ title: 'Ubuntu Aesthetic' }) });
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    box.append(header);
    box.append(banner);
    box.append(page);

    const win = new Adw.ApplicationWindow({
        application: app,
        title: 'Ubuntu Aesthetic',
        default_width: 420,
        default_height: 360,
        content: box,
    });
    refresh();
    win.present();
});

await app.runAsync([System.programInvocationName]);
