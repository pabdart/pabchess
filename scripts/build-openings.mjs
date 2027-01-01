// Construit data/openings.json à partir de github.com/lichess-org/chess-openings (CC0).
import { writeFile } from 'node:fs/promises';
import { Chess } from '../vendor/chess.js';
import { epd } from '../js/analysis.js';

const names = [], index = {}, through = new Set();
for (const letter of 'abcde') {
  const url = `https://raw.githubusercontent.com/lichess-org/chess-openings/master/${letter}.tsv`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} : ${res.status}`);
  for (const line of (await res.text()).trim().split('\n').slice(1)) {
    const [eco, name, pgn] = line.split('\t');
    const g = new Chess();
    for (const san of pgn.replace(/\d+\.+/g, ' ').trim().split(/\s+/)) {
      g.move(san);
      through.add(epd(g.fen()));
    }
    names.push(`${eco} ${name}`);
    index[epd(g.fen())] = names.length - 1;
  }
}
// -1 : position de théorie traversée, sans nom propre
for (const k of through) index[k] ??= -1;
await writeFile(new URL('../data/openings.json', import.meta.url), JSON.stringify({ names, index }));
console.log(names.length, 'ouvertures,', Object.keys(index).length, 'positions');
