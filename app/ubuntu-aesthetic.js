#!/usr/bin/env -S gjs -m
// Ubuntu Style: visual (barra, blur, dock) e lofi.
// Uso: ubuntu-aesthetic.js [--version | --off]
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import System from 'system';

import { Core, realBackends } from './core.js';

const VERSION = '2.0';
const APP_ID = 'io.github.ubuntu_aesthetic.App';
const appDir = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);

if (ARGV.includes('--version')) {
    print(`ubuntu-aesthetic ${VERSION}`);
    System.exit(0);
}

const backends = realBackends(appDir);
const core = new Core(backends);

// Usado pelo bloco da barra: --state imprime o estado; --set <parte> on|off muda uma parte.
if (ARGV.includes('--state')) {
    const { Lofi, realLofiBackends, lofiEnabled } = await import('./lofi/catalog.js');
    print(JSON.stringify({ ...core.state(), lofiEnabled: lofiEnabled(new Lofi(realLofiBackends())) }));
    System.exit(0);
}
if (ARGV.includes('--set')) {
    const [part, value] = ARGV.slice(ARGV.indexOf('--set') + 1);
    if (!['panel', 'blur', 'dock', 'lofi'].includes(part) || !['on', 'off'].includes(value)) {
        printerr('uso: --set panel|blur|dock|lofi on|off');
        System.exit(2);
    }
    core.setPart(part, value === 'on');
    Gio.Settings.sync();
    System.exit(0);
}

if (ARGV.includes('--off')) {
    core.setAll(false);
    if (core.state().lofi)
        core.setPart('lofi', false);
    Gio.Settings.sync();
    System.exit(0);
}

const { default: Adw } = await import('gi://Adw?version=1');
const { default: Gtk } = await import('gi://Gtk?version=4.0');
const { visualPage } = await import('./pages/visual.js');
const { lofiPage } = await import('./pages/lofi.js');
const { aboutPage } = await import('./pages/about.js');

const SECTIONS = [
    ['visual', 'Visual', 'applications-graphics-symbolic'],
    ['lofi', 'Lofi', 'audio-x-generic-symbolic'],
    ['about', 'Sobre', 'help-about-symbolic'],
];

const app = new Adw.Application({ application_id: APP_ID });

app.connect('activate', () => {
    if (app.active_window)
        return app.active_window.present();

    const overlay = new Adw.ToastOverlay();
    const toast = text => overlay.add_toast(new Adw.Toast({ title: GLib.markup_escape_text(text, -1), timeout: 4 }));

    const visual = visualPage({ core, backends, appDir });
    const pages = {
        visual,
        lofi: lofiPage({ core, appDir, toast, refreshVisual: () => visual.refresh() }),
        about: aboutPage({ version: VERSION, toast }),
    };

    const split = new Adw.NavigationSplitView({ min_sidebar_width: 200, max_sidebar_width: 240 });
    const list = new Gtk.ListBox({ css_classes: ['navigation-sidebar'] });
    for (const [, label, icon] of SECTIONS) {
        const row = new Gtk.Box({ spacing: 12, margin_top: 6, margin_bottom: 6, margin_start: 6 });
        row.append(new Gtk.Image({ icon_name: icon }));
        row.append(new Gtk.Label({ label, xalign: 0 }));
        list.append(row);
    }
    list.connect('row-activated', (_l, row) => {
        split.content = pages[SECTIONS[row.get_index()][0]];
        split.show_content = true;
    });
    const sideView = new Adw.ToolbarView({ content: list });
    sideView.add_top_bar(new Adw.HeaderBar());
    split.sidebar = new Adw.NavigationPage({ title: 'Ubuntu Style', child: sideView });
    const startAt = Math.max(0, SECTIONS.findIndex(([id]) => id === ARGV[ARGV.indexOf('--page') + 1]));
    split.content = pages[SECTIONS[startAt][0]];
    list.select_row(list.get_row_at_index(startAt));

    overlay.child = split;
    const win = new Adw.ApplicationWindow({
        application: app, title: 'Ubuntu Style', content: overlay,
        default_width: 820, default_height: 580, width_request: 360, height_request: 400,
    });
    const bp = new Adw.Breakpoint({ condition: Adw.BreakpointCondition.parse('max-width: 640sp') });
    bp.add_setter(split, 'collapsed', true);
    win.add_breakpoint(bp);

    const css = new Gtk.CssProvider();
    css.load_from_string('.lofi-art { border-radius: 12px; }');
    Gtk.StyleContext.add_provider_for_display(win.get_display(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    win.present();
});

await app.runAsync([System.programInvocationName]);
