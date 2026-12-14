// Catálogo de lofi: yt-dlp, busca de mixes/lives, favoritos e preferências.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const CATEGORIES = [
    { id: 'lofi', name: 'Lofi hip hop', search: 'lofi hip hop mix' },
    { id: 'jazz', name: 'Jazz lofi', search: 'jazz lofi mix' },
    { id: 'chillhop', name: 'Chillhop', search: 'chillhop mix' },
    { id: 'synthwave', name: 'Synthwave', search: 'synthwave mix' },
    { id: 'sleep', name: 'Para dormir', search: 'lofi sleep mix' },
];

const MIN_MIX = 3600;
const RESULTS = 25;
const CACHE_TTL = 24 * 3600 * 1000;
const LIVE_FILTER = 'EgJAAQ%3D%3D';
const YT_DLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';

export class SkipTrack extends Error {}

export function parseYouTubeId(text) {
    const m = String(text).trim().match(
        /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})(?:[?&#/].*)?$/);
    return m ? m[1] : null;
}

const watchUrl = id => `https://www.youtube.com/watch?v=${id}`;

function toTrack(e) {
    return {
        id: e.id,
        title: e.title ?? e.id,
        channel: e.channel ?? e.uploader ?? '',
        duration: e.duration ?? null,
        thumb: e.thumbnails?.at(-1)?.url ?? e.thumbnail ?? null,
        live: e.live_status === 'is_live' || e.is_live === true,
    };
}

export class Lofi {
    constructor({ run, now = () => Date.now(), files }) {
        this._run = run;
        this._now = now;
        this._files = files;
    }

    async ensureYtDlp() {
        if (!this._files.hasYtDlp())
            await this._files.downloadYtDlp();
    }

    _yt(...args) {
        return this._run([this._files.ytDlp, ...args]);
    }

    async catalog(categoryId, { live = false } = {}) {
        const cat = CATEGORIES.find(c => c.id === categoryId) ?? CATEGORIES[0];
        const key = `${cat.id}:${live ? 'live' : 'mix'}`;
        const cache = this._files.readJSON('catalog') ?? {};
        const hit = cache[key];
        if (hit && this._now() - hit.at < CACHE_TTL)
            return hit.items;

        const query = live
            ? `https://www.youtube.com/results?search_query=${encodeURIComponent(cat.search.replace(/ mix$/, ' radio'))}&sp=${LIVE_FILTER}`
            : `ytsearch${RESULTS}:${cat.search}`;
        let items;
        try {
            const r = await this._yt('--flat-playlist', '-J', '--playlist-end', String(RESULTS), query);
            if (!r.ok)
                throw new Error('yt-dlp falhou');
            const entries = JSON.parse(r.stdout).entries ?? [];
            items = entries.map(toTrack).filter(t => live
                ? t.live
                : !t.live && (t.duration ?? 0) >= MIN_MIX);
        } catch {
            return hit?.items ?? [];
        }
        cache[key] = { at: this._now(), items };
        this._files.writeJSON('catalog', cache);
        return items;
    }

    async resolve(track) {
        const fmt = track.live ? 'bestaudio/best' : 'bestaudio[acodec=opus]';
        const attempt = async () => {
            const r = await this._yt('-f', fmt, '-g', watchUrl(track.id));
            return r.ok ? r.stdout.split('\n').find(l => l.trim()) : null;
        };
        let url = await attempt();
        if (!url) {
            await this._yt('-U');
            url = await attempt();
        }
        if (!url)
            throw new SkipTrack(`Não consegui tocar "${track.title}"`);
        return url;
    }

    loadPrefs() {
        return { favorites: [], category: 'lofi', lastId: null, volume: 0.6, ...(this._files.readJSON('prefs') ?? {}) };
    }

    savePrefs(prefs) {
        this._files.writeJSON('prefs', prefs);
    }

    async addFavorite(text) {
        const id = parseYouTubeId(text);
        if (!id)
            throw new Error('Link do YouTube inválido');
        let track = { id, title: id, channel: '', duration: null, thumb: null, live: false };
        const r = await this._yt('-J', '--skip-download', '--no-playlist', watchUrl(id));
        if (r.ok) {
            try { track = { ...toTrack(JSON.parse(r.stdout)), id }; } catch {}
        }
        const prefs = this.loadPrefs();
        if (!prefs.favorites.some(f => f.id === id))
            prefs.favorites.push(track);
        this.savePrefs(prefs);
        return track;
    }

    isFavorite(id) {
        return this.loadPrefs().favorites.some(f => f.id === id);
    }

    // Favorita (ou desfavorita) uma faixa já conhecida, da lista ou tocando. Devolve se ficou favorita.
    toggleFavorite(t) {
        if (this.isFavorite(t.id)) {
            this.removeFavorite(t.id);
            return false;
        }
        const prefs = this.loadPrefs();
        prefs.favorites.push({ id: t.id, title: t.title ?? t.id, channel: t.channel ?? '',
            duration: t.duration ?? null, thumb: t.thumb ?? null, live: !!t.live });
        this.savePrefs(prefs);
        return true;
    }

    removeFavorite(id) {
        const prefs = this.loadPrefs();
        prefs.favorites = prefs.favorites.filter(f => f.id !== id);
        this.savePrefs(prefs);
    }
}

// ---- Implementações reais ----

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

export const DATA_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'ubuntu-utils']);
export const CACHE_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), 'ubuntu-utils']);
export const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'ubuntu-utils']);

export async function runCommand(argv) {
    try {
        const p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        const [stdout] = await p.communicate_utf8_async(null, null);
        return { ok: p.get_successful(), stdout: stdout ?? '' };
    } catch {
        return { ok: false, stdout: '' };
    }
}

export async function download(url, path) {
    const { default: Soup } = await import('gi://Soup?version=3.0');
    Gio._promisify(Soup.Session.prototype, 'send_and_read_async');
    const session = new Soup.Session({ user_agent: 'ubuntu-utils' });
    const msg = Soup.Message.new('GET', url);
    const bytes = await session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null);
    if (msg.get_status() !== 200)
        throw new Error(`Download falhou (${msg.get_status()})`);
    GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o755);
    GLib.file_set_contents(path, bytes.get_data());
}

export function realLofiBackends() {
    const paths = {
        catalog: GLib.build_filenamev([CACHE_DIR, 'lofi-catalog.json']),
        prefs: GLib.build_filenamev([CONFIG_DIR, 'lofi.json']),
    };
    const ytDlp = GLib.build_filenamev([DATA_DIR, 'bin', 'yt-dlp']);
    const files = {
        ytDlp,
        readJSON: name => {
            try {
                const [, b] = GLib.file_get_contents(paths[name]);
                const o = JSON.parse(new TextDecoder().decode(b));
                return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
            } catch {
                return null;
            }
        },
        writeJSON: (name, o) => {
            GLib.mkdir_with_parents(GLib.path_get_dirname(paths[name]), 0o755);
            GLib.file_set_contents(paths[name], JSON.stringify(o));
        },
        hasYtDlp: () => GLib.file_test(ytDlp, GLib.FileTest.IS_EXECUTABLE),
        downloadYtDlp: async () => {
            await download(YT_DLP_URL, ytDlp);
            GLib.spawn_command_line_sync(`chmod 755 ${GLib.shell_quote(ytDlp)}`);
        },
    };
    return { run: runCommand, files };
}

export async function hasLiveDecoder() {
    try {
        const { default: Gst } = await import('gi://Gst?version=1.0');
        if (!Gst.is_initialized())
            Gst.init(null);
        if (Gst.ElementFactory.find('avdec_aac'))
            return true;
        // O componente pode ter sido instalado com o app aberto: relê os plugins.
        Gst.update_registry();
        return Gst.ElementFactory.find('avdec_aac') !== null;
    } catch {
        return false;
    }
}

// Lofi pode ser removido (yt-dlp + cache) e baixado de novo; favoritos ficam.
export function lofiEnabled(lofi) {
    return !lofi.loadPrefs().disabled;
}

export async function removeLofi(lofi) {
    try {
        Gio.bus_get_sync(Gio.BusType.SESSION, null).call_sync('org.mpris.MediaPlayer2.UbuntuUtilsLofi',
            '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', 'Stop', null, null,
            Gio.DBusCallFlags.NO_AUTO_START, 1000, null);
    } catch {}
    await runCommand(['rm', '-rf', lofi._files.ytDlp, CACHE_DIR]);
    lofi.savePrefs({ ...lofi.loadPrefs(), disabled: true });
}

export async function installLofi(lofi) {
    lofi.savePrefs({ ...lofi.loadPrefs(), disabled: false });
    await lofi.ensureYtDlp();
}
