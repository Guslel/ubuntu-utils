// Página "Sobre": versão, yt-dlp, pasta e desinstalação.
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import { DATA_DIR, realLofiBackends, runCommand } from '../lofi/catalog.js';

export function aboutPage({ version, toast }) {
    const { files } = realLofiBackends();
    const status = new Adw.StatusPage({ icon_name: 'io.github.ubuntu_aesthetic.App', title: 'Ubuntu Style',
        description: `Versão ${version}\nVisual leve para o Ubuntu e lofi direto do YouTube` });
    const clamp = new Adw.Clamp({ maximum_size: 520 });
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 18, margin_bottom: 32, margin_start: 12, margin_end: 12 });

    const tools = new Adw.PreferencesGroup({ title: 'Componentes' });
    const ytRow = new Adw.ActionRow({ title: 'yt-dlp', subtitle: 'Verificando…' });
    const update = new Gtk.Button({ label: 'Atualizar', valign: Gtk.Align.CENTER });
    ytRow.add_suffix(update);
    tools.add(ytRow);
    const refreshYt = async () => {
        if (!files.hasYtDlp()) {
            ytRow.subtitle = 'Ainda não baixado (é baixado ao abrir a página Lofi)';
            update.sensitive = false;
            return;
        }
        const r = await runCommand([files.ytDlp, '--version']);
        ytRow.subtitle = r.ok ? `Versão ${r.stdout.trim()}` : 'Não consegui ler a versão';
        update.sensitive = true;
    };
    update.connect('clicked', async () => {
        update.sensitive = false;
        update.label = 'Atualizando…';
        const r = await runCommand([files.ytDlp, '-U']);
        update.label = 'Atualizar';
        toast(r.ok ? 'yt-dlp atualizado' : 'Não consegui atualizar o yt-dlp');
        refreshYt();
    });
    box.append(tools);

    const actions = new Adw.PreferencesGroup();
    const folder = new Adw.ButtonRow({ title: 'Abrir pasta do app', start_icon_name: 'folder-open-symbolic' });
    folder.connect('activated', () => new Gtk.FileLauncher({ file: Gio.File.new_for_path(DATA_DIR) })
        .launch(box.get_root(), null, null));
    actions.add(folder);
    const remove = new Adw.ButtonRow({ title: 'Desinstalar Ubuntu Style', start_icon_name: 'user-trash-symbolic',
        css_classes: ['destructive-action'] });
    remove.connect('activated', () => {
        const dialog = new Adw.AlertDialog({ heading: 'Desinstalar o Ubuntu Style?',
            body: 'O visual é desfeito, a música para e o app, a extensão e as preferências são removidos.',
            close_response: 'cancel', default_response: 'cancel' });
        dialog.add_response('cancel', 'Cancelar');
        dialog.add_response('remove', 'Desinstalar');
        dialog.set_response_appearance('remove', Adw.ResponseAppearance.DESTRUCTIVE);
        dialog.connect('response', (_d, r) => {
            if (r !== 'remove') return;
            const script = GLib.build_filenamev([DATA_DIR, 'uninstall.sh']);
            try {
                Gio.Subprocess.new(['bash', script], Gio.SubprocessFlags.NONE);
                box.get_root().get_application().quit();
            } catch (e) {
                toast(`Não consegui desinstalar: ${e.message}`);
            }
        });
        dialog.present(box.get_root());
    });
    box.append(actions);
    const danger = new Adw.PreferencesGroup();
    danger.add(remove);
    box.append(danger);

    clamp.child = box;
    const content = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    content.append(status);
    content.append(clamp);
    const scroll = new Gtk.ScrolledWindow({ child: content, vexpand: true, hscrollbar_policy: Gtk.PolicyType.NEVER });
    const view = new Adw.ToolbarView({ content: scroll });
    view.add_top_bar(new Adw.HeaderBar());
    const page = new Adw.NavigationPage({ title: 'Sobre', tag: 'about', child: view });
    page.connect('showing', refreshYt);
    return page;
}
