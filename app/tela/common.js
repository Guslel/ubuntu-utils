// Tela flutuante: partes usadas pelo player (tela.js) e pela página do app.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const TELA_APP_ID = 'io.github.ubuntu_utils.Tela';
// O WebKitGTK 6 em si (libwebkitgtk-6.0-4) já vem no Ubuntu; falta só a ligação para o GJS.
export const DEPS = ['gir1.2-webkit-6.0'];
// H.264 do YouTube. É compartilhado com as rádios do Lofi: nunca é removido por aqui.
export const CODEC = 'gstreamer1.0-libav';

const CONFIG = GLib.build_filenamev([GLib.get_user_config_dir(), 'ubuntu-utils', 'tela.json']);
export const DATA = GLib.build_filenamev([GLib.get_user_data_dir(), 'ubuntu-utils', 'tela']);
const LAUNCHER = GLib.build_filenamev([GLib.get_user_data_dir(), 'applications', `${TELA_APP_ID}.desktop`]);
const MAX_HISTORY = 30;

// ---- links ----

const ID = /^[\w-]{11}$/;

// "1h2m3s", "90", "90s" → segundos.
export function parseTime(t) {
    if (!t) return 0;
    if (/^\d+s?$/.test(t)) return parseInt(t, 10);
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}

// Aceita vídeo, shorts, live, embed, youtu.be, playlist e o id puro. Devolve { id, list, start, shorts } ou null.
export function parseLink(text) {
    const s = (text ?? '').trim();
    if (ID.test(s)) return { id: s, list: null, start: 0, shorts: false };
    let u;
    try {
        u = GLib.Uri.parse(/^https?:\/\//.test(s) ? s : `https://${s}`, GLib.UriFlags.NONE);
    } catch {
        return null;
    }
    const host = (u.get_host() ?? '').toLowerCase().replace(/^(www|m|music)\./, '');
    const path = u.get_path() ?? '';
    const q = {};
    for (const kv of (u.get_query() ?? '').split('&')) {
        const [k, v = ''] = kv.split('=');
        if (k) q[k] = decodeURIComponent(v.replace(/\+/g, ' '));
    }
    let id = null, shorts = false;
    if (host === 'youtu.be') {
        id = path.slice(1, 12);
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        if (path === '/watch') {
            id = q.v ?? null;
        } else {
            const m = path.match(/^\/(embed|shorts|live|v)\/([\w-]{11})/);
            if (m) {
                id = m[2];
                shorts = m[1] === 'shorts';
            }
        }
    } else {
        return null;
    }
    if (id && !ID.test(id)) id = null;
    const list = q.list && /^[\w-]+$/.test(q.list) ? q.list : null;
    if (!id && !list) return null;
    return { id, list, start: parseTime(q.t ?? q.start), shorts };
}

export const watchUrl = v => v.id
    ? `https://www.youtube.com/watch?v=${v.id}${v.list ? `&list=${v.list}` : ''}`
    : `https://www.youtube.com/playlist?list=${v.list}`;

// ---- config ----

export function loadConfig() {
    let o = {};
    try {
        const [, b] = GLib.file_get_contents(CONFIG);
        o = JSON.parse(new TextDecoder().decode(b)) ?? {};
    } catch {}
    return {
        queue: Array.isArray(o.queue) ? o.queue : [],
        history: Array.isArray(o.history) ? o.history : [],
        opacity: typeof o.opacity === 'number' ? Math.min(1, Math.max(0.3, o.opacity)) : 1,
        installedDeps: Array.isArray(o.installedDeps) ? o.installedDeps : [],
    };
}

export function saveConfig(c) {
    GLib.mkdir_with_parents(GLib.path_get_dirname(CONFIG), 0o755);
    GLib.file_set_contents(CONFIG, JSON.stringify(c, null, 2));
}

export const sameVideo = (a, b) => a.id === b.id && a.list === b.list;

export function pushHistory(c, item) {
    c.history = [{ ...item, at: Date.now() }, ...c.history.filter(h => !sameVideo(h, item))].slice(0, MAX_HISTORY);
}

// ---- dependências ----

export function hasDeps() {
    try {
        const [, , , status] = GLib.spawn_command_line_sync('gjs -c "imports.gi.versions.WebKit = \'6.0\'; imports.gi.WebKit"');
        return status === 0;
    } catch {
        return false;
    }
}

export function hasCodec() {
    try {
        const [, out] = GLib.spawn_command_line_sync('gst-inspect-1.0 avdec_h264');
        return new TextDecoder().decode(out).includes('avdec_h264');
    } catch {
        return false;
    }
}

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

async function run(argv) {
    try {
        const p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        const [out] = await p.communicate_utf8_async(null, null);
        return { ok: p.get_successful(), out: out ?? '' };
    } catch (e) {
        return { ok: false, out: e.message };
    }
}

const isInstalled = async pkg => (await run(['dpkg-query', '-W', '-f=${Status}', pkg])).out.includes('install ok installed');

// Instala o que falta (pede a senha uma vez). Guarda o que foi instalado por aqui, para poder remover depois.
export async function installDeps({ codec = true } = {}) {
    const want = [...DEPS, ...(codec ? [CODEC] : [])];
    const missing = [];
    for (const p of want)
        if (!(await isInstalled(p))) missing.push(p);
    if (!missing.length) return { ok: true };
    const r = await run(['pkexec', 'apt-get', 'install', '-y', '--no-install-recommends', ...missing]);
    if (r.ok) {
        const c = loadConfig();
        c.installedDeps = [...new Set([...c.installedDeps, ...missing.filter(p => p !== CODEC)])];
        saveConfig(c);
    }
    return r;
}

// Remove só o que esta função instalou e que nenhum outro pacote usa.
export async function removableDeps() {
    const out = [];
    for (const p of loadConfig().installedDeps) {
        if (!(await isInstalled(p))) continue;
        const r = await run(['apt-cache', 'rdepends', '--installed', '--no-recommends', '--no-suggests', p]);
        const users = r.out.split('\n').slice(2).map(l => l.trim().replace(/^\|/, '')).filter(l => l && !DEPS.includes(l));
        if (!users.length) out.push(p);
    }
    return out;
}

export async function removeDeps(pkgs) {
    if (!pkgs.length) return { ok: true };
    const r = await run(['pkexec', 'apt-get', 'remove', '-y', ...pkgs]);
    if (r.ok) {
        const c = loadConfig();
        c.installedDeps = c.installedDeps.filter(p => !pkgs.includes(p));
        saveConfig(c);
    }
    return r;
}

// ---- atalho no menu de apps (existe só com a função ligada) ----

export const launcherExists = () => GLib.file_test(LAUNCHER, GLib.FileTest.EXISTS);

export function setLauncher(on, appDir) {
    const icon = GLib.build_filenamev([GLib.get_user_data_dir(), 'icons', 'hicolor', 'scalable', 'apps', `${TELA_APP_ID}.svg`]);
    if (!on) {
        GLib.unlink(LAUNCHER);
        GLib.unlink(icon);
    } else {
        const exec = GLib.build_filenamev([appDir, 'tela', 'tela.js']);
        const [, b] = GLib.file_get_contents(GLib.build_filenamev([appDir, 'tela', 'tela.desktop']));
        GLib.mkdir_with_parents(GLib.path_get_dirname(LAUNCHER), 0o755);
        GLib.file_set_contents(LAUNCHER, new TextDecoder().decode(b).replaceAll('@EXEC@', exec));
        GLib.mkdir_with_parents(GLib.path_get_dirname(icon), 0o755);
        const [, svg] = GLib.file_get_contents(GLib.build_filenamev([appDir, 'tela', 'icon.svg']));
        GLib.file_set_contents(icon, svg);
    }
    for (const argv of [['update-desktop-database', '-q', GLib.path_get_dirname(LAUNCHER)],
        ['gtk-update-icon-cache', '-q', '-t', GLib.build_filenamev([GLib.get_user_data_dir(), 'icons', 'hicolor'])]]) {
        try {
            Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDERR_SILENCE);
        } catch {}
    }
}

// Fecha o player, se estiver aberto (ação "quit" exportada pelo GApplication).
export function quitPlayer() {
    try {
        const bus = Gio.bus_get_sync(Gio.BusType.SESSION, null);
        bus.call_sync(TELA_APP_ID, `/${TELA_APP_ID.replaceAll('.', '/')}`, 'org.gtk.Actions', 'Activate',
            new GLib.Variant('(sava{sv})', ['quit', [], {}]), null, Gio.DBusCallFlags.NO_AUTO_START, 1000, null);
    } catch {}
}
