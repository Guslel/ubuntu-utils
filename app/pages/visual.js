// Página "Visual": barra, blur e dock.
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import { UUID } from '../core.js';

const PARTS = [
    ['panel', 'Barra de cima transparente', 'Escurece quando uma janela encosta nela'],
    ['blur', 'Blur no overview e pastas', 'Papel de parede desfocado ao abrir o overview'],
    ['dock', 'Dock central, oculto e transparente', 'Aparece ao passar o mouse na borda de baixo'],
];

export function visualPage({ core, backends, appDir }) {
    const banner = new Adw.Banner({ title: 'Saia e entre na sessão para terminar de aplicar.' });
    const prefs = new Adw.PreferencesPage();

    const previewGroup = new Adw.PreferencesGroup();
    const picture = Gtk.Picture.new_for_file(Gio.File.new_for_path(GLib.build_filenamev([appDir, 'preview.svg'])));
    picture.set({ height_request: 200, content_fit: Gtk.ContentFit.CONTAIN, css_classes: ['card'] });
    previewGroup.add(picture);
    prefs.add(previewGroup);

    const mainGroup = new Adw.PreferencesGroup();
    const main = new Adw.SwitchRow({ title: 'Visual completo', subtitle: 'Liga ou desliga tudo de uma vez' });
    mainGroup.add(main);
    prefs.add(mainGroup);

    const partsGroup = new Adw.PreferencesGroup({ title: 'Partes' });
    const rows = new Map();
    for (const [part, title, subtitle] of PARTS) {
        const row = new Adw.SwitchRow({ title, subtitle });
        rows.set(part, row);
        partsGroup.add(row);
    }
    prefs.add(partsGroup);

    let syncing = false;
    const refresh = (needsRelogin = false) => {
        syncing = true;
        const st = core.state();
        for (const [part, row] of rows) {
            if (st[part] === null) {
                row.set({ sensitive: false, subtitle: 'Ubuntu Dock não encontrado', active: false });
            } else {
                row.active = st[part];
            }
        }
        main.active = [...rows].every(([part, row]) => st[part] === null || row.active);
        const pending = (st.panel || st.blur || st.lofi) && !backends.extensions.shellKnows(UUID);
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
    refresh();

    const view = new Adw.ToolbarView({ content: prefs });
    view.add_top_bar(new Adw.HeaderBar({ show_title: true }));
    view.add_top_bar(banner);
    const page = new Adw.NavigationPage({ title: 'Visual', tag: 'visual', child: view });
    page.refresh = refresh;
    return page;
}
