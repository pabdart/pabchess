// Idées tactiques et stratégiques d'un coup : clouage, fourchette, découverte, pièce en prise, développement…
// Tout est vérifié sur l'échiquier et dans la suite du moteur ; rien n'est annoncé au hasard.
import { Chess } from '../vendor/chess.js';
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const other = c => c === 'w' ? 'b' : 'w';
const LINES = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
LINES.q = [...LINES.b, ...LINES.r];
const name = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8 ? 'abcdefgh'[x] + (y + 1) : null;
const xy = s => [s.charCodeAt(0) - 97, s[1] - 1];
const load = fen => new Chess(fen, { skipValidation: true });
const step = (g, uci) => { try { return g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return null; } };
const pieces = (g, color) => g.board().flat().filter(p => p?.color === color);

// Pièces rencontrées sur une ligne depuis sq : au plus les deux premières.
function ray(g, sq, [dx, dy]) {
  const out = []; let [x, y] = xy(sq), s;
  while (out.length < 2 && (s = name(x += dx, y += dy))) { const p = g.get(s); if (p) out.push({ ...p, square: s }); }
  return out;
}
// Ce que le camp `by` gagne en prenant sur sq, échanges compris, sans tenir compte du trait.
export function winOn(g, sq, by) {
  const t = g.get(sq);
  if (!t || t.type === 'k') return 0;
  const take = (side, value) => {
    const from = g.attackers(sq, side).map(s => ({ s, p: g.get(s) })).sort((a, b) => WORTH[a.p.type] - WORTH[b.p.type])[0];
    if (!from || (from.p.type === 'k' && g.attackers(sq, other(side)).length)) return 0;
    g.remove(from.s); const old = g.get(sq); g.remove(sq); g.put(from.p, sq);
    const gain = value - take(other(side), WORTH[from.p.type]);
    g.remove(sq); g.put(old, sq); g.put(from.p, from.s);
    return Math.max(0, gain);
  };
  return take(by, WORTH[t.type]);
}
const sum = (g, c) => pieces(g, c).reduce((n, p) => n + (p.type === 'k' ? 0 : WORTH[p.type]), 0);

// Suite jouée coup par coup : { moves, gain, mate }. gain : matériel gagné par le premier joueur, réponse comprise.
export function follow(fen, pv, max = 8) {
  const g = load(fen), c = g.turn(), start = sum(g, c) - sum(g, other(c)), moves = [];
  let gain = 0;
  for (const uci of pv.slice(0, max)) {
    const m = step(g, uci);
    if (!m) break;
    moves.push(m);
    if (g.isCheckmate()) return { moves, gain: 99, mate: m.color === c };
    if (m.color !== c) gain = sum(g, c) - sum(g, other(c)) - start;
  }
  if (moves.length % 2) { const last = moves.at(-1), now = sum(g, c) - sum(g, other(c)) - start; gain = now - winOn(g, last.to, other(c)); }
  return { moves, gain, mate: false };
}

// Idée tactique du coup m : { key, by, targets, san } ou null.
function motif(m, next, gain) {
  const g = load(m.after), c = m.color, foe = other(c), was = load(m.before), me = { type: m.promotion ?? m.piece, color: c, square: m.to };
  const give = (key, targets = [], by = me) => ({ key, by, targets, move: m });
  const safe = winOn(g, m.to, foe) === 0, check = g.isCheck();
  const at = s => ({ ...g.get(s), square: s });
  if (g.isCheckmate()) {
    const k = pieces(g, foe).find(p => p.type === 'k'), home = foe === 'w' ? '1' : '8';
    const [kx] = xy(k.square), front = [-1, 0, 1].map(d => name(kx + d, home === '1' ? 1 : 6)).filter(Boolean);
    const along = k.square[1] === home && m.to[1] === home && 'rq'.includes(me.type) && front.filter(q => g.get(q)?.color === foe).length > 1;
    return give(along ? 'corridor' : 'mat', [k]);
  }
  // Découverte : une pièce restée en place attaque par la case libérée.
  for (const p of pieces(g, c)) {
    if (p.square === m.to || !LINES[p.type]) continue;
    for (const d of LINES[p.type]) {
      const [hit] = ray(g, p.square, d), [old] = ray(was, p.square, d);
      if (old?.square !== m.from || !hit || hit.color !== foe) continue;
      if (hit.type === 'k') return give(g.attackers(hit.square, c).length > 1 ? 'double' : 'decouverteEchec', [hit], p);
      if (gain >= 2 && WORTH[hit.type] >= 3 && hit.square !== m.to && winOn(g, hit.square, c) >= 2 && winOn(was, hit.square, c) < 2) return give('decouverte', [hit], p);
    }
  }
  // Fourchette : deux cibles que la pièce peut vraiment prendre.
  const aim = pieces(g, foe).filter(p => g.attackers(p.square, c).includes(m.to)
    && (p.type === 'k' || WORTH[p.type] > WORTH[me.type] || (p.type !== 'p' && !g.attackers(p.square, foe).length)));
  if (aim.length > 1 && safe && gain >= 2) return give('fourchette', aim.sort((a, b) => WORTH[b.type] - WORTH[a.type]).slice(0, 2));
  // Double attaque : deux nouvelles cibles, pions compris.
  const fresh = pieces(g, foe).filter(p => p.type !== 'k' && g.attackers(p.square, c).includes(m.to) && winOn(g, p.square, c) >= 1 && winOn(was, p.square, c) < 1);
  if (fresh.length > 1 && safe && !m.captured) return give('menaces', fresh.sort((a, b) => WORTH[b.type] - WORTH[a.type]).slice(0, 2));
  // Pièce en prise.
  if (m.captured && m.captured !== 'p' && gain >= 2 && winOn(was, m.to, c) >= 2) {
    const t = { type: m.captured, color: foe, square: m.to };
    return give(was.attackers(m.to, foe).length ? 'mal' : 'prise', [t]);
  }
  // Clouage et enfilade, par la pièce qui vient de bouger.
  if (LINES[me.type]) for (const d of LINES[me.type]) {
    const [a, b] = ray(g, m.to, d);
    if (!b || a.color !== foe || b.color !== foe) continue;
    if (!safe) continue;
    if ((a.type === 'k' || (WORTH[a.type] > WORTH[b.type] && WORTH[a.type] > WORTH[me.type])) && b.type !== 'p' && gain >= 2) return give('enfilade', [a, b]);
    const already = m.captured ? [] : pieces(was, c).filter(p => p.square === m.from && LINES[p.type]?.some(e => { const [u, v] = ray(was, p.square, e); return u?.square === a.square && v?.square === b.square; }));
    if (a.type !== 'p' && a.type !== 'k' && !already.length && (b.type === 'k' || (WORTH[b.type] > WORTH[a.type] && WORTH[b.type] > WORTH[me.type] && gain >= 1))) return give('clouage', [a, b]);
  }
  // Le défenseur d'une pièce est pris, puis la pièce tombe.
  if (m.captured && next?.captured && next.to !== m.to && gain >= 2 && WORTH[next.captured] >= 3) {
    const d = was.attackers(next.to, foe);
    if (d.includes(m.to) && d.length === 1) return give('defenseur', [{ type: m.captured, color: foe, square: m.to }, { type: next.captured, color: foe, square: next.to }]);
  }
  // Pièce enfermée : attaquée, et perdue où qu'elle aille.
  if (!check && gain >= 2) for (const p of pieces(g, foe)) {
    if (WORTH[p.type] < 3 || p.type === 'k' || winOn(g, p.square, c) < 2 || winOn(was, p.square, c) >= 2) continue;
    const out = g.moves({ square: p.square, verbose: true });
    if (out.every(x => { const h = load(x.after); return winOn(h, x.to, c) - (x.captured ? WORTH[x.captured] : 0) >= 1; })) return give('piege', [p]);
  }
  if (m.promotion && gain >= 2) return give('promotion');
  return null;
}
// Première idée tactique d'une suite. later : nombre de coups qui la préparent.
export function tactic(fen, pv) {
  if (!pv?.length) return null;
  const { moves, gain } = follow(fen, pv);
  for (let i = 0; i < Math.min(moves.length, 5); i += 2) {
    const was = moves[i - 1], t = was?.captured && was.to === moves[i].to ? null : motif(moves[i], moves[i + 2], gain);
    if (t) return 'mat menaces'.includes(t.key) && i ? null : { ...t, later: i / 2, gain };
    if (gain < 1) break;
  }
  return null;
}

// But stratégique d'un coup calme : { key, ... } ou null.
export function plan(fen, uci) {
  const was = load(fen), g = load(fen), m = uci && step(g, uci);
  if (!m) return null;
  const c = m.color, foe = other(c), no = was.moveNumber(), big = was.board().flat().filter(p => p && !'pk'.includes(p.type)).length, home = c === 'w' ? '1' : '8';
  const file = f => g.board().flat().filter(p => p?.type === 'p' && p.square[0] === f);
  if (/^O-O/.test(m.san)) return { key: 'roque', move: m };
  if (!m.captured && WORTH[m.piece] >= 3 && m.piece !== 'k' && winOn(was, m.from, foe) >= 2 && winOn(g, m.to, foe) < 1) return { key: 'sauver', move: m };
  if (!m.captured) { const saved = pieces(was, c).find(p => WORTH[p.type] >= 3 && p.type !== 'k' && p.square !== m.from && winOn(was, p.square, foe) >= 2 && winOn(g, p.square, foe) < 1); if (saved) return { key: 'defendre', move: m, target: saved }; }
  if (m.piece === 'k' && big <= 6) return { key: 'roi', move: m };
  if (m.piece === 'p') {
    const [x, y] = xy(m.to), ahead = pieces(g, foe).some(p => p.type === 'p' && Math.abs(xy(p.square)[0] - x) <= 1 && (c === 'w' ? xy(p.square)[1] > y : xy(p.square)[1] < y));
    if (!ahead && (c === 'w' ? y >= 4 : y <= 3)) return { key: 'passe', move: m };
    if (!m.captured && no <= 15 && big > 6 && /^[de][45]/.test(m.to)) return { key: 'centre', move: m };
  }
  if ('nb'.includes(m.piece) && m.from[1] === home && no <= 15) return { key: 'developper', move: m };
  if (m.piece === 'r' && !m.captured && m.from[0] !== m.to[0] && !file(m.to[0]).some(p => p.color === c)) return { key: 'colonne', move: m, open: !file(m.to[0]).length };
  const hit = pieces(g, foe).filter(p => WORTH[p.type] > WORTH[m.piece] && p.type !== 'k' && g.attackers(p.square, c).includes(m.to)).sort((a, b) => WORTH[b.type] - WORTH[a.type])[0];
  if (hit && winOn(g, m.to, foe) < 1) return { key: 'attaquer', move: m, target: hit };
  return null;
}
