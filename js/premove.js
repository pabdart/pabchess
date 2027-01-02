// Coups prévus pendant le tour de l'adversaire. Les cases proposées suivent le mouvement de la pièce
// sans tenir compte de ce qui la gêne : la position aura changé quand le coup sera joué.
const at = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8 ? 'abcdefgh'[x] + (y + 1) : null;
const RAYS = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
RAYS.q = RAYS.k = [...RAYS.r, ...RAYS.b];
const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

// Cases possibles pour la pièce : [{ to, lan, captured, own }]. own : case d'une de mes pièces, pour reprendre.
export function premoves(chess, sq) {
  const p = chess.get(sq);
  if (!p) return [];
  const x = sq.charCodeAt(0) - 97, y = sq[1] - 1, out = [], add = s => { if (s) out.push(s); };
  if (p.type === 'p') {
    const d = p.color === 'w' ? 1 : -1;
    add(at(x, y + d)); add(at(x - 1, y + d)); add(at(x + 1, y + d));
    if (y === (d > 0 ? 1 : 6)) add(at(x, y + 2 * d));
  } else if (p.type === 'n') for (const [a, b] of JUMPS) add(at(x + a, y + b));
  else for (const [a, b] of RAYS[p.type]) for (let n = 1; n <= (p.type === 'k' ? 1 : 7); n++) add(at(x + a * n, y + b * n));
  if (p.type === 'k') { const r = chess.fen().split(' ')[2], [k, q] = p.color === 'w' ? 'KQ' : 'kq'; if (r.includes(k)) add(at(x + 2, y)); if (r.includes(q)) add(at(x - 2, y)); }
  return out.flatMap(to => {
    const t = chess.get(to);
    if (t?.type === 'k') return [];
    return [{ to, lan: sq + to + (p.type === 'p' && /[18]/.test(to[1]) ? 'q' : ''), captured: t && t.color !== p.color ? t.type : undefined, own: t?.color === p.color }];
  });
}
// Position telle qu'elle serait après mes coups prévus, toujours à moi de jouer.
export function preview(fen, list, color) {
  const [rows, , rights] = fen.split(' '), b = rows.split('/').map(r => [...r.replace(/\d/g, n => ' '.repeat(n))]);
  let castle = rights;
  const pos = s => [8 - s[1], s.charCodeAt(0) - 97];
  for (const uci of list) {
    const [y1, x1] = pos(uci), [y2, x2] = pos(uci.slice(2)), p = b[y1][x1];
    b[y1][x1] = ' '; b[y2][x2] = uci[4] ? (color === 'w' ? uci[4].toUpperCase() : uci[4]) : p;
    if (/k/i.test(p)) {
      if (Math.abs(x2 - x1) === 2) { const from = x2 > x1 ? 7 : 0; b[y2][(x1 + x2) / 2] = b[y1][from]; b[y1][from] = ' '; }
      castle = castle.replace(color === 'w' ? /[KQ]/g : /[kq]/g, '');
    }
    for (const [c, sq] of [['K', 'h1'], ['Q', 'a1'], ['k', 'h8'], ['q', 'a8']]) if (uci.includes(sq)) castle = castle.replace(c, '');
  }
  return `${b.map(r => r.join('').replace(/ +/g, s => s.length)).join('/')} ${color} ${castle || '-'} - 0 1`;
}
