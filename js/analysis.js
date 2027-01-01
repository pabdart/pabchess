// Cœur de l'analyse : aucune dépendance au navigateur, testable avec node --test.
import { Chess } from '../vendor/chess.js';

/* ---------- Réglages ---------- */

// Perte de « points attendus » (probabilité de gain, de 0 à 1).
// Seuils publiés par chess.com pour son classement des coups.
export const LIMITS = { excellent: 0.02, good: 0.05, inaccuracy: 0.10, mistake: 0.20 };
// Écart minimal avec le deuxième choix du moteur pour qu'un coup soit « très bon ».
const ONLY_MOVE_GAP = 0.15;

export const CLASSES = {
  brilliant:  { label: 'Brillant',     mark: '!!' },
  great:      { label: 'Très bon',     mark: '!' },
  best:       { label: 'Meilleur',     mark: '★' },
  excellent:  { label: 'Excellent',    mark: '✓' },
  good:       { label: 'Bon',          mark: '●' },
  book:       { label: 'Théorique',    mark: '≡' },
  forced:     { label: 'Forcé',        mark: '→' },
  inaccuracy: { label: 'Imprécision',  mark: '?!' },
  mistake:    { label: 'Erreur',       mark: '?' },
  miss:       { label: 'Occasion manquée', mark: '✕' },
  blunder:    { label: 'Gaffe',        mark: '??' },
};
export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/* ---------- Évaluations ---------- */

// Un score est { cp } ou { mate }, du point de vue du camp au trait.
// mate = 0 : le camp au trait est déjà maté.
export function winProb(s) {
  if (s.mate !== undefined) return s.mate > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-0.00368208 * s.cp));
}

export const negate = s => s.mate !== undefined
  ? (s.mate === 0 ? { mate: 1, done: true } : { mate: -s.mate })
  : { cp: -s.cp };

export function formatScore(s) { // s du point de vue des Blancs
  if (s.done) return 'mat';
  if (s.mate !== undefined) return s.mate === 0 ? 'mat' : `${s.mate > 0 ? '+' : '−'}M${Math.abs(s.mate)}`;
  const v = Math.abs(s.cp / 100).toFixed(1);
  return v === '0.0' ? '0.0' : (s.cp > 0 ? '+' : '−') + v;
}

// Précision d'un coup (formule publique de Lichess ; celle de chess.com n'est pas publiée).
export function moveAccuracy(loss) {
  const a = 103.1668 * Math.exp(-0.04354 * loss * 100) - 3.1669;
  return Math.min(100, Math.max(0, a + 1));
}

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const stdev = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

// Précision sur la partie : moyenne pondérée par la tension de la position,
// puis moyennée avec la moyenne harmonique, qui pénalise les grosses fautes.
export function gameAccuracy(moves, color) {
  if (!moves.some(m => m.color === color)) return null;
  const wins = [moves[0].winWhiteBefore, ...moves.map(m => m.winWhiteAfter)].map(w => w * 100);
  const size = Math.min(8, Math.max(2, Math.floor(moves.length / 10)));
  const acc = [], weights = [];
  moves.forEach((m, i) => {
    if (m.color !== color) return;
    const start = Math.max(0, Math.min(i + 2 - size, wins.length - size));
    weights.push(Math.min(12, Math.max(0.5, stdev(wins.slice(start, start + size)))));
    acc.push(m.accuracy);
  });
  const weighted = acc.reduce((t, a, i) => t + a * weights[i], 0) / weights.reduce((x, y) => x + y, 0);
  const harmonic = acc.length / acc.reduce((t, a) => t + 1 / Math.max(a, 1), 0);
  return (weighted + harmonic) / 2;
}

/* ---------- Niveau Elo ---------- */

// Calibré sur de vraies parties Lichess classées (voir README). L'indice d'une partie suit
// une droite en fonction de l'Elo, avec un bruit important : indice = a + b × Elo ± s.
const ELO = { a: 977, b: 0.412, s: 204, mean: 1600, sd: 400 };
// Écart propre au joueur et à la cadence, qui ne disparaît pas en ajoutant des parties.
const ELO_FLOOR = 100;
const MIN_MOVES = 8;

// Indice de qualité d'une partie, hors coups théoriques et forcés. null si trop courte.
export function skillIndex(moves, color) {
  const own = moves.filter(m => m.color === color && m.cls !== 'book' && m.cls !== 'forced');
  if (own.length < MIN_MOVES) return null;
  const book = moves.filter(m => m.color === color && m.cls === 'book').length;
  // Une faute compte moins quand la partie est déjà gagnée ou perdue.
  const tension = own.map(m => 4 * m.winWhiteBefore * (1 - m.winWhiteBefore) + 0.05);
  const weighted = own.reduce((t, m, i) => t + m.loss * tension[i], 0) / tension.reduce((x, y) => x + y, 0);
  const early = mean(own.slice(0, 12).map(m => m.loss));
  return 1794 - 3846 * weighted - 3229 * early + 64.5 * book;
}

// Écart approximatif entre les deux sites : Lichess affiche environ 300 points de plus
// vers 1000, et l'écart se referme vers 2500 (ordres de grandeur relevés par la communauté).
const lichessGap = r => 300 * Math.min(1, Math.max(0, (2500 - r) / 1500));

// Classement affiché dans le PGN, et site d'où il vient. null s'il est absent.
export function ratingOf(headers, color) {
  const value = Number(headers[color === 'w' ? 'WhiteElo' : 'BlackElo']);
  const from = `${headers.Site || ''} ${headers.Link || ''}`;
  const site = /chess\.com/i.test(from) ? 'chess.com' : /lichess/i.test(from) ? 'Lichess' : null;
  return value >= 100 && site ? { value, site } : null;
}

// Combine une ou plusieurs parties. Point de départ : le classement connu du joueur
// (le résultat est alors sur la même échelle), sinon la moyenne des joueurs Lichess.
export function estimateElo(indexes, rating = null) {
  if (!indexes.length) return null;
  const { a, b, s } = ELO;
  const gap = rating?.site === 'chess.com' ? lichessGap(rating.value) : 0;
  const mu = rating ? rating.value + gap : ELO.mean, sd = rating ? 250 : ELO.sd;
  const weight = 1 / sd ** 2 + indexes.length * (b / s) ** 2;
  const elo = (mu / sd ** 2 + indexes.reduce((t, x) => t + (x - a) * b / s ** 2, 0)) / weight - gap;
  const margin = Math.hypot(Math.sqrt(1 / weight), ELO_FLOOR), r = v => Math.max(100, Math.round(v / 50) * 50);
  return { elo: r(elo), low: r(elo - margin), high: r(elo + margin), scale: rating?.site ?? 'Lichess' };
}

/* ---------- Lecture du PGN ---------- */

export const epd = fen => fen.split(' ').slice(0, 4).join(' ');

export function parseGame(pgn) {
  const g = new Chess();
  g.loadPgn(pgn.replace(/\r/g, '').trim());
  const history = g.history({ verbose: true });
  if (!history.length) throw new Error('Aucun coup trouvé dans ce PGN.');
  const clocks = new Map();
  for (const c of g.getComments()) {
    const m = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/.exec(c.comment || '');
    if (m) clocks.set(c.fen, +m[1] * 3600 + +m[2] * 60 + +m[3]);
  }
  return {
    headers: g.getHeaders(),
    fens: [history[0].before, ...history.map(m => m.after)],
    moves: history.map(m => ({
      san: m.san, uci: m.lan, from: m.from, to: m.to, color: m.color, piece: m.piece,
      captured: m.captured, before: m.before, after: m.after, clock: clocks.get(m.after),
    })),
  };
}

// Position terminale : score connu sans moteur. Sinon null.
export function terminalScore(fen) {
  const g = new Chess(fen);
  if (g.isCheckmate()) return { mate: 0 };
  if (g.isStalemate() || g.isInsufficientMaterial()) return { cp: 0 };
  return null;
}

/* ---------- Matériel et sacrifices ---------- */

// Gain matériel net pour le camp au trait s'il capture sur `square` (échanges compris).
export function exchangeGain(g, square) {
  const target = g.get(square);
  if (!target) return 0;
  const caps = g.moves({ verbose: true }).filter(m => m.to === square && m.captured);
  if (!caps.length) return 0;
  caps.sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
  g.move(caps[0]);
  const gain = VALUE[target.type] - exchangeGain(g, square);
  g.undo();
  return Math.max(0, gain);
}

// Vrai si le coup laisse en prise une pièce (pas un pion) pour plus que ce qu'il a pris.
export function isSacrifice(move) {
  const g = new Chess(move.after);
  const squares = new Set(g.moves({ verbose: true })
    .filter(m => m.captured && m.captured !== 'p').map(m => m.to));
  const won = move.captured ? VALUE[move.captured] : 0;
  return [...squares].some(sq => exchangeGain(g, sq) - won >= 2);
}

/* ---------- Classement des coups ---------- */

export function classify({ move, legalCount, isBook, isBest, loss, before, after, second, prev, sacrifice, winsMaterial, checkmate }) {
  if (isBook) return 'book';
  if (legalCount === 1) return 'forced';
  if (checkmate) return 'best';
  if (isBest || loss < LIMITS.excellent) {
    const alreadyWon = second !== null && second >= 0.95;
    if (sacrifice && !alreadyWon && after >= 0.5) return 'brilliant';
    const onlyMove = isBest && second !== null && before - second >= ONLY_MOVE_GAP;
    const recapture = prev && prev.captured && prev.to === move.to;
    if (onlyMove && !recapture && !winsMaterial && after >= 0.4) return 'great';
  }
  if (isBest) return 'best';
  if (loss < LIMITS.excellent) return 'excellent';
  if (loss < LIMITS.good) return 'good';
  // L'adversaire vient de se tromper et on n'en profite pas, sans se mettre en danger.
  if (loss >= LIMITS.inaccuracy && prev && prev.loss >= LIMITS.inaccuracy && before >= 0.6 && after >= 0.4) return 'miss';
  if (loss < LIMITS.inaccuracy) return 'inaccuracy';
  return loss < LIMITS.mistake ? 'mistake' : 'blunder';
}

// evalBefore / evalAfter : { lines: [{ score, pv: [uci…] }] }, score du camp au trait.
export function judgeMove({ move, evalBefore, evalAfter, prev = null, isBook = false }) {
  const lines = evalBefore.lines;
  const best = lines[0];
  const isBest = best.pv[0] === move.uci;
  const before = winProb(best.score);
  const scoreAfter = negate(evalAfter.lines[0].score);
  const rawAfter = winProb(scoreAfter);
  const loss = isBest ? 0 : Math.max(0, before - rawAfter);
  const g = new Chess(move.before);
  const white = move.color === 'w';
  const winsMaterial = Boolean(move.captured) && exchangeGain(g, move.to) > 0;
  const cls = classify({
    move, isBook, isBest, loss, before, prev, winsMaterial, checkmate: scoreAfter.done === true,
    legalCount: g.moves().length,
    after: rawAfter,
    second: lines[1] ? winProb(lines[1].score) : null,
    sacrifice: loss < LIMITS.excellent && isSacrifice(move),
  });
  return {
    ...move, cls, loss, isBest, accuracy: moveAccuracy(loss),
    best: { uci: best.pv[0], pv: best.pv, score: white ? best.score : negate(best.score) },
    // Meilleurs coups possibles à la place de celui-ci, score vu des Blancs.
    choices: lines.filter(l => l.pv.length).map(l => ({ pv: l.pv, score: white ? l.score : negate(l.score) })),
    reply: evalAfter.lines[0].pv,
    score: white ? scoreAfter : evalAfter.lines[0].score,
    winWhiteBefore: white ? before : 1 - before,
    winWhiteAfter: white ? rawAfter : 1 - rawAfter,
  };
}

function phaseOf(fen, moveNo) {
  const big = (fen.split(' ')[0].match(/[nbrqNBRQ]/g) || []).length;
  return big <= 6 ? 'end' : moveNo <= 10 && big > 10 ? 'open' : 'mid';
}

// evals[i] : évaluation de game.fens[i]. book : données de data/openings.json.
export function buildReport(game, evals, book) {
  const moves = [];
  let opening = null, inBook = Boolean(book);
  game.moves.forEach((move, i) => {
    const hit = book?.index[epd(move.after)];
    inBook = inBook && hit !== undefined;
    if (hit >= 0) opening = book.names[hit];
    const m = judgeMove({ move, evalBefore: evals[i], evalAfter: evals[i + 1], prev: moves[i - 1], isBook: inBook });
    m.opening = opening;
    m.phase = phaseOf(move.before, Number(move.before.split(' ')[5]));
    moves.push(m);
  });
  const side = color => {
    const own = moves.filter(m => m.color === color);
    const counts = Object.fromEntries(Object.keys(CLASSES).map(k => [k, own.filter(m => m.cls === k).length]));
    const phases = Object.fromEntries(['open', 'mid', 'end'].map(p => {
      const a = own.filter(m => m.phase === p).map(m => m.accuracy);
      return [p, a.length ? mean(a) : null];
    }));
    return { accuracy: gameAccuracy(moves, color), counts, phases, index: skillIndex(moves, color) };
  };
  return { moves, opening, w: side('w'), b: side('b') };
}

/* ---------- Textes ---------- */

const FR = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
export const sanFr = san => san.startsWith('O') ? san : san.replace(/[KQRBN]/g, c => FR[c]);

// Coup lu à voix haute : « Cavalier prend f3, échec ».
const SPOKEN = { K: 'Roi', Q: 'Dame', R: 'Tour', B: 'Fou', N: 'Cavalier' };
export function sanSpoken(san) {
  const end = san.endsWith('#') ? ', échec et mat' : san.endsWith('+') ? ', échec' : '';
  const s = san.replace(/[+#]/, '');
  if (s === 'O-O') return 'Petit roque' + end;
  if (s === 'O-O-O') return 'Grand roque' + end;
  const [, piece, from, takes, to, promo] = /^([KQRBN]?)([a-h]?[1-8]?)(x?)([a-h][1-8])(?:=([QRBN]))?$/.exec(s);
  return [piece ? SPOKEN[piece] : 'Pion', from, takes && 'prend', to].filter(Boolean).join(' ')
    + (promo ? `, promotion en ${SPOKEN[promo].toLowerCase()}` : '') + end;
}

// Variante UCI → liste de coups en notation française, numérotée.
export function lineToText(fen, pv, max = 6) {
  const g = new Chess(fen), out = [];
  for (const uci of pv.slice(0, max)) {
    const no = g.moveNumber(), white = g.turn() === 'w';
    let m;
    try { m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { break; }
    out.push((white ? `${no}. ` : out.length ? '' : `${no}… `) + sanFr(m.san));
  }
  return out.join(' ');
}

// Variante UCI → liste de coups jouables sur l'échiquier.
export function expandLine(fen, pv) {
  const g = new Chess(fen), out = [];
  for (const uci of pv) {
    try {
      const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push({ san: m.san, from: m.from, to: m.to, before: m.before, after: m.after });
    } catch { break; }
  }
  return out;
}

const NOUN = {
  brilliant: 'est brillant !', great: 'est un très bon coup', best: 'est le meilleur coup',
  excellent: 'est excellent', good: 'est un bon coup', book: 'est un coup théorique', forced: 'est le seul coup légal',
  inaccuracy: 'est une imprécision', mistake: 'est une erreur', miss: 'est une occasion manquée', blunder: 'est une gaffe',
};

// say : façon de nommer les coups (écrite par défaut, sanSpoken pour la voix).
export function explain(m, say = sanFr) {
  const title = `${say(m.san)} ${NOUN[m.cls]}`;
  if (m.after && new Chess(m.after).isCheckmate()) return { title, text: 'Échec et mat.' };
  const own = m.color === 'w' ? m.score : negate(m.score);       // après le coup, vu du joueur
  const had = m.color === 'w' ? m.best.score : negate(m.best.score);
  const first = (fen, pv) => { const [x] = expandLine(fen, pv.slice(0, 1)); return x ? say(x.san) : ''; };
  const bestSan = first(m.before, m.best.pv);
  const text = [];
  if (m.cls === 'brilliant') text.push('Un sacrifice de matériel qui fonctionne.');
  if (m.cls === 'great') text.push('C’était le seul coup à tenir la position : tous les autres étaient nettement moins bons.');
  if (m.cls === 'book' && m.opening) text.push(`${m.opening.slice(4)} (${m.opening.slice(0, 3)}).`);
  if (BAD.has(m.cls)) {
    if (m.cls === 'miss') text.push('L’adversaire venait de se tromper, et il y avait mieux pour en profiter.');
    if (had.mate > 0 && !(own.mate > 0)) text.push(`Il y avait un mat en ${had.mate}.`);
    if (own.mate < 0) text.push(`Ce coup permet un mat en ${-own.mate}.`);
    else if (m.reply?.length) {
      const reply = first(m.after, m.reply);
      if (reply) text.push(`La meilleure réponse est ${reply}.`);
    }
  }
  if (!m.isBest && !['book', 'forced'].includes(m.cls)) text.push(`Le meilleur coup était ${bestSan}.`);
  return { title, text: text.join(' ') };
}
