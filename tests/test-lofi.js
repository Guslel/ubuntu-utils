// gjs -m tests/test-lofi.js
import System from 'system';

import { Lofi, parseYouTubeId, SkipTrack, CATEGORIES, installLofi, lofiEnabled } from '../app/lofi/catalog.js';

const HOUR = 3600;
const entry = (id, duration, live = false) => ({
    id, title: `t-${id}`, channel: 'c', duration,
    live_status: live ? 'is_live' : 'not_live', thumbnails: [{ url: `https://i/${id}.jpg` }],
});

function fakes({ online = true, results = [], resolveFails = 0, now = 1e12 } = {}) {
    const calls = [];
    const store = {};
    let fails = resolveFails;
    const run = async argv => {
        calls.push(argv);
        if (!online)
            return { ok: false, stdout: '' };
        if (argv.includes('-U'))
            return { ok: true, stdout: '' };
        if (argv.includes('-g')) {
            if (fails > 0) { fails--; return { ok: false, stdout: '' }; }
            return { ok: true, stdout: 'https://audio/url\n' };
        }
        return { ok: true, stdout: JSON.stringify({ entries: results }) };
    };
    const files = {
        readJSON: n => store[n] ? JSON.parse(store[n]) : null,
        writeJSON: (n, o) => { store[n] = JSON.stringify(o); },
        ytDlp: '/bin/yt-dlp',
        hasYtDlp: () => true,
        downloadYtDlp: async () => {},
    };
    const clock = { t: now };
    const lofi = new Lofi({ run, now: () => clock.t, files });
    return { lofi, calls, store, clock };
}

const tests = [];
const test = (n, f) => tests.push([n, f]);
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, veio ${a}`); };

test('mixes filtra menos de 1 h e lives', async () => {
    const f = fakes({ results: [entry('aaaaaaaaaaa', 2 * HOUR), entry('bbbbbbbbbbb', 600), entry('ccccccccccc', null, true)] });
    const items = await f.lofi.catalog('lofi', { live: false });
    eq(items.length, 1, 'só um mix');
    eq(items[0].id, 'aaaaaaaaaaa', 'id');
    eq(items[0].thumb, 'https://i/aaaaaaaaaaa.jpg', 'miniatura');
    eq(f.calls[0].includes('ytsearch25:lofi hip hop mix'), true, 'busca da categoria');
});

test('lives filtradas por live_status', async () => {
    const f = fakes({ results: [entry('aaaaaaaaaaa', 2 * HOUR), entry('ccccccccccc', null, true)] });
    const items = await f.lofi.catalog('lofi', { live: true });
    eq(items.length, 1, 'só a live');
    eq(items[0].live, true, 'live');
});

test('cache com menos de 24 h não chama yt-dlp', async () => {
    const f = fakes({ results: [entry('aaaaaaaaaaa', 2 * HOUR)] });
    await f.lofi.catalog('jazz', { live: false });
    f.clock.t += 23 * HOUR * 1000;
    await f.lofi.catalog('jazz', { live: false });
    eq(f.calls.length, 1, 'uma chamada só');
    f.clock.t += 2 * HOUR * 1000;
    await f.lofi.catalog('jazz', { live: false });
    eq(f.calls.length, 2, 'renova depois de 24 h');
});

test('catálogo offline usa cache', async () => {
    const f = fakes({ results: [entry('aaaaaaaaaaa', 2 * HOUR)] });
    await f.lofi.catalog('lofi', { live: false });
    const off = fakes({ online: false, now: f.clock.t + 48 * HOUR * 1000 });
    Object.assign(off.store, f.store);
    const items = await off.lofi.catalog('lofi', { live: false });
    eq(items.length, 1, 'cache antigo devolvido');
});

test('offline sem cache devolve vazio', async () => {
    const f = fakes({ online: false });
    eq((await f.lofi.catalog('lofi', { live: false })).length, 0, 'vazio');
});

test('parseYouTubeId aceita formatos e rejeita lixo', async () => {
    eq(parseYouTubeId('https://youtu.be/jfKfPfyJRdk'), 'jfKfPfyJRdk', 'youtu.be');
    eq(parseYouTubeId('https://www.youtube.com/watch?v=jfKfPfyJRdk&t=3'), 'jfKfPfyJRdk', 'watch');
    eq(parseYouTubeId('https://www.youtube.com/live/jfKfPfyJRdk?si=x'), 'jfKfPfyJRdk', 'live');
    eq(parseYouTubeId('olá mundo'), null, 'lixo');
    eq(parseYouTubeId('https://example.com/watch?v=jfKfPfyJRdk'), null, 'outro site');
});

test('resolve com falha atualiza e pula', async () => {
    const ok = fakes({ resolveFails: 1 });
    eq(await ok.lofi.resolve({ id: 'aaaaaaaaaaa', live: false }), 'https://audio/url', 'resolve após -U');
    eq(ok.calls.filter(c => c.includes('-U')).length, 1, 'um -U');
    eq(ok.calls[0].includes('bestaudio[acodec=opus]'), true, 'formato opus');
    const bad = fakes({ resolveFails: 2 });
    let skipped = false;
    try { await bad.lofi.resolve({ id: 'aaaaaaaaaaa', live: false }); } catch (e) { skipped = e instanceof SkipTrack; }
    eq(skipped, true, 'SkipTrack');
});

test('favorito rejeita link inválido e não duplica', async () => {
    const f = fakes({ results: [] });
    let threw = false;
    try { await f.lofi.addFavorite('nada'); } catch { threw = true; }
    eq(threw, true, 'rejeita');
    await f.lofi.addFavorite('https://youtu.be/jfKfPfyJRdk');
    await f.lofi.addFavorite('https://www.youtube.com/watch?v=jfKfPfyJRdk');
    eq(f.lofi.loadPrefs().favorites.length, 1, 'sem duplicata');
});

test('favoritar faixa da lista ou tocando, sem rede, e desfavoritar', () => {
    const f = fakes({ results: [] });
    const t = { id: 'abc-_123456', title: 'Mix', channel: 'Canal', live: true, extra: 'x' };
    eq(f.lofi.toggleFavorite(t), true, 'favoritou');
    eq(f.lofi.isFavorite('abc-_123456'), true, 'é favorito');
    const saved = f.lofi.loadPrefs().favorites[0];
    eq(JSON.stringify([saved.title, saved.channel, saved.live]), '["Mix","Canal",true]', 'guarda título, canal e ao vivo');
    eq(f.lofi.toggleFavorite(t), false, 'desfavoritou');
    eq(f.lofi.loadPrefs().favorites.length, 0, 'removido');
});

test('categorias na ordem do design', async () => {
    eq(CATEGORIES.map(c => c.id).join(','), 'lofi,jazz,chillhop,synthwave,sleep', 'ids');
});

test('reativar o lofi baixa o yt-dlp e mantém favoritos', async () => {
    const f = fakes();
    let downloads = 0;
    f.lofi._files.hasYtDlp = () => false;
    f.lofi._files.downloadYtDlp = async () => { downloads++; };
    f.lofi.savePrefs({ ...f.lofi.loadPrefs(), disabled: true, favorites: [{ id: 'jfKfPfyJRdk', title: 'x' }] });
    eq(lofiEnabled(f.lofi), false, 'desativado');
    await installLofi(f.lofi);
    eq(lofiEnabled(f.lofi), true, 'ativado');
    eq(downloads, 1, 'baixou');
    eq(f.lofi.loadPrefs().favorites.length, 1, 'favoritos mantidos');
});

let fail = 0, i = 0;
for (const [n, f] of tests) {
    i++;
    try { await f(); print(`ok ${i} - ${n}`); } catch (e) { fail++; print(`not ok ${i} - ${n} :: ${e.message}`); }
}
System.exit(fail ? 1 : 0);
