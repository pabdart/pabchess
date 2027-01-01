// Résultats entre joueurs : validation, statistiques et classement.
// Un résultat : { id, at, w: { p, n }, b: { p, n }, r: 'w' | 'b' | 'd' } (p : identifiant du joueur, n : son nom).
const text = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
const player = x => x && text(x.p, 40) && text(x.n, 25);

export function validResult(x, now = Date.now()) {
  return Boolean(x && text(x.id, 40) && Number.isFinite(x.at) && x.at > 0 && x.at < now + 864e5
    && player(x.w) && player(x.b) && x.w.p !== x.b.p && ['w', 'b', 'd'].includes(x.r));
}

// Ajoute les résultats reçus d'un adversaire. Ceux qui me concernent ne viennent que de mes propres parties.
export function mergeResults(mine, received, me, max = 2000) {
  const known = new Set(mine.map(x => x.id)), out = [...mine];
  for (const x of Array.isArray(received) ? received : []) {
    if (!validResult(x) || known.has(x.id) || x.w.p === me || x.b.p === me) continue;
    known.add(x.id);
    out.push({ id: x.id, at: x.at, w: { p: x.w.p, n: x.w.n }, b: { p: x.b.p, n: x.b.n }, r: x.r });
  }
  return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-max);
}

// Classement Elo : tout le monde part de 1200, les parties sont rejouées dans l'ordre.
export function ranking(results) {
  const all = new Map();
  const get = x => {
    const p = all.get(x.p) ?? { p: x.p, elo: 1200, games: 0, wins: 0, draws: 0, losses: 0 };
    p.n = x.n; all.set(x.p, p);
    return p;
  };
  for (const g of [...results].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))) {
    const w = get(g.w), b = get(g.b), s = { w: 1, b: 0, d: 0.5 }[g.r];
    const gain = 32 * (s - 1 / (1 + 10 ** ((b.elo - w.elo) / 400)));
    w.elo += gain; b.elo -= gain;
    for (const [p, v] of [[w, s], [b, 1 - s]]) { p.games++; p[v === 1 ? 'wins' : v ? 'draws' : 'losses']++; }
  }
  return [...all.values()].sort((a, b) => b.elo - a.elo || b.wins - a.wins);
}

// Mes victoires, nulles et défaites contre chaque adversaire, le plus affronté d'abord.
export function versus(results, me) {
  const all = new Map();
  for (const g of results) {
    const c = g.w.p === me ? 'w' : g.b.p === me ? 'b' : null;
    if (!c) continue;
    const o = c === 'w' ? g.b : g.w, x = all.get(o.p) ?? { p: o.p, wins: 0, draws: 0, losses: 0 };
    x.n = o.n; x[g.r === 'd' ? 'draws' : g.r === c ? 'wins' : 'losses']++;
    all.set(o.p, x);
  }
  return [...all.values()].sort((a, b) => b.wins + b.draws + b.losses - a.wins - a.draws - a.losses);
}
