#!/usr/bin/env -S gjs -m
// Tela flutuante: janelinha de vídeo do YouTube que fica por cima das outras.
// Uso: tela.js [link do YouTube]   (com a janela aberta, o link vai para ela)
// Ficar por cima e lembrar a posição é trabalho da extensão (impl/tela.js): no Wayland o app não pode.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gdk from 'gi://Gdk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';
import Adw from 'gi://Adw?version=1';
import System from 'system';

import { TELA_APP_ID, parseLink, watchUrl, loadConfig, saveConfig, pushHistory, sameVideo, DATA } from './common.js';

let WebKit = null;
try {
    WebKit = (await import('gi://WebKit?version=6.0')).default;
} catch {}

const EXT_SCHEMA = 'org.gnome.shell.extensions.ubuntu-utils';
const EXT_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions', 'ubuntu-utils@ubuntu-utils']);
const HIDE_AFTER = 2200; // ms sem mexer o mouse até esconder a barra
const UTILS = GLib.build_filenamev([GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]), '..', 'ubuntu-utils.js']);

function extSettings() {
    try {
        const dir = GLib.build_filenamev([EXT_DIR, 'schemas']);
        const src = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
        const schema = src.lookup(EXT_SCHEMA, false);
        return schema?.has_key('tela-pinned') ? new Gio.Settings({ settings_schema: schema }) : null;
    } catch {
        return null;
    }
}

const openExternal = uri => {
    try {
        Gio.AppInfo.launch_default_for_uri(uri, null);
    } catch {}
};

// Página do player: o YouTube só aceita o player embutido dentro de uma página (aberto direto dá erro 152).
// Usa a API oficial do iframe: avisa título, fim e erro; telaTime()/telaEnded() são lidos pelo GJS.
const PLAYER_BASE = 'http://localhost/';
const playerPage = v => `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
</head><body><div id="p"></div><script>
const V = ${JSON.stringify({ id: v.id, list: v.list, start: v.start ?? 0 })};
const post = m => window.webkit.messageHandlers.tela.postMessage(m);
let player = null;
window.onYouTubeIframeAPIReady = () => {
    const vars = { autoplay: 1, playsinline: 1, rel: 0, iv_load_policy: 3, start: V.start };
    if (V.list) { vars.list = V.list; if (!V.id) vars.listType = 'playlist'; }
    player = new YT.Player('p', { width: '100%', height: '100%', videoId: V.id || undefined, playerVars: vars, events: {
        onReady: e => e.target.playVideo(),
        onStateChange: e => {
            const d = e.target.getVideoData && e.target.getVideoData();
            if (d && d.title) post('title:' + d.title);
            if (e.data === 0) post('ended');
        },
        onError: e => post('error:' + e.data),
    } });
};
window.telaTime = () => player && player.getCurrentTime ? Math.floor(player.getCurrentTime()) : 0;
window.telaEnded = () => !!(player && player.getPlayerState && player.getPlayerState() === 0);
</script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;

// Na página normal do YouTube (plano B): fim do vídeo e as mesmas funções de leitura.
const WATCH_SCRIPT = `(() => {
    const h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.tela;
    if (!h) return;
    const video = () => document.querySelector('#movie_player video');
    window.telaTime = () => { const v = video(); return v && !v.ended ? Math.floor(v.currentTime) : 0; };
    window.telaEnded = () => { const v = video(); return !!(v && v.ended); };
    const scan = () => {
        const v = video();
        if (v && !v.__tela) { v.__tela = true; v.addEventListener('ended', () => h.postMessage('ended')); }
    };
    new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
    scan();
    setTimeout(() => window.dispatchEvent(new Event('resize')), 1500);
})();`;

// Vídeos que não deixam incorporar abrem na página normal, só com o player na tela toda.
const WATCH_CSS = `
html, body, ytd-app { overflow: hidden !important; background: #000 !important; }
#masthead-container, #secondary, #below, #chat, tp-yt-app-drawer, ytd-mini-guide-renderer { display: none !important; }
#page-manager { margin: 0 !important; }
#movie_player { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 9999 !important; }
#movie_player video { width: 100vw !important; height: 100vh !important; left: 0 !important; top: 0 !important; object-fit: contain !important; }`;

const CSS = `
window.tela { background: #000; }
.tela-bar { background: linear-gradient(to bottom, alpha(black, 0.78), alpha(black, 0.0)); padding: 6px 6px 22px 12px; }
.tela-bar label.tela-title { color: white; font-weight: 600; text-shadow: 0 1px 3px black; }
.tela-bar button { color: white; min-width: 30px; min-height: 30px; padding: 0; }
.tela-bar button:hover { background: alpha(white, 0.14); }
.tela-bar button:checked { background: alpha(white, 0.22); }
.tela-home { background: #111214; }
.tela-home .tela-thumb { border-radius: 6px; }
.tela-flash { background: alpha(black, 0.72); color: white; border-radius: 999px; padding: 6px 14px; font-weight: 600; }
`;

const app = new Adw.Application({ application_id: TELA_APP_ID, flags: Gio.ApplicationFlags.HANDLES_COMMAND_LINE });
let ui = null;

app.connect('command-line', (_a, cmd) => {
    const args = cmd.get_arguments().slice(1);
    if (!ui) ui = buildWindow();
    ui.win.present();
    const link = args.map(parseLink).find(Boolean);
    if (link) ui.play(link);
    else if (!ui.current) ui.tryClipboard();
    return 0;
});

const quit = new Gio.SimpleAction({ name: 'quit' });
quit.connect('activate', () => ui ? ui.win.close() : app.quit());
app.add_action(quit);

function buildWindow() {
    Adw.StyleManager.get_default().color_scheme = Adw.ColorScheme.FORCE_DARK;
    const config = loadConfig();
    const settings = extSettings();

    const win = new Adw.ApplicationWindow({
        application: app, title: 'Tela flutuante', css_classes: ['tela'],
        default_width: 480, default_height: 270, width_request: 256, height_request: 144,
    });
    const css = new Gtk.CssProvider();
    css.load_from_string(CSS);
    Gtk.StyleContext.add_provider_for_display(win.get_display(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    win.set_opacity(config.opacity);

    const stack = new Gtk.Stack({ transition_type: Gtk.StackTransitionType.CROSSFADE, transition_duration: 150 });
    const overlay = new Gtk.Overlay({ child: stack });
    win.content = overlay;

    // ---- barra de cima (arrasta a janela) ----
    const bar = new Gtk.Box({ spacing: 2, css_classes: ['tela-bar'] });
    const handle = new Gtk.WindowHandle({ child: bar });
    const revealer = new Gtk.Revealer({ child: handle, valign: Gtk.Align.START, reveal_child: true,
        transition_type: Gtk.RevealerTransitionType.CROSSFADE, transition_duration: 180 });
    overlay.add_overlay(revealer);

    const button = (icon, tip, cb, toggle = false) => {
        const b = toggle ? new Gtk.ToggleButton({ icon_name: icon, tooltip_text: tip, css_classes: ['flat', 'circular'] })
            : new Gtk.Button({ icon_name: icon, tooltip_text: tip, css_classes: ['flat', 'circular'] });
        b.valign = Gtk.Align.CENTER;
        if (cb) b.connect(toggle ? 'toggled' : 'clicked', cb);
        return b;
    };
    const homeBtn = button('view-list-symbolic', 'Fila e recentes (Ctrl+L)', () => showHome());
    const titleLabel = new Gtk.Label({ label: 'Tela flutuante', xalign: 0, hexpand: true, ellipsize: 3,
        margin_start: 6, css_classes: ['tela-title'] });
    const nextBtn = button('media-skip-forward-symbolic', 'Próximo da fila (Ctrl+N)', () => playNext());
    const pinBtn = button('view-pin-symbolic', '', null, true);
    const syncPin = () => {
        pinBtn.active = settings ? settings.get_boolean('tela-pinned') : false;
        pinBtn.sensitive = !!settings;
        pinBtn.tooltip_text = !settings ? 'Ligue a Tela flutuante no Ubuntu Utils para ficar por cima'
            : pinBtn.active ? 'Sempre por cima: ligado (Ctrl+T)' : 'Sempre por cima: desligado (Ctrl+T)';
    };
    syncPin();
    pinBtn.connect('toggled', () => {
        if (settings && settings.get_boolean('tela-pinned') !== pinBtn.active)
            settings.set_boolean('tela-pinned', pinBtn.active);
        syncPin();
    });
    settings?.connect('changed::tela-pinned', syncPin);

    // Menu: transparência, todos os espaços de trabalho, abrir no navegador.
    const opacity = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0.3, 1, 0.05);
    opacity.set({ draw_value: false, width_request: 180 });
    opacity.set_value(config.opacity);
    opacity.connect('value-changed', () => setOpacity(opacity.get_value(), false));
    const sticky = new Gtk.CheckButton({ label: 'Em todos os espaços de trabalho', sensitive: !!settings,
        active: settings?.get_boolean('tela-sticky') ?? false });
    sticky.connect('toggled', () => settings?.set_boolean('tela-sticky', sticky.active));
    const browserBtn = new Gtk.Button({ label: 'Abrir no navegador', css_classes: ['flat'] });
    browserBtn.connect('clicked', () => {
        menu.popover.popdown();
        if (current) openExternal(watchUrl(current));
    });
    const settingsBtn = new Gtk.Button({ label: 'Ajustes da Tela flutuante', css_classes: ['flat'] });
    settingsBtn.connect('clicked', () => {
        menu.popover.popdown();
        try {
            Gio.Subprocess.new(['gjs', '-m', UTILS, '--page', 'tela'], Gio.SubprocessFlags.NONE);
        } catch {}
    });
    const menuBox = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6, margin_top: 6, margin_bottom: 6, margin_start: 6, margin_end: 6 });
    menuBox.append(new Gtk.Label({ label: 'Transparência (Ctrl+↑ / Ctrl+↓)', xalign: 0, css_classes: ['caption', 'dim-label'] }));
    menuBox.append(opacity);
    menuBox.append(sticky);
    menuBox.append(new Gtk.Separator());
    menuBox.append(browserBtn);
    menuBox.append(settingsBtn);
    const menu = new Gtk.MenuButton({ icon_name: 'view-more-symbolic', tooltip_text: 'Mais opções', css_classes: ['flat', 'circular'],
        valign: Gtk.Align.CENTER, popover: new Gtk.Popover({ child: menuBox }) });
    const closeBtn = button('window-close-symbolic', 'Fechar (Ctrl+W)', () => win.close());
    for (const w of [homeBtn, titleLabel, nextBtn, pinBtn, menu, closeBtn]) bar.append(w);

    // Aviso rápido no meio da tela ("Opacidade 80%", "Fila: +1"...)
    const flash = new Gtk.Label({ css_classes: ['tela-flash'], halign: Gtk.Align.CENTER, valign: Gtk.Align.END, margin_bottom: 16 });
    const flashRev = new Gtk.Revealer({ child: flash, transition_type: Gtk.RevealerTransitionType.CROSSFADE,
        halign: Gtk.Align.CENTER, valign: Gtk.Align.END, can_target: false });
    overlay.add_overlay(flashRev);
    let flashId = 0;
    const say = text => {
        flash.label = text;
        flashRev.reveal_child = true;
        if (flashId) GLib.source_remove(flashId);
        flashId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1600, () => {
            flashId = 0;
            flashRev.reveal_child = false;
            return GLib.SOURCE_REMOVE;
        });
    };

    const save = () => saveConfig(config);
    const setOpacity = (v, show = true) => {
        v = Math.round(Math.min(1, Math.max(0.3, v)) * 100) / 100;
        config.opacity = v;
        win.set_opacity(v);
        if (Math.abs(opacity.get_value() - v) > 0.001) opacity.set_value(v);
        if (show) say(`Opacidade ${Math.round(v * 100)}%`);
        save();
    };

    // ---- vídeo ----
    let web = null, current = null, mode = 'embed';
    if (WebKit) {
        GLib.mkdir_with_parents(DATA, 0o755);
        const session = WebKit.NetworkSession.new(GLib.build_filenamev([DATA, 'web']), GLib.build_filenamev([DATA, 'cache']));
        const ucm = new WebKit.UserContentManager();
        const watchPages = ['https://www.youtube.com/watch*'];
        ucm.add_script(WebKit.UserScript.new(WATCH_SCRIPT, WebKit.UserContentInjectedFrames.TOP_FRAME,
            WebKit.UserScriptInjectionTime.END, watchPages, null));
        ucm.add_style_sheet(WebKit.UserStyleSheet.new(WATCH_CSS, WebKit.UserContentInjectedFrames.TOP_FRAME,
            WebKit.UserStyleLevel.USER, watchPages, null));
        ucm.register_script_message_handler('tela', null);
        ucm.connect('script-message-received::tela', (_m, value) => {
            const msg = value.to_string();
            if (msg.startsWith('error:') && mode === 'embed' && current) {
                // 101/150/152/153: o dono não deixa incorporar. Abre na página normal.
                mode = 'watch';
                load();
            } else if (msg === 'ended') {
                onEnded();
            } else if (msg.startsWith('title:')) {
                setTitle(msg.slice(6));
            }
        });
        // Sem isso o WebKit bloqueia o vídeo de começar sozinho com som.
        const policies = new WebKit.WebsitePolicies({ autoplay: WebKit.AutoplayPolicy.ALLOW });
        web = new WebKit.WebView({ network_session: session, user_content_manager: ucm, website_policies: policies,
            hexpand: true, vexpand: true });
        web.set_background_color(new Gdk.RGBA({ red: 0, green: 0, blue: 0, alpha: 1 }));
        const ws = web.get_settings();
        ws.media_playback_requires_user_gesture = false;
        ws.enable_developer_extras = false;
        ws.enable_back_forward_navigation_gestures = false;
        // Links que o YouTube abre em nova janela vão para o navegador.
        web.connect('create', (_w, action) => {
            const uri = action.get_request().get_uri();
            const link = parseLink(uri);
            if (link && action.get_navigation_type() !== WebKit.NavigationType.LINK_CLICKED) play(link);
            else openExternal(uri);
            return null;
        });
        web.connect('notify::title', () => mode === 'watch' && setTitle(web.title ?? ''));
        stack.add_named(web, 'video');
    }

    function setTitle(raw) {
        const t = raw.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/, '').trim();
        if (!t || !current || /^(YouTube|www\.youtube\.com)$/i.test(t)) return;
        current.title = t;
        titleLabel.label = t;
        const h = config.history.find(x => sameVideo(x, current));
        if (h && h.title !== t) {
            h.title = t;
            save();
        }
    }

    const load = () => {
        if (mode === 'embed')
            return web.load_html(playerPage(current), PLAYER_BASE);
        web.load_uri(`${watchUrl(current)}${current.start ? `&t=${current.start}s` : ''}`);
    };

    const play = link => {
        if (!web) return say('Falta baixar o componente de vídeo no Ubuntu Utils');
        // Ao trocar de vídeo, guarda onde parou o anterior.
        rememberPosition();
        current = { id: link.id, list: link.list ?? null, start: link.start ?? 0, title: link.title ?? '' };
        mode = 'embed';
        titleLabel.label = current.title || 'Carregando…';
        pushHistory(config, { id: current.id, list: current.list, title: current.title, start: 0 });
        config.queue = config.queue.filter(q => !sameVideo(q, current));
        save();
        load();
        stack.visible_child_name = 'video';
        homeBtn.visible = true;
        scheduleHide();
        refreshHome();
    };

    const playNext = () => {
        const next = config.queue.shift();
        save();
        if (next) play(next);
        else say('A fila está vazia');
    };

    let endedId = 0;
    const onEnded = () => {
        // Numa playlist o próprio YouTube passa para o próximo; só segue a fila se parar mesmo.
        if (endedId) GLib.source_remove(endedId);
        endedId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, current?.list ? 4000 : 600, () => {
            endedId = 0;
            if (!current?.list) return GLib.SOURCE_REMOVE;
            web.evaluate_javascript('window.telaEnded ? telaEnded() : false',
                -1, null, null, null, (_w, res) => {
                    try {
                        if (web.evaluate_javascript_finish(res).to_boolean() && config.queue.length) playNext();
                    } catch {}
                });
            return GLib.SOURCE_REMOVE;
        });
        if (!current?.list && config.queue.length) playNext();
    };

    const rememberPosition = (cb = null) => {
        if (!web || !current?.id) return cb?.();
        const item = current;
        web.evaluate_javascript('window.telaTime ? telaTime() : 0',
            -1, null, null, null, (_w, res) => {
                try {
                    const t = web.evaluate_javascript_finish(res).to_int32();
                    const h = config.history.find(x => sameVideo(x, item));
                    if (h) {
                        h.start = t > 15 ? t : 0;
                        save();
                    }
                } catch {}
                cb?.();
            });
    };

    // ---- início: colar link, fila e recentes ----
    const home = new Gtk.ScrolledWindow({ hscrollbar_policy: Gtk.PolicyType.NEVER, css_classes: ['tela-home'] });
    const clamp = new Adw.Clamp({ maximum_size: 560, margin_top: 48, margin_bottom: 16, margin_start: 14, margin_end: 14 });
    const col = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 14 });
    clamp.child = col;
    home.child = clamp;
    stack.add_named(home, 'home');

    const entryRow = new Gtk.Box({ spacing: 6 });
    const entry = new Gtk.Entry({ hexpand: true, placeholder_text: 'Cole um link do YouTube', primary_icon_name: 'insert-link-symbolic' });
    const playBtn = new Gtk.Button({ icon_name: 'media-playback-start-symbolic', tooltip_text: 'Tocar agora', css_classes: ['suggested-action'] });
    const queueBtn = new Gtk.Button({ icon_name: 'list-add-symbolic', tooltip_text: 'Pôr na fila' });
    for (const w of [entry, playBtn, queueBtn]) entryRow.append(w);
    col.append(entryRow);
    const fromEntry = () => {
        const link = parseLink(entry.text);
        if (!link) {
            entry.add_css_class('error');
            say('Esse link não é do YouTube');
            return null;
        }
        entry.remove_css_class('error');
        entry.text = '';
        return link;
    };
    entry.connect('activate', () => { const l = fromEntry(); if (l) play(l); });
    entry.connect('changed', () => entry.remove_css_class('error'));
    playBtn.connect('clicked', () => { const l = fromEntry(); if (l) play(l); });
    queueBtn.connect('clicked', () => { const l = fromEntry(); if (l) enqueue(l); });

    const section = title => {
        const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6 });
        const head = new Gtk.Box();
        head.append(new Gtk.Label({ label: title, xalign: 0, hexpand: true, css_classes: ['heading'] }));
        box.append(head);
        const list = new Gtk.ListBox({ selection_mode: Gtk.SelectionMode.NONE, css_classes: ['boxed-list'] });
        box.append(list);
        col.append(box);
        return { box, head, list };
    };
    const queueSec = section('A seguir');
    const clearQueue = new Gtk.Button({ label: 'Limpar', css_classes: ['flat', 'caption'] });
    clearQueue.connect('clicked', () => { config.queue = []; save(); refreshHome(); });
    queueSec.head.append(clearQueue);
    const histSec = section('Recentes');
    const clearHist = new Gtk.Button({ label: 'Limpar', css_classes: ['flat', 'caption'] });
    clearHist.connect('clicked', () => { config.history = []; save(); refreshHome(); });
    histSec.head.append(clearHist);
    const hint = new Gtk.Label({ wrap: true, justify: Gtk.Justification.CENTER, css_classes: ['dim-label', 'caption'],
        label: 'Ctrl+V cola e toca · Ctrl+Shift+V põe na fila · Ctrl+T por cima · Ctrl+↑↓ transparência' });
    col.append(hint);

    const thumbs = new Map();
    const thumbFor = item => {
        const pic = new Gtk.Picture({ width_request: 64, height_request: 36, content_fit: Gtk.ContentFit.COVER, css_classes: ['tela-thumb'] });
        if (!item.id) return pic;
        if (thumbs.has(item.id)) {
            pic.paintable = thumbs.get(item.id);
            return pic;
        }
        fetchBytes(`https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`).then(bytes => {
            const tex = Gdk.Texture.new_from_bytes(bytes);
            thumbs.set(item.id, tex);
            pic.paintable = tex;
        }).catch(() => {});
        return pic;
    };
    const itemRow = (item, { onRemove }) => {
        const row = new Adw.ActionRow({ title: GLib.markup_escape_text(item.title || (item.id ? `youtu.be/${item.id}` : 'Playlist'), -1),
            title_lines: 1, activatable: true });
        if (item.list) row.subtitle = 'Playlist';
        else if (item.start) row.subtitle = `Continuar de ${Math.floor(item.start / 60)}:${String(item.start % 60).padStart(2, '0')}`;
        row.add_prefix(thumbFor(item));
        const del = new Gtk.Button({ icon_name: 'window-close-symbolic', tooltip_text: 'Tirar da lista', css_classes: ['flat', 'circular'], valign: Gtk.Align.CENTER });
        del.connect('clicked', onRemove);
        row.add_suffix(del);
        row.connect('activated', () => play(item));
        return row;
    };
    const fill = (sec, items, remove) => {
        sec.list.remove_all();
        sec.box.visible = items.length > 0;
        for (const it of items) sec.list.append(itemRow(it, { onRemove: () => remove(it) }));
    };
    const refreshHome = () => {
        fill(queueSec, config.queue, it => { config.queue = config.queue.filter(q => q !== it); save(); refreshHome(); });
        fill(histSec, config.history.filter(h => !current || !sameVideo(h, current)).slice(0, 12),
            it => { config.history = config.history.filter(h => h !== it); save(); refreshHome(); });
        nextBtn.visible = config.queue.length > 0;
    };

    const enqueue = async link => {
        const item = { id: link.id, list: link.list ?? null, start: link.start ?? 0, title: '' };
        if (config.queue.some(q => sameVideo(q, item))) return say('Já está na fila');
        if (!current && stack.visible_child_name === 'home' && !config.queue.length) return play(item);
        config.queue.push(item);
        save();
        refreshHome();
        say(`Na fila (${config.queue.length})`);
        item.title = await fetchTitle(item);
        if (item.title) { save(); refreshHome(); }
    };

    const showHome = () => {
        if (stack.visible_child_name === 'home' && current) {
            stack.visible_child_name = 'video';
            scheduleHide();
            return;
        }
        refreshHome();
        stack.visible_child_name = 'home';
        revealer.reveal_child = true;
        homeBtn.visible = !!current;
        if (!current) titleLabel.label = 'Tela flutuante';
        entry.grab_focus();
    };

    if (!WebKit) {
        const go = new Gtk.Button({ label: 'Abrir ajustes', halign: Gtk.Align.CENTER, css_classes: ['pill', 'suggested-action'] });
        go.connect('clicked', () => {
            Gio.Subprocess.new(['gjs', '-m', UTILS, '--page', 'tela'], Gio.SubprocessFlags.NONE);
            win.close();
        });
        const missing = new Adw.StatusPage({ icon_name: 'video-display-symbolic', title: 'Falta o componente de vídeo',
            description: 'Baixe em Ubuntu Utils → Tela flutuante.', child: go, css_classes: ['compact'] });
        stack.add_named(missing, 'missing');
        stack.visible_child_name = 'missing';
    } else {
        showHome();
    }

    // ---- barra aparece ao mexer o mouse e some sozinha no vídeo ----
    let hideId = 0;
    const scheduleHide = () => {
        if (hideId) GLib.source_remove(hideId);
        hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, HIDE_AFTER, () => {
            hideId = 0;
            if (stack.visible_child_name === 'video' && !menu.active) revealer.reveal_child = false;
            return GLib.SOURCE_REMOVE;
        });
    };
    const motion = new Gtk.EventControllerMotion({ propagation_phase: Gtk.PropagationPhase.CAPTURE });
    let lastXY = '';
    motion.connect('motion', (_c, x, y) => {
        const xy = `${Math.round(x)},${Math.round(y)}`;
        if (xy === lastXY) return;
        lastXY = xy;
        revealer.reveal_child = true;
        scheduleHide();
    });
    motion.connect('leave', () => {
        if (stack.visible_child_name === 'video' && !menu.active) revealer.reveal_child = false;
    });
    win.add_controller(motion);

    // ---- atalhos ----
    const readClipboard = cb => {
        const clip = win.get_clipboard();
        clip.read_text_async(null, (_c, res) => {
            try {
                cb(parseLink(clip.read_text_finish(res) ?? ''));
            } catch {
                cb(null);
            }
        });
    };
    const typing = () => win.get_focus() instanceof Gtk.Text;
    const keys = new Gtk.ShortcutController({ propagation_phase: Gtk.PropagationPhase.CAPTURE, scope: Gtk.ShortcutScope.GLOBAL });
    const key = (accel, fn) => keys.add_shortcut(new Gtk.Shortcut({
        trigger: Gtk.ShortcutTrigger.parse_string(accel),
        action: Gtk.CallbackAction.new(() => fn() !== false),
    }));
    key('<Control>v', () => {
        if (typing()) return false;
        readClipboard(l => l ? play(l) : say('Nenhum link do YouTube copiado'));
    });
    key('<Control><Shift>v', () => readClipboard(l => l ? enqueue(l) : say('Nenhum link do YouTube copiado')));
    key('<Control>l', () => showHome());
    key('<Control>n', () => playNext());
    key('<Control>t', () => {
        if (!settings) return say('Ligue a Tela flutuante no Ubuntu Utils');
        pinBtn.active = !pinBtn.active;
        say(pinBtn.active ? 'Sempre por cima' : 'Janela normal');
    });
    key('<Control>Up', () => setOpacity(config.opacity + 0.1));
    key('<Control>Down', () => setOpacity(config.opacity - 0.1));
    key('<Control>f', () => win.is_fullscreen() ? win.unfullscreen() : win.fullscreen());
    key('Escape', () => {
        if (win.is_fullscreen()) win.unfullscreen();
        else return false;
    });
    key('<Control>w', () => win.close());
    key('<Control>q', () => win.close());
    win.add_controller(keys);

    // Abre tocando o link copiado, se houver um.
    const tryClipboard = () => {
        if (!web) return;
        readClipboard(l => {
            if (!l || current) return;
            const last = config.history[0];
            if (last && sameVideo(last, l)) return; // já tocou esse
            play(l);
        });
    };

    let closing = false;
    win.connect('close-request', () => {
        if (closing || !current) return false;
        closing = true;
        // Guarda onde parou antes de fechar (no máximo 400 ms).
        let done = false;
        const finish = () => { if (!done) { done = true; win.close(); } };
        rememberPosition(finish);
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => { finish(); return GLib.SOURCE_REMOVE; });
        return true;
    });

    refreshHome();
    return { win, play, tryClipboard, get current() { return current; } };
}

System.exit(await app.runAsync([System.programInvocationName, ...ARGV]));

let soup = null;
async function fetchBytes(url) {
    if (!soup) {
        const { default: Soup } = await import('gi://Soup?version=3.0');
        Gio._promisify(Soup.Session.prototype, 'send_and_read_async');
        soup = { Soup, session: new Soup.Session({ timeout: 15 }) };
    }
    const msg = soup.Soup.Message.new('GET', url);
    const bytes = await soup.session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null);
    if (msg.get_status() !== 200) throw new Error(`HTTP ${msg.get_status()}`);
    return bytes;
}

async function fetchTitle(item) {
    try {
        const bytes = await fetchBytes(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(item))}`);
        return JSON.parse(new TextDecoder().decode(bytes.get_data())).title ?? '';
    } catch {
        return '';
    }
}
