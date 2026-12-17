// Página "Tela flutuante": componente de vídeo (baixar/remover), ligar/desligar e opções da janela.
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import { EXT_SCHEMA, UUID } from '../core.js';
import { hasDeps, hasCodec, installDeps, removableDeps, removeDeps, setLauncher, launcherExists, quitPlayer, parseLink } from '../tela/common.js';

const SHORTCUTS = [
    ['<Control>v', 'Toca o link copiado'],
    ['<Control><Shift>v', 'Põe o link copiado na fila'],
    ['<Control>t', 'Liga ou desliga "sempre por cima"'],
    ['<Control>Up <Control>Down', 'Mais ou menos transparente'],
    ['<Control>n', 'Próximo da fila'],
    ['<Control>l', 'Fila e recentes'],
    ['<Control>f', 'Tela cheia'],
];

export function telaPage({ core, backends, appDir, toast }) {
    const player = GLib.build_filenamev([appDir, 'tela', 'tela.js']);
    const openPlayer = (args = []) => {
        try {
            Gio.Subprocess.new(['gjs', '-m', player, ...args], Gio.SubprocessFlags.NONE);
        } catch (e) {
            toast(`Não consegui abrir: ${e.message}`);
        }
    };
    const ext = {
        ok: () => backends.settings.hasSchema(EXT_SCHEMA),
        get: k => backends.settings.get(EXT_SCHEMA, k).get_boolean(),
        set: (k, v) => backends.settings.set(EXT_SCHEMA, k, new GLib.Variant('b', v)),
    };

    const banner = new Adw.Banner({ title: 'Saia e entre na sessão para a janela ficar por cima.' });
    const prefs = new Adw.PreferencesPage({
        description: 'Uma janelinha para vídeos do YouTube que fica por cima das outras. Cole um link e pronto.',
    });

    // ---- componentes ----
    const depsGroup = new Adw.PreferencesGroup({ title: 'Componentes' });
    const webRow = new Adw.ActionRow({ title: 'Componente de vídeo', subtitle: 'Verificando…' });
    const webBtn = new Gtk.Button({ valign: Gtk.Align.CENTER });
    webRow.add_suffix(webBtn);
    const codecRow = new Adw.ActionRow({ title: 'Codec H.264 (opcional)' });
    const codecBtn = new Gtk.Button({ label: 'Baixar', valign: Gtk.Align.CENTER });
    codecRow.add_suffix(codecBtn);
    depsGroup.add(webRow);
    depsGroup.add(codecRow);
    prefs.add(depsGroup);

    // ---- função ----
    const mainGroup = new Adw.PreferencesGroup({ title: 'Função' });
    const enabledRow = new Adw.SwitchRow({ title: 'Tela flutuante', subtitle: 'Mostra no menu de apps e deixa a janela por cima' });
    const pinnedRow = new Adw.SwitchRow({ title: 'Sempre por cima', subtitle: 'Também no botão de alfinete da janela (Ctrl+T)' });
    const stickyRow = new Adw.SwitchRow({ title: 'Em todos os espaços de trabalho' });
    for (const r of [enabledRow, pinnedRow, stickyRow]) mainGroup.add(r);
    prefs.add(mainGroup);

    // ---- abrir ----
    const openGroup = new Adw.PreferencesGroup();
    const linkRow = new Adw.EntryRow({ title: 'Link do YouTube (opcional)', show_apply_button: false });
    const openRow = new Adw.ButtonRow({ title: 'Abrir Tela flutuante', start_icon_name: 'media-playback-start-symbolic' });
    openRow.add_css_class('suggested-action');
    const open = () => {
        const text = linkRow.text.trim();
        if (text && !parseLink(text)) return toast('Esse link não é do YouTube');
        openPlayer(text ? [text] : []);
        linkRow.text = '';
    };
    openRow.connect('activated', open);
    linkRow.connect('entry-activated', open);
    openGroup.add(linkRow);
    openGroup.add(openRow);
    prefs.add(openGroup);

    const keysGroup = new Adw.PreferencesGroup({ title: 'Atalhos na janela' });
    for (const [accelerator, what] of SHORTCUTS) {
        const row = new Adw.ActionRow({ title: what });
        row.add_suffix(new Gtk.ShortcutLabel({ accelerator, valign: Gtk.Align.CENTER }));
        keysGroup.add(row);
    }
    prefs.add(keysGroup);

    // ---- estado ----
    let syncing = false;
    let busy = false;
    const refresh = async () => {
        syncing = true;
        const deps = hasDeps();
        const on = !!core.state().tela && launcherExists();
        const removable = deps ? await removableDeps() : [];
        webRow.subtitle = deps ? 'Instalado' : 'Não instalado · baixa cerca de 100 KB (pede sua senha)';
        webBtn.label = deps ? 'Remover' : 'Baixar';
        webBtn.css_classes = deps ? ['destructive-action'] : ['suggested-action'];
        webBtn.visible = !deps || removable.length > 0;
        webBtn.sensitive = !busy;
        if (deps && !removable.length) webRow.subtitle = 'Instalado (já vinha no sistema ou outro app usa)';
        const codec = hasCodec();
        codecRow.subtitle = codec ? 'Instalado' : 'Sem ele alguns vídeos podem não tocar · cerca de 20 MB';
        codecBtn.visible = !codec;
        codecBtn.sensitive = !busy;

        enabledRow.sensitive = deps && !busy;
        enabledRow.subtitle = deps ? 'Mostra no menu de apps e deixa a janela por cima' : 'Baixe o componente de vídeo primeiro';
        enabledRow.active = on;
        for (const r of [pinnedRow, stickyRow]) r.sensitive = on && ext.ok();
        if (ext.ok()) {
            pinnedRow.active = ext.get('tela-pinned');
            stickyRow.active = ext.get('tela-sticky');
        }
        openGroup.sensitive = on;
        banner.revealed = on && !backends.extensions.shellKnows(UUID);
        syncing = false;
    };

    const setEnabled = on => {
        if (!on) quitPlayer();
        const r = core.setPart('tela', on);
        setLauncher(on, appDir);
        Gio.Settings.sync();
        if (r.needsRelogin) banner.revealed = true;
        toast(on ? 'Tela flutuante ligada: está no menu de apps' : 'Tela flutuante desligada');
    };

    enabledRow.connect('notify::active', () => {
        if (syncing) return;
        setEnabled(enabledRow.active);
        refresh();
    });
    pinnedRow.connect('notify::active', () => !syncing && ext.ok() && ext.set('tela-pinned', pinnedRow.active));
    stickyRow.connect('notify::active', () => !syncing && ext.ok() && ext.set('tela-sticky', stickyRow.active));

    const work = async (btn, label, fn) => {
        busy = true;
        const old = btn.label;
        btn.label = label;
        btn.sensitive = false;
        try {
            await fn();
        } finally {
            busy = false;
            btn.label = old;
            await refresh();
        }
    };

    webBtn.connect('clicked', () => {
        if (!hasDeps()) {
            work(webBtn, 'Baixando…', async () => {
                const r = await installDeps({ codec: false });
                toast(r.ok ? 'Componente instalado' : 'Instalação cancelada ou falhou');
            });
            return;
        }
        const dialog = new Adw.AlertDialog({ heading: 'Remover o componente de vídeo?',
            body: 'A Tela flutuante é desligada e o pacote gir1.2-webkit-6.0 sai do sistema. Sua fila e recentes ficam guardados.',
            close_response: 'cancel', default_response: 'cancel' });
        dialog.add_response('cancel', 'Cancelar');
        dialog.add_response('remove', 'Remover');
        dialog.set_response_appearance('remove', Adw.ResponseAppearance.DESTRUCTIVE);
        dialog.connect('response', (_d, resp) => {
            if (resp !== 'remove') return;
            work(webBtn, 'Removendo…', async () => {
                if (enabledRow.active) setEnabled(false);
                const r = await removeDeps(await removableDeps());
                toast(r.ok ? 'Componente removido' : 'Remoção cancelada ou falhou');
            });
        });
        dialog.present(prefs.get_root());
    });

    codecBtn.connect('clicked', () => work(codecBtn, 'Baixando…', async () => {
        const r = await installDeps({ codec: true });
        toast(r.ok ? 'Codec instalado' : 'Instalação cancelada ou falhou');
    }));

    const view = new Adw.ToolbarView({ content: prefs });
    view.add_top_bar(new Adw.HeaderBar());
    view.add_top_bar(banner);
    const page = new Adw.NavigationPage({ title: 'Tela flutuante', tag: 'tela', child: view });
    page.connect('showing', () => refresh());
    refresh();
    return page;
}
