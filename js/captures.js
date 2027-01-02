// Pièces prises par chaque joueur, de la plus forte à la plus faible, et avance en points.
const WORTH = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 };
export function captures(chess) {
  const taken = { w: [], b: [] }, sum = { w: 0, b: 0 };
  for (const m of chess.history({ verbose: true })) if (m.captured) taken[m.color].push(m.captured);
  for (const p of chess.board().flat()) if (p) sum[p.color] += WORTH[p.type];
  const side = (c, o) => ({ taken: taken[c].sort((a, b) => 'qrbnp'.indexOf(a) - 'qrbnp'.indexOf(b)), lead: Math.max(0, sum[c] - sum[o]) });
  return { w: side('w', 'b'), b: side('b', 'w') };
}
