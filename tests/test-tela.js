// gjs -m tests/test-tela.js
import System from 'system';
import { parseLink, parseTime, watchUrl, pushHistory } from '../app/tela/common.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const eq = (a, b, msg) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`);
};
const ID = 'dQw4w9WgXcQ';

test('formatos de link', () => {
    for (const s of [`https://www.youtube.com/watch?v=${ID}`, `youtube.com/watch?v=${ID}&feature=share`, `https://youtu.be/${ID}`,
        `https://m.youtube.com/watch?v=${ID}`, `https://www.youtube.com/embed/${ID}`, `https://www.youtube.com/live/${ID}?si=x`,
        `https://music.youtube.com/watch?v=${ID}`, ID, `  https://youtu.be/${ID}\n`])
        eq(parseLink(s)?.id, ID, s);
    eq(parseLink(`https://www.youtube.com/shorts/${ID}`).shorts, true, 'shorts');
});

test('tempo e playlist', () => {
    eq(parseLink(`https://youtu.be/${ID}?t=90`).start, 90, 't=90');
    eq(parseLink(`https://www.youtube.com/watch?v=${ID}&t=1h2m3s`).start, 3723, 't=1h2m3s');
    eq(parseTime('45s'), 45, '45s');
    eq(parseTime('lixo'), 0, 'inválido');
    const pl = parseLink('https://www.youtube.com/playlist?list=PLabc_123');
    eq([pl.id, pl.list], [null, 'PLabc_123'], 'só playlist');
    eq(parseLink(`https://www.youtube.com/watch?v=${ID}&list=PLx`).list, 'PLx', 'vídeo + playlist');
});

test('recusa o que não é do YouTube', () => {
    for (const s of ['', 'oi', 'https://vimeo.com/123', 'https://youtube.com.evil.com/watch?v=' + ID, 'https://www.youtube.com/watch?v=curto',
        'https://notyoutube.com/watch?v=' + ID])
        eq(parseLink(s), null, s);
});

test('urls do player', () => {
    eq(watchUrl({ id: ID, list: 'PLx' }), `https://www.youtube.com/watch?v=${ID}&list=PLx`, 'watch vídeo + playlist');
    eq(watchUrl({ id: null, list: 'PLx' }), 'https://www.youtube.com/playlist?list=PLx', 'watch playlist');
});

test('recentes sem repetir e com limite', () => {
    const c = { history: [] };
    for (let i = 0; i < 40; i++) pushHistory(c, { id: `${String(i).padStart(11, 'a')}`, list: null });
    pushHistory(c, { id: c.history[5].id, list: null });
    eq(c.history.length, 30, 'limite');
    eq(c.history[0].id, c.history.filter(h => h.id === c.history[0].id).length === 1 ? c.history[0].id : 'dup', 'sem duplicar');
});

let fail = 0;
tests.forEach(([name, fn], i) => {
    try { fn(); print(`ok ${i + 1} - ${name}`); } catch (e) { fail++; print(`not ok ${i + 1} - ${name} :: ${e.message}`); }
});
System.exit(fail ? 1 : 0);
