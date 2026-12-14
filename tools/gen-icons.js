// Gera os SVGs dos ícones animados (extension/.../icons/<id>-<quadro>.svg) a partir de docs/anims.js.
// Uso: gjs -m tools/gen-icons.js
import GLib from 'gi://GLib';
const root = GLib.path_get_dirname(GLib.path_get_dirname(import.meta.url.replace('file://', '')));
const [, b] = GLib.file_get_contents(`${root}/docs/anims.js`);
const ANIMS = new Function(`${new TextDecoder().decode(b)}; return ANIMS;`)();
const out = `${root}/extension/ubuntu-utils@ubuntu-utils/icons`;
for (const [id, a] of Object.entries(ANIMS)) {
    for (let f = 0; f < a.frames; f++) {
        const rects = [];
        a.draw((x, y, w, h, c) => rects.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`), f);
        GLib.file_set_contents(`${out}/${id}-${f}.svg`,
            `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects.join('')}</svg>\n`);
    }
}
print(Object.keys(ANIMS).join(' '));
