// Ícones animados 16x16 em pixel art. Cada um desenha um quadro com px(x, y, w, h, cor).
// Usado pela prévia (canvas) e para gerar os SVGs da extensão.
const rrect = (px, x, y, w, h, c) => { // retângulo com cantos cortados
    px(x + 1, y, w - 2, 1, c); px(x, y + 1, w, h - 2, c); px(x + 1, y + h - 1, w - 2, 1, c);
};
const grid = (px, rows, x0, y0, colors) => rows.forEach((r, y) =>
    [...r].forEach((ch, x) => colors[ch] && px(x0 + x, y0 + y, 1, 1, colors[ch])));

var ANIMS = {
    eq: { name: 'Equalizador', frames: 4, draw(px, f) {
        const H = [[6, 10, 4, 12, 8], [10, 5, 12, 7, 11], [4, 12, 8, 5, 13], [11, 7, 13, 10, 5]][f];
        H.forEach((h, i) => { px(1 + i * 3, 15 - h, 2, h, '#e95420'); px(1 + i * 3, 15 - h, 2, 1, '#ffb08a'); });
    } },
    notes: { name: 'Notinhas', frames: 4, draw(px, f) {
        const note = (x, y, c) => { px(x, y + 5, 3, 2, c); px(x + 2, y, 1, 6, c); px(x + 3, y, 2, 1, c); px(x + 4, y + 1, 1, 1, c); };
        const bob = [0, -1, -2, -1];
        note(1, 6 + bob[f], '#ffffff');
        note(9, 4 + bob[(f + 2) % 4], '#ffd36b');
    } },
    cassette: { name: 'Fita cassete', frames: 4, draw(px, f) {
        rrect(px, 0, 3, 16, 11, '#d9d9d9');
        px(2, 4, 12, 3, '#e95420');
        px(3, 8, 10, 3, '#3a3a3a');
        for (const cx of [5, 10]) {
            px(cx, 9, 1, 1, '#ffffff');
            if (f % 2 === 0) { px(cx, 8, 1, 1, '#bdbdbd'); px(cx, 10, 1, 1, '#bdbdbd'); px(cx - 1, 9, 1, 1, '#bdbdbd'); px(cx + 1, 9, 1, 1, '#bdbdbd'); }
            else { px(cx - 1, 8, 1, 1, '#bdbdbd'); px(cx + 1, 8, 1, 1, '#bdbdbd'); px(cx - 1, 10, 1, 1, '#bdbdbd'); px(cx + 1, 10, 1, 1, '#bdbdbd'); }
        }
    } },
    ghost: { name: 'Fantasminha', frames: 4, draw(px, f) {
        const y = 2 + [0, 1, 2, 1][f], c = '#f4f4ff';
        px(5, y, 6, 1, c); px(4, y + 1, 8, 1, c); px(3, y + 2, 10, 8, c);
        for (const x of f % 2 ? [5, 9] : [3, 7, 11]) px(x, y + 10, 2, 1, c);
        px(5, y + 4, 2, 2, '#222'); px(9, y + 4, 2, 2, '#222');
        px(4, y + 7, 1, 1, '#ffb3c1'); px(11, y + 7, 1, 1, '#ffb3c1');
    } },
    slime: { name: 'Geleinha', frames: 4, draw(px, f) {
        const [w, h, bottom] = [[10, 7, 15], [8, 10, 12], [10, 7, 15], [12, 5, 15]][f];
        const x = 8 - w / 2, y = bottom - h + 1;
        rrect(px, x, y, w, h, '#6ee07a');
        px(x + 1, y + 1, 2, 1, '#c9ffd0');
        px(x + w / 2 - 2, y + 2, 1, 2, '#1b1b1b'); px(x + w / 2 + 1, y + 2, 1, 2, '#1b1b1b');
    } },
    heart: { name: 'Coração batendo', frames: 4, draw(px, f) {
        const big = ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'];
        const small = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
        const C = { '#': '#ff4d6d' };
        if (f % 2 === 0) { grid(px, big, 3, 4, C); px(4, 5, 1, 1, '#ffb3c1'); }
        else { grid(px, small, 4, 5, C); px(5, 6, 1, 1, '#ffb3c1'); }
    } },
    frog: { name: 'Sapinho pulando', frames: 4, draw(px, f) {
        const y = [4, 5, 1, 4][f], g = '#5fcf5f';
        px(2, y, 4, 3, g); px(10, y, 4, 3, g);
        px(3, y + 1, 2, 1, '#ffffff'); px(11, y + 1, 2, 1, '#ffffff');
        px(4, y + 1, 1, 1, '#1b1b1b'); px(12, y + 1, 1, 1, '#1b1b1b');
        rrect(px, 1, y + 3, 14, 6, g);
        px(5, y + 6, 6, 1, '#2f7a2f');
        if (f === 2) { px(3, y + 9, 2, 3, g); px(11, y + 9, 2, 3, g); }
        else { px(0, y + 8, 3, 1, g); px(13, y + 8, 3, 1, g); }
    } },
    penguin: { name: 'Pinguim gingando', frames: 4, draw(px, f) {
        const dx = [-1, 0, 1, 0][f];
        rrect(px, 4 + dx, 2, 8, 12, '#1f2430');
        rrect(px, 6 + dx, 6, 4, 7, '#f4f4f4');
        px(6 + dx, 4, 1, 1, '#ffffff'); px(9 + dx, 4, 1, 1, '#ffffff');
        px(7 + dx, 5, 2, 1, '#ffa630');
        px(5 + dx, 14 - (f === 0 ? 1 : 0), 2, 1, '#ffa630');
        px(9 + dx, 14 - (f === 2 ? 1 : 0), 2, 1, '#ffa630');
    } },
    skull: { name: 'Caveirinha', frames: 4, draw(px, f) {
        const y = 2 + [0, 0, 1, 0][f], open = f % 2 === 1, c = '#f2efe6';
        px(5, y, 6, 1, c); px(4, y + 1, 8, 1, c); px(3, y + 2, 10, 6, c); px(4, y + 8, 8, 1, c);
        px(4, y + 3, 3, 3, '#1b1b1b'); px(9, y + 3, 3, 3, '#1b1b1b');
        px(5, y + 4, 1, 1, '#ff5e5e'); px(10, y + 4, 1, 1, '#ff5e5e');
        px(7, y + 6, 2, 1, '#1b1b1b');
        const jy = y + 9 + (open ? 1 : 0);
        px(5, jy, 6, 2, c);
        for (const x of [5, 7, 9]) px(x, jy, 1, 1, '#9a9488');
        if (open) px(5, y + 9, 6, 1, '#1b1b1b');
    } },
};
if (typeof module !== 'undefined') module.exports = ANIMS;
