// Dessine le jeu de pièces « Bleu marine » (dessins originaux) et écrit vendor/pieces-marine.css.
import { writeFile } from 'node:fs/promises';

// B : formes pleines, de l'arrière vers l'avant ; L : traits de détail ; D : points.
const pieces = {
  p: { B: ['<circle cx="50" cy="33" r="13.5"/>',
    '<path d="M45 52C42 63 25 73 24 93H76C75 73 58 63 55 52Z"/>', '<rect x="33.5" y="44.5" width="33" height="7.5" rx="3.7"/>'],
  L: 'M26.5 84.500H73.5' },
  r: { B: ['<path d="M34 41H66V75H34Z"/>', '<path d="M24 21H37V28H43.500V21H56.500V28H63V21H76V37L66 46H34L24 37Z"/>',
    '<rect x="26" y="73.5" width="48" height="11" rx="2"/>', '<rect x="19" y="83" width="62" height="10.5" rx="2.5"/>'],
  L: 'M26 37H74' },
  n: { B: ['<path d="M39 15L47.5 23L57 14.500L60.5 28C75 35 82 56 78 93H29.500C30 73 54 68 54 47C52 57 42 60 35 64C31 67 30 75 23 75C15 75 11.5 67 15 60C22 49 26 31 38.5 29Z"/>'],
  L: 'M62.5 36C70 45 72 63 69.5 84M27.5 71.500L32 66.5', D: [[38.5, 43, 3], [22, 65, 2]] },
  b: { B: ['<circle cx="50" cy="19" r="6"/>', '<path d="M41 75H59C60 84 72 81 83.5 83.500V93H16.500V83.500C28 81 40 84 41 75Z"/>',
    '<path d="M50 24.500C61 31 71 41 71 52C71 59 67 65 61 68H39C33 65 29 59 29 52C29 41 39 31 50 24.500Z"/>', '<rect x="34" y="66" width="32" height="10" rx="3"/>'],
  L: 'M50 39V55M42 47H58' },
  q: { B: ['<path d="M13.5 35L33 52L32 25L44.5 51L50 21L55.5 51L68 25L67 52L86.5 35C80 53 73 64 72.5 75L73 93H27L27.5 75C27 64 20 53 13.5 35Z"/>',
    ...[[13.5, 34], [31, 24], [50, 20], [69, 24], [86.5, 34]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5"/>`)],
  L: 'M29 73C42 69 58 69 71 73M28.5 83.500C42 79.5 58 79.5 71.5 83.5' },
  k: { B: ['<path d="M46.5 9H53.500V14.500H59.500V21.500H53.500V28H46.500V21.500H40.500V14.500H46.500Z"/>',
    '<path d="M50 60C41 46 41 26 50 25C59 26 59 46 50 60Z"/>',
    '<path d="M50 60C50 44 41 34 28 34C17 34 11 42 11 50C11 60 19 66 27.5 72V93H72.500V72C81 66 89 60 89 50C89 42 83 34 72 34C59 34 50 44 50 60Z"/>'],
  L: 'M50 59V69M28.5 75C42 70 58 70 71.5 75M28.5 84.500C42 79.5 58 79.5 71.5 84.5' },
};
const colors = { w: { fill: '#fff', edge: '#10156a', detail: '#10156a' }, b: { fill: '#262c87', edge: '#080d4b', detail: '#f4f6fb' } };

let css = '/* Produit par scripts/build-pieces.mjs */\n';
for (const [c, k] of Object.entries(colors)) for (const [p, { B, L, D = [] }] of Object.entries(pieces)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="${k.fill}" stroke="${k.edge}" stroke-width="3.3" stroke-linejoin="round">${B.join('')}</g>`
    + `<path d="${L}" fill="none" stroke="${k.detail}" stroke-width="2.6" stroke-linecap="round"/><g fill="${k.detail}">${D.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g></svg>`;
  css += `[data-board=marine] .pc.${c}${p}{background-image:url("data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}")}\n`;
}
await writeFile(new URL('../vendor/pieces-marine.css', import.meta.url), css);
