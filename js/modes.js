// Modes de jeu : autres positions de départ, ou autre façon de gagner.
// Un tirage (seed) suffit à refaire la position : les deux joueurs ont ainsi la même.
import { Chess } from '../vendor/chess.js';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ranks = (black, white = black, pawns = 'pppppppp') => `${black}/${pawns}/8/8/8/8/${pawns.toUpperCase()}/${white.toUpperCase()} w - - 0 1`;
// Stockfish s'arrête si un camp a plus de pièces que huit pions promus n'en permettent :
// chaque pièce en plus de l'armée normale coûte donc un pion.
const extra = row => [['q', 1], ['r', 2], ['b', 2], ['n', 2]].reduce((n, [p, max]) => n + Math.max(0, row.split(p).length - 1 - max), 0);

// Placement numéro n des échecs 960 : fous de couleurs opposées, roi entre les tours.
function place960(n) {
  const row = Array(8).fill(null), free = () => row.flatMap((p, i) => p ? [] : [i]);
  row[n % 4 * 2 + 1] = 'b'; n = Math.floor(n / 4);
  row[n % 4 * 2] = 'b'; n = Math.floor(n / 4);
  row[free()[n % 6]] = 'q'; n = Math.floor(n / 6);
  const [a, b] = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][n], f = free();
  row[f[a]] = row[f[b]] = 'n';
  free().forEach((sq, i) => { row[sq] = 'rkr'[i]; });
  return row.join('');
}
// Sept pièces au hasard autour du roi, et les pions retirés en échange. Aucune prise n'est possible au premier coup :
// si un tirage n'a pas de solution, on passe au suivant.
const armies = new Map();
function surprise(seed) {
  for (let n = seed; !armies.has(seed); n = (n * 5 + 7) % 4 ** 7) {
    const t = [...Array(7)].map((_, i) => 'qrbn'[Math.floor(n / 4 ** i) % 4]); t.splice(4, 0, 'k');
    const row = t.join(''), out = extra(row);
    if (out > 3) continue;
    for (let set = 0; set < 256; set++) {
      const files = [...Array(8).keys()].filter(f => set >> f & 1);
      if (files.length !== out || files.some(f => 'qrk'.includes(row[f]))) continue;
      const fen = ranks(row, row, [...Array(8).keys()].map(f => files.includes(f) ? '1' : 'p').join('').replace(/1+/g, s => s.length));
      if (new Chess(fen).moves().some(m => /[x+#]/.test(m))) continue;
      armies.set(seed, fen); break;
    }
  }
  return armies.get(seed);
}

// seeds : nombre de tirages. only : adversaires possibles (ai, friend, solo), tous par défaut.
export const MODES = {
  classique: { name: 'Classique', text: 'Les échecs habituels.', fen: () => START },
  hasard: { name: 'Échecs 960', text: 'Les pièces du premier rang sont mélangées, de la même façon pour les deux joueurs. Sans roque.', seeds: 960, fen: n => ranks(place960(n)) },
  surprise: { name: 'Armée surprise', text: 'Chaque roi reçoit sept pièces tirées au sort, les mêmes pour les deux joueurs. Une armée plus forte a moins de pions.', seeds: 4 ** 7, fen: surprise },
  dames: { name: 'Trois dames', text: 'Des dames à la place des tours, et deux pions de moins. Ça va vite !', fen: () => ranks('qnbqkbnq', 'qnbqkbnq', 'pp1pp1pp') },
  duel: { name: 'Cavaliers contre fous', text: 'Les Blancs ont quatre cavaliers et aucun fou, les Noirs quatre fous et aucun cavalier.', fen: () => ranks('rbbqkbbr', 'rnnqknnr', 'pp1pp1pp') },
  pions: { name: 'Guerre des pions', text: 'Seulement les rois et les pions. Amenez un pion au bout pour avoir une dame.', fen: () => ranks('4k3') },
  avantage: { name: 'Dame en moins', text: 'L’ordinateur joue sans sa dame : idéal pour s’entraîner contre un niveau plus fort.', only: ['ai'], seeds: 2, fen: n => n ? START.replace('q', '1') : START.replace('Q', '1') },
  colline: { name: 'Roi de la colline', text: 'On gagne par mat, ou en amenant son roi sur l’une des quatre cases du centre.', only: ['friend', 'solo'], fen: () => START },
  echecs3: { name: 'Trois échecs', text: 'On gagne par mat, ou en donnant trois fois échec.', only: ['friend', 'solo'], fen: () => START },
};
export const hasMode = (mode, kind) => Object.hasOwn(MODES, mode) && (!MODES[mode].only || MODES[mode].only.includes(kind));
// « Dame en moins » n'est pas tiré au sort : l'aperçu montre les Noirs sans dame, la partie suit ma couleur.
export const draw = mode => mode === 'avantage' ? 1 : Math.floor(Math.random() * (MODES[mode].seeds ?? 1));
export const goodSeed = (mode, n) => Number.isInteger(n) && n >= 0 && n < (MODES[mode].seeds ?? 1);
export const startFen = (mode, seed = 0) => MODES[mode].fen(seed);

export const checksBy = chess => { const n = { w: 0, b: 0 }; for (const m of chess.history({ verbose: true })) if (/[+#]/.test(m.san)) n[m.color]++; return n; };
// Victoire propre au mode, après le dernier coup : { r, reason } ou null.
export function modeWin(mode, chess) {
  const m = chess.history({ verbose: true }).at(-1);
  if (!m) return null;
  if (mode === 'colline' && m.piece === 'k' && ['d4', 'e4', 'd5', 'e5'].includes(m.to)) return { r: m.color, reason: 'hill' };
  if (mode === 'echecs3' && checksBy(chess)[m.color] >= 3) return { r: m.color, reason: 'checks' };
  return null;
}
