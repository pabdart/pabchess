// Problèmes : thèmes, choix du prochain, score. Logique pure, testée à part.
export const THEMES = {
  mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', backRankMate: 'Mat du couloir',
  fork: 'Fourchette', pin: 'Clouage', skewer: 'Enfilade', discoveredAttack: 'Attaque à la découverte',
  hangingPiece: 'Pièce sans défense', trappedPiece: 'Pièce piégée', sacrifice: 'Sacrifice', deflection: 'Déviation',
  defensiveMove: 'Défense', promotion: 'Promotion', endgame: 'Finale',
};

// « id,fen,coups,niveau,thèmes » ; le premier coup est celui de l'adversaire.
export function parsePuzzles({ themes, list }) {
  return list.map(line => {
    const [id, fen, moves, rating, own] = line.split(',');
    return { id, fen, moves: moves.split(' '), rating: +rating, themes: own.split(' ').map(i => themes[i]) };
  });
}

// Un problème proche du niveau demandé, pas encore vu si possible. target : score visé.
export function pickPuzzle(all, { target, theme = '', seen = [], random = Math.random }) {
  const pool = theme ? all.filter(p => p.themes.includes(theme)) : all;
  const old = new Map(seen.map((id, i) => [id, i])), fresh = pool.filter(p => !old.has(p.id));
  // Tout a été vu : on reprend les plus anciens.
  const list = fresh.length ? fresh : [...pool].sort((a, b) => old.get(a.id) - old.get(b.id)).slice(0, 20);
  const near = list.map(p => [Math.abs(p.rating - target), p]).sort((a, b) => a[0] - b[0]);
  const close = near.filter(([d]) => d <= 100), choice = close.length >= 5 ? close : near.slice(0, 5);
  return choice[Math.floor(random() * choice.length)]?.[1] ?? null;
}

// Score Elo face au niveau du problème ; il bouge plus vite au début.
export function newScore(score, rating, won, played) {
  const k = played < 10 ? 60 : played < 30 ? 40 : 24;
  return Math.max(100, Math.round(score + k * ((won ? 1 : 0) - 1 / (1 + 10 ** ((rating - score) / 400)))));
}

// Jours d'entraînement de suite, aujourd'hui ou hier compris. days : « AAAA-MM-JJ », triés.
export function streak(days, today) {
  const before = d => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10), set = new Set(days);
  let d = set.has(today) ? today : before(today), n = 0;
  while (set.has(d)) { n++; d = before(d); }
  return n;
}

// ---------- Parcours : six rangs de dix niveaux, de plus en plus durs ----------
const EARLY = ['mateIn1', 'hangingPiece', 'fork', '', 'mateIn2', 'endgame', '', 'backRankMate', 'promotion', ''];
const LATE = ['fork', 'pin', 'sacrifice', '', 'mateIn3', 'endgame', '', 'deflection', 'discoveredAttack', ''];
export const TIERS = [['Bois', 'p', 500, EARLY], ['Pierre', 'n', 800, EARLY], ['Bronze', 'b', 1100, LATE], ['Argent', 'r', 1400, LATE], ['Or', 'q', 1700, LATE], ['Cristal', 'k', 2000, LATE]];
export const LEVELS = TIERS.length * 10, HEARTS = 3, PER_LEVEL = 3;

// Niveau n (à partir de 1). hard : plus dur que ses voisins ; boss : épreuve de fin de rang.
export function levelInfo(n) {
  const tier = Math.floor((n - 1) / 10), i = (n - 1) % 10, [name, piece, base, themes] = TIERS[tier];
  const boss = i === 9, hard = i === 3 || i === 6;
  return { n, tier, name, piece, boss, hard, theme: themes[i], target: base + 30 * i + (boss ? 150 : hard ? 120 : 0) };
}
// path : { niveau: étoiles }. L'épreuve d'un rang est ouverte dès qu'on y entre : la réussir mène au rang suivant.
export function isOpen(path, n) {
  if (n < 1 || n > LEVELS) return false;
  const first = Math.floor((n - 1) / 10) * 10 + 1, entered = first === 1 || path[first - 1] > 0;
  return Boolean(path[n] > 0 || entered && (n === first || n === first + 9 || path[n - 1] > 0));
}
export function currentLevel(path) {
  return Math.min(LEVELS, Math.max(0, ...Object.keys(path).filter(n => path[n] > 0).map(Number)) + 1);
}
export const starsFor = hearts => Math.max(0, Math.min(3, hearts));
