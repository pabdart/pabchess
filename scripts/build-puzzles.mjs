// Construit data/puzzles.json à partir de la base de problèmes de Lichess (CC0, database.lichess.org).
// Usage : node scripts/build-puzzles.mjs lichess_db_puzzle.csv  (le début du fichier suffit, il est dans un ordre quelconque)
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Chess } from '../vendor/chess.js';
import { THEMES } from '../js/puzzles.js';

const PER_CELL = 20, keys = Object.keys(THEMES), cells = new Map(), out = [];
for await (const line of createInterface({ input: createReadStream(process.argv[2]) })) {
  const [id, fen, moves, rating, dev, popularity, plays, themes] = line.split(',');
  if (!(+rating >= 400 && +rating < 2600) || +dev > 90 || +popularity < 90 || +plays < 500 || !themes) continue;
  const own = themes.split(' ').map(t => keys.indexOf(t)).filter(i => i >= 0);
  // Chaque problème sert à remplir la case « thème × niveau » la moins fournie parmi les siennes.
  const level = Math.floor(rating / 200), size = i => cells.get(i + '/' + level) || 0;
  const best = own.sort((a, b) => size(a) - size(b))[0];
  if (best === undefined || size(best) >= PER_CELL) continue;
  try {
    const c = new Chess(fen);
    for (const m of moves.split(' ')) c.move(m);
    if (themes.includes('mateIn') && !c.isCheckmate()) continue;
  } catch { continue; }
  for (const i of own) cells.set(i + '/' + level, size(i) + 1);
  out.push([id, fen, moves, +rating, own.sort((a, b) => a - b).join(' ')].join(','));
}
await writeFile(new URL('../data/puzzles.json', import.meta.url), JSON.stringify({ themes: keys, list: out }));
console.log(out.length, 'problèmes');
for (const [i, k] of keys.entries()) console.log(k, [...Array(11)].map((_, l) => cells.get(i + '/' + (l + 2)) || 0).join(' '));
