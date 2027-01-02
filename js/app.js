import { flagEmoji, flagList } from './flags.js';
import { Chess } from '../vendor/chess.js';
import { coach, lessons } from './coach.js';
import { BAD, CLASSES, buildReport, estimateElo, expandLine, explain, formatScore, judgeMove, lineToText, negate, parseGame, ratingOf, sanFr, sanSpoken, terminalScore, winProb } from './analysis.js';
import { analyseAll, stopAll } from './engine.js';
import { findGame, profile, recentGames } from './chesscom.js';
import { canSpeak, hush, onVoices, say, useVoice } from './voice.js';
import { ranking } from './ranking.js';
import { Board, badge } from './board.js';
import { setupPlay } from './play.js';
import { setupGlass } from './glass.js';
import { setupFloats } from './floats.js';
import { loadPhoto, placePhoto, removePhoto, savePhoto, shrink } from './photo.js';
import { setupTrain } from './train.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const LEVELS = { fast: { depth: 12, ms: 1500 }, standard: { depth: 16, ms: 5000 }, deep: { depth: 20, ms: 15000 } };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('cr.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cr.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};

const online = Boolean(window.claude); // version hébergée sur Claude : pas d'accès à chess.com
let book = null, page = 'review', play = null, train = null;
// game, evals, report : partie affichée ; ply : nombre de coups joués ;
// pv : variante du moteur montrée sur l'échiquier ({ moves, k, n, score }) ;
// line : coups joués librement à partir de ply ; retry : indice du coup à améliorer.
const S = { game: null, evals: [], report: null, ply: 0, line: [], pv: null, retry: null, thinking: false, busy: false, run: 0 };
const board = new Board($('board'), playFree);

/* ---------- Position courante ---------- */

const last = () => S.line.at(-1) ?? (S.ply ? S.report?.moves[S.ply - 1] ?? S.game.moves[S.ply - 1] : null);
const fenNow = () => S.pv ? S.pv.moves[S.pv.k - 1].after : S.line.at(-1)?.after ?? S.game.fens[S.ply];
const evalNow = () => S.line.length ? S.line.at(-1).evalAfter : S.evals[S.ply];
const whiteScore = (ev, fen) => fen.split(' ')[1] === 'w' ? ev.lines[0].score : negate(ev.lines[0].score);

function goto(ply) {
  if (!S.game) return;
  S.line = []; S.pv = null; S.retry = null; S.run++; S.thinking = false;
  S.ply = Math.max(0, Math.min(S.game.moves.length, ply));
  render();
}

/* ---------- Affichage ---------- */

const ARROW = { best: '#62a81f', reply: '#f5301f', next: '#2f86e8' };
const still = () => !store.get('motion', true) || matchMedia('(prefers-reduced-motion: reduce)').matches;
// Vert : le meilleur coup. Rouge : la réponse adverse qui punit une faute. Bleu : suite d'une variante.
function arrowsFor(m, cls, showBest) {
  if (!store.get('arrows', true)) return [];
  if (S.pv) {
    const n = S.pv.moves[S.pv.k];
    return n ? [{ uci: n.from + n.to, color: ARROW.next }] : [];
  }
  const out = [];
  if (showBest && BAD.has(cls) && m.reply?.length) out.push({ uci: m.reply[0], color: ARROW.reply });
  if (showBest) out.push({ uci: m.best.uci, color: ARROW.best });
  return out;
}
const keysHtml = list => store.get('arrows', true) ? `<p class="keys">${list.map(([k, t]) => `<span><i class="key" style="--k:${ARROW[k]}"></i>${t}</span>`).join('')}</p>` : '';

function render() {
  const fen = fenNow(), ev = evalNow(), m = last(), shown = S.pv?.moves[S.pv.k - 1];
  const cls = S.pv ? (S.pv.k === 1 && S.pv.n === 0 ? 'best' : null) : m?.cls;
  const hideBest = S.retry !== null;
  const showArrow = cls && !S.pv && !m.isBest && !['book', 'forced'].includes(cls) && !hideBest;
  board.show({
    fen, from: (shown ?? m)?.from, to: (shown ?? m)?.to, cls, mark: cls && CLASSES[cls].mark,
    arrows: arrowsFor(m, cls, showArrow), animate: !still(),
    live: S.report && !S.pv && !S.busy && !S.thinking,
  });
  if (ev) {
    const score = S.pv?.score ?? m?.score ?? whiteScore(ev, fen), w = winProb(score);
    $('evalbar').firstElementChild.style.height = w * 100 + '%';
    $('evalbar').lastElementChild.textContent = formatScore(score).replace(/^[+−]/, '');
    $('evalbar').classList.toggle('neg', w < 0.5);
    $('evalbar').setAttribute('aria-label', `Évaluation : ${formatScore(score)}`);
  }
  $('evalbar').classList.toggle('flip', board.flipped);
  const colors = board.flipped ? ['w', 'b'] : ['b', 'w'];
  ['top', 'bottom'].forEach((id, i) => { $(id).innerHTML = playerHtml(colors[i]); });
  $('first').disabled = $('prev').disabled = !S.ply && !S.line.length && !S.pv;
  $('last').disabled = S.ply === S.game.moves.length && !S.pv;
  $('next').disabled = S.pv ? S.pv.k === S.pv.moves.length : S.ply === S.game.moves.length;
  if (!S.report) return;
  renderCoach(m);
  narrate(m);
  const cur = $('graph').querySelector('.cur');
  cur.style.left = S.ply / S.game.moves.length * 100 + '%';
  const list = $('moves');
  list.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const btn = list.querySelector(`[data-ply="${S.ply}"]`);
  if (btn) {
    btn.setAttribute('aria-current', 'true');
    const top = btn.parentElement.offsetTop;
    if (top < list.scrollTop || top + 40 > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2;
  } else list.scrollTop = 0;
}

const clockText = s => {
  if (s === undefined) return '';
  const t = Math.floor(s), h = Math.floor(t / 3600), p = n => String(n).padStart(2, '0');
  return h ? `${h}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}` : `${Math.floor(t / 60)}:${p(t % 60)}`;
};
const known = v => v && v !== '?' ? v : '';
const nameOf = c => known(S.game.headers[c === 'w' ? 'White' : 'Black']) || (c === 'w' ? 'Blancs' : 'Noirs');

function playerHtml(c) {
  const clock = clockText(S.game.moves.slice(0, S.ply).findLast(m => m.color === c)?.clock);
  const elo = known(S.game.headers[c === 'w' ? 'WhiteElo' : 'BlackElo']);
  return `<span class="chip ${c}"></span><b>${esc(nameOf(c))}</b>`
    + (elo ? `<span class="rating">${esc(elo)}</span>` : '') + (clock ? `<time>${clock}</time>` : '');
}

function renderCoach(m) {
  const buttons = [];
  let icon = '', title, text = '', line = '', choices = '', keys = '', tip = '';
  const ev = evalNow(), fen = fenNow();
  if (S.pv) {
    const { moves, k, n } = S.pv, first = sanFr(moves[0].san);
    icon = n === 0 ? badge('best', CLASSES.best.mark) : '';
    title = n === 0 ? `${first} était le meilleur coup` : `${first} était le choix n° ${n + 1}`;
    text = k === 1 ? `À la place de ${sanFr(m.san)}. Avancez avec ▶ pour voir la suite.`
      : `Suite possible : ${sanFr(moves[k - 1].san)}.${k === moves.length ? ' Fin de la variante.' : ''}`;
    choices = choicesHtml(m);
    if (k < moves.length) keys = keysHtml([['next', 'coup suivant']]);
    if (k < moves.length) buttons.push(['step', 'Coup suivant']);
    buttons.push(['back', 'Revenir à la partie']);
  } else if (S.thinking) {
    title = `${sanFr(m.san)}…`; text = 'Évaluation du coup.';
  } else if (S.retry !== null && !S.line.length) {
    const bad = S.report.moves[S.retry];
    title = 'À vous de jouer';
    text = `Trouvez mieux que ${sanFr(bad.san)}. Jouez votre coup sur l’échiquier.`;
    buttons.push(['solution', 'Voir la solution'], ['back', 'Revenir à la partie']);
  } else if (!m) {
    title = 'Position de départ';
    text = 'Avancez coup par coup, ou jouez vos propres coups sur l’échiquier pour les faire évaluer.';
    if (nextBad() > 0) buttons.push(['key', myColor() ? 'Voir ma première faute' : 'Aller à la première faute']);
  } else {
    const e = explain(m), c = tell(m);
    icon = badge(m.cls, CLASSES[m.cls].mark);
    title = e.title; text = m.cls === 'book' || e.text === 'Échec et mat.' ? e.text : c.text || e.text;
    if (S.retry === null) tip = c.tip;
    if (S.retry !== null) {
      const ok = !BAD.has(m.cls);
      title = ok ? `Bien joué : ${title}` : `Pas encore : ${title}`;
      if (!ok) text = 'Cherchez un autre coup.';
      else if (m.isBest) text = 'C’est le premier choix du moteur.';
      if (!ok) buttons.push(['again', 'Réessayer'], ['solution', 'Voir la solution']);
      buttons.push(['back', 'Revenir à la partie']);
    } else if (S.line.length) buttons.push(['undo', 'Annuler ce coup'], ['back', 'Revenir à la partie']);
    else if (BAD.has(m.cls)) {
      buttons.push(['best', 'Voir le meilleur coup'], ['retry', 'Réessayer']);
      if (nextBad() > 0) buttons.push(['key', 'Faute suivante']);
    }
    if (S.retry === null && BAD.has(m.cls)) keys = keysHtml([['best', 'meilleur coup'], ...(m.reply?.length ? [['reply', 'réponse adverse']] : [])]);
    if (S.retry === null && !m.isBest && !['book', 'forced'].includes(m.cls)) choices = choicesHtml(m);
    else if (S.retry === null && ev.lines[0].pv.length) line = `Suite : ${lineToText(fen, ev.lines[0].pv)}`;
  }
  const score = !S.thinking && S.retry === null && ev ? formatScore(S.pv?.score ?? m?.score ?? whiteScore(ev, fen)) : '';
  $('coach').innerHTML = `${icon || '<span></span>'}<strong>${esc(title)}</strong><span class="score">${score}</span>`
    + `<p>${esc(text)}</p>` + (tip ? `<p class="tip"><b>Le réflexe :</b> ${esc(tip)}</p>` : '') + keys + (line ? `<p class="line">${esc(line)}</p>` : '') + choices
    + (buttons.length ? `<div class="row">${buttons.map(([a, t]) => `<button data-act="${a}">${t}</button>`).join('')}</div>` : '');
}

const choicesHtml = m => `<ul class="choices" aria-label="Meilleurs coups">${m.choices.map((c, i) => {
  const [first, ...rest] = expandLine(m.before, c.pv);
  return `<li><button data-line="${i}"${S.pv?.n === i ? ' aria-current="true"' : ''}><b>${formatScore(c.score)}</b><span>${esc(sanFr(first.san))}</span><em>${esc(rest.length ? lineToText(first.after, c.pv.slice(1)) : '')}</em></button></li>`;
}).join('')}</ul>`;

function eloHtml(index, color) {
  const e = index === null ? null : estimateElo([index], ratingOf(S.game.headers, color));
  return e ? `<b class="box elo">${e.elo}</b><small>entre ${e.low} et ${e.high}</small>` : '<b class="box">–</b>';
}
// Icône d'une phase de jeu, d'après sa précision.
const phaseIcon = v => { const k = v >= 95 ? 'best' : v >= 87 ? 'excellent' : v >= 77 ? 'good' : v >= 65 ? 'inaccuracy' : v >= 50 ? 'mistake' : 'blunder'; return badge(k, CLASSES[k].mark); };

// Niveau du joueur lié, sur ses 50 dernières parties analysées.
function saveLevel() {
  const c = myColor(), index = c && S.report[c].index;
  // Une autre position de départ fausserait le niveau estimé.
  if (!c || index === null || S.game.headers.FEN || /^PabChess :/.test(S.game.headers.Event)) return;
  const key = gameKey(S.game), list = store.get('level', []).filter(g => g.key !== key);
  store.set('level', [...list, { key, index, rating: ratingOf(S.game.headers, c), user: store.get('user', '').toLowerCase() }].slice(-50));
}
const gameKey = g => g.headers.Link || (g.headers.Date || '') + g.moves.map(m => m.uci).join('');
// Niveau estimé sur l'ensemble de mes parties analysées, à partir de deux.
function myLevel() {
  const mine = store.get('level', []).filter(g => g.user === store.get('user', '').toLowerCase());
  if (mine.length < 2) return null;
  const known = mine.filter(g => g.rating?.site === 'chess.com').map(g => g.rating.value);
  const avg = known.length ? { value: known.reduce((x, y) => x + y, 0) / known.length, site: 'chess.com' } : null;
  return { ...estimateElo(mine.map(g => g.index), avg), mine, avg };
}
function renderLevel() {
  const e = myLevel(), { mine, avg } = e ?? {};
  $('level').hidden = !myColor() || !e;
  if ($('level').hidden) return;
  const diff = avg && e.elo - avg.value;
  const verdict = !avg ? '' : Math.abs(diff) < 75 ? ' Vous jouez à peu près à votre classement.'
    : diff > 0 ? ' Vos coups valent un peu mieux que votre classement.' : ' Vos coups sont un peu en dessous de votre classement.';
  $('level').innerHTML = `Votre niveau sur ${mine.length} parties : <strong>≈ ${e.elo}</strong><br><span class="hint">Entre ${e.low} et ${e.high}, échelle ${e.scale}.`
    + (avg ? ` Classement moyen sur ces parties : ${Math.round(avg.value)}.${verdict}` : '') + '</span>';
}

// Couleur du joueur lié, ou null si ce n'est pas sa partie.
function myColor(h = S.game.headers) {
  const name = h.Site === 'PabChess' ? store.get('name', '') || store.get('user', '') || 'Moi' : store.get('user', ''), me = name.toLowerCase();
  return !me ? null : (h.White || '').toLowerCase() === me ? 'w' : (h.Black || '').toLowerCase() === me ? 'b' : null;
}
// Prochaine faute après la position courante (les siennes seulement, si on le connaît). 0 : aucune.
function nextBad() {
  const c = myColor();
  return S.report.moves.findIndex((m, i) => i >= S.ply && BAD.has(m.cls) && (!c || m.color === c)) + 1;
}

// Sur téléphone, les boutons sont sous l'échiquier : on le ramène à l'écran.
function revealBoard() {
  if ($('board').getBoundingClientRect().top < 0) $('stage').scrollIntoView({ block: 'start' });
}

function showLine(n) {
  const m = last(), c = m.choices[n];
  S.pv = { moves: expandLine(m.before, c.pv), k: 1, n, score: c.score };
  render(); revealBoard();
}

function renderReport() {
  const { moves, w, b } = S.report, n = moves.length;
  const wins = [moves[0].winWhiteBefore, ...moves.map(m => m.winWhiteAfter)];
  const pts = wins.map((v, i) => `${i / n * 100},${100 - v * 100}`);
  $('graph').innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path fill="#fff" d="M0,100L${pts.join('L')}L100,100Z"/><path stroke="#8478b5" stroke-width="1" vector-effect="non-scaling-stroke" d="M0,50H100"/></svg><i class="cur"></i>`
    + moves.map((m, i) => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.cls)
      ? `<i class="dot" style="--c:var(--${m.cls});left:${(i + 1) / n * 100}%;top:${Math.min(94, Math.max(6, 100 - m.winWhiteAfter * 100))}%"></i>` : '').join('');
  const pct = v => v === null ? '–' : v.toFixed(1).replace('.', ',') + ' %';
  const head = `<thead><tr><th></th><th>${esc(nameOf('w'))}</th><th>${esc(nameOf('b'))}</th></tr></thead>`;
  const line = (name, f) => `<tr><th>${name}</th><td>${f(w, 'w')}</td><td>${f(b, 'b')}</td></tr>`;
  $('accuracy').innerHTML = `<table>${head}<tbody>`
    + line('Précision', (x, c) => `<b class="box ${c}">${pct(x.accuracy)}</b>`) + line('Niveau Elo joué', (x, c) => eloHtml(x.index, c))
    + [['open', 'Ouverture'], ['mid', 'Milieu de partie'], ['end', 'Finale']].map(([k, t]) => line(t, x => x.phases[k] === null ? '–' : `<span class="phase">${phaseIcon(x.phases[k])}${pct(x.phases[k])}</span>`)).join('')
    + '</tbody></table>';
  $('elonote').textContent = w.index === null && b.index === null ? 'Partie trop courte pour estimer un niveau Elo.'
    : ratingOf(S.game.headers, 'w') || ratingOf(S.game.headers, 'b') ? 'Niveau estimé d’après les coups, en partant du classement de chaque joueur. Sur une seule partie, c’est un ordre de grandeur.'
    : 'Niveau estimé sur l’échelle Lichess, d’après les coups seuls. Sur une seule partie, c’est un ordre de grandeur.';
  renderLevel();
  const me = myColor(), todo = (me ? [me] : ['w', 'b']).map(c => [c, lessons(moves, c)]).filter(([, l]) => l.length);
  $('lessons').hidden = !todo.length;
  $('lessons').innerHTML = '<h2>À travailler</h2>' + todo.map(([c, list]) => (me ? '' : `<h3>${esc(nameOf(c))}</h3>`) + `<ul>${list.map(x => `<li><b>${cap(x.work)}</b><small>${[x.missed && `manqué ${x.missed} fois`, x.allowed && `laissé à l’adversaire ${x.allowed} fois`].filter(Boolean).join(', ')}</small><p>${esc(x.tip)}</p><span><button data-ply="${x.ply}">Revoir le coup</button><button data-theme="${x.theme}">S’entraîner</button></span></li>`).join('')}</ul>`).join('');

  const rows = [];
  moves.forEach((m, i) => {
    const no = m.before.split(' ')[5];
    if (m.color === 'w' || !i) rows.push(`<li><span>${no}.</span>${m.color === 'b' ? '<span>…</span>' : ''}`);
    rows[rows.length - 1] += `<button data-ply="${i + 1}" aria-label="${no}. ${esc(sanFr(m.san))}, ${CLASSES[m.cls].label}">${badge(m.cls, CLASSES[m.cls].mark)}${esc(sanFr(m.san))}</button>`;
  });
  $('moves').innerHTML = rows.map(r => r + '</li>').join('');

  const cell = (c, k, v) => v ? `<td><button data-c="${c}" data-k="${k}" aria-label="${v} : ${CLASSES[k].label}, ${esc(nameOf(c))}">${v}</button></td>` : '<td class="zero">0</td>';
  $('classes').innerHTML = head + '<tbody>' + Object.entries(CLASSES).map(([k, c]) =>
    `<tr style="--c:var(--${k})"><th>${badge(k, c.mark)}${c.label}</th>${cell('w', k, w.counts[k])}${cell('b', k, b.counts[k])}</tr>`).join('') + '</tbody>';
  $('graph').classList.add('fresh');
  $('report').hidden = false;
  $('keep').hidden = false; renderKeep();
}

function renderHeader() {
  const h = S.game.headers;
  $('title').textContent = `${nameOf('w')} – ${nameOf('b')}`;
  const date = /^\d{4}\.\d\d\.\d\d$/.test(h.Date || '') ? h.Date.split('.').reverse().join('/') : '';
  const result = h.Result && h.Result !== '*' ? h.Result.replaceAll('1/2', '½') : '';
  $('subtitle').textContent = [result, date, S.report?.opening?.slice(4)].filter(Boolean).join(', ');
}

/* ---------- Voix ---------- */

const V = { on: canSpeak && store.get('voice', false), auto: false, said: '', told: new Map(), game: null, wait: 0 };
const cap = s => s[0].toUpperCase() + s.slice(1);
// Commentaire du coach, avec le coup précédent pour reconnaître les reprises.
function tell(m, say) {
  const list = S.line.length ? S.line : S.game.moves, i = S.line.length ? S.line.length - 2 : S.ply - 2;
  return coach(m, { me: myColor(), say, prev: list[i] ?? (S.line.length && S.ply ? S.game.moves[S.ply - 1] : null) });
}
// Vrai la première fois qu'une idée est dite dans la partie (ou si la même position est réaffichée).
function fresh(key) {
  if (V.game !== S.game) { V.game = S.game; V.told.clear(); }
  if (!V.told.has(key)) V.told.set(key, fenNow());
  return V.told.get(key) === fenNow();
}

function spokenText(m) {
  if (S.pv) {
    const { moves, k, n } = S.pv, name = sanSpoken(moves[k - 1].san);
    return k > 1 ? name : n === 0 ? `${name} était le meilleur coup.` : `${name} était aussi possible.`;
  }
  if (S.retry !== null && !S.line.length) return 'À vous de jouer. Trouvez un meilleur coup.';
  const all = store.get('talk', 'key') === 'all';
  if (!m) return all ? 'Début de la partie.' : 'C’est parti. Je vous parle seulement aux moments importants.';
  const { title, text } = explain(m, sanSpoken), c = tell(m, sanSpoken);
  if (S.retry !== null) return `${BAD.has(m.cls) ? 'Pas encore' : 'Bien joué'}. ${title}.`;
  const label = CLASSES[m.cls].label, tip = c.tip && fresh('tip-' + c.key) ? ' ' + c.tip : '';
  if (/^Échec et mat/.test(text)) return 'Échec et mat !';
  if (BAD.has(m.cls)) return `${all ? sanSpoken(m.san) + '. ' : ''}${label}. ${c.text || text}${tip}`;
  if (c.loud) return `${all ? sanSpoken(m.san) + '. ' : ''}${c.text}`;
  const mine = !myColor() || m.color === myColor();
  if (!all) return c.text && mine && !S.line.length && fresh(c.key) ? c.text : ''; // un coup calme : on se tait
  if (c.text && mine && fresh(c.key)) return `${sanSpoken(m.san)}. ${c.text}`;
  if (m.cls === 'book') {
    // Les noms d'ouverture sont en anglais : on les laisse à l'écran.
    return sanSpoken(m.san) + (S.ply === 1 ? '. Coup théorique.' : '.');
  }
  // Les bons coups sont seulement nommés, pour garder du rythme.
  const short = { forced: 'Coup forcé', good: 'Bon coup', excellent: 'Excellent coup', best: 'Meilleur coup' }[m.cls];
  if (short) return /mat$/.test(sanSpoken(m.san)) ? `${sanSpoken(m.san)} !` : `${sanSpoken(m.san)}. ${short}.`;
  return `${title.replace(/ !$/, '')}. ${text}`;
}

function narrate(m) {
  if (page !== 'review' || S.thinking || S.busy || !(V.on || V.auto)) return;
  const text = spokenText(m), key = fenNow() + text;
  if (key === V.said) return; // même position réaffichée (échiquier retourné, par exemple)
  V.said = key;
  clearTimeout(V.wait);
  const next = () => {
    if (!V.auto) return;
    if (S.pv || S.line.length || S.retry !== null) return setAuto(false);
    if (S.ply < S.game.moves.length) return goto(S.ply + 1);
    const pc = s => s.accuracy === null ? '' : Math.round(s.accuracy) + ' pour cent';
    setAuto(false, true);
    const me = myColor(), [work] = me ? lessons(S.report.moves, me) : [];
    say((me ? `Fin de la partie. Votre précision : ${pc(S.report[me])}.` : `Fin de la partie. Précision : ${nameOf('w')}, ${pc(S.report.w)}. ${nameOf('b')}, ${pc(S.report.b)}.`)
      + (work ? ` Pour progresser, travaillez ${work.work}. ${work.tip}` : ''));
  };
  // Rien à dire : en lecture, on laisse voir le coup puis on avance.
  if (!text) { hush(); if (V.auto) V.wait = setTimeout(() => { if (V.said === key) next(); }, 1100); return; }
  say(text, next, err => {
    if (err === 'not-allowed') return; // le navigateur attend un premier clic
    setAuto(false);
    $('voicemsg').textContent = 'La voix n’est pas disponible sur ce navigateur. Essayez avec Chrome ou Edge, et vérifiez qu’une voix française est installée.';
    $('voicemsg').hidden = false;
  });
}
function setAuto(on, quiet) {
  V.auto = on; clearTimeout(V.wait);
  $('play').textContent = on ? 'Arrêter la lecture' : 'Lecture commentée';
  $('play').classList.toggle('on', on);
  if (!on && !quiet) hush();
}
function setVoice(on) {
  V.on = on; store.set('voice', on);
  $('voice').setAttribute('aria-pressed', on);
}
$('voicebox').hidden = !canSpeak;
$('voice').setAttribute('aria-pressed', V.on);
$('voice').onclick = () => {
  setVoice(!V.on); V.said = ''; $('voicemsg').hidden = true;
  if (V.on) { if (S.report) narrate(last()); } else { setAuto(false); }
};
$('play').onclick = () => {
  if (V.auto) return setAuto(false);
  if (!S.report) return;
  $('voicemsg').hidden = true; V.said = '';
  setAuto(true);
  goto(S.ply === S.game.moves.length ? 0 : S.ply);
};
addEventListener('pagehide', hush);
if (canSpeak) onVoices(list => {
  const saved = store.get('voicename', '');
  $('voicepick').innerHTML = list.map(v => `<option value="${esc(v.voiceURI)}">${esc(v.name.replace(/^Microsoft /, ''))}</option>`).join('');
  $('voiceset').hidden = !list.length;
  if (list.some(v => v.voiceURI === saved)) $('voicepick').value = saved;
  useVoice($('voicepick').value);
});
$('voicepick').onchange = e => {
  store.set('voicename', e.target.value); useVoice(e.target.value);
  setAuto(false); say('Bonjour ! Cavalier f3 est un très bon coup.');
};
$('talk').value = store.get('talk', 'key');
$('talk').onchange = e => { store.set('talk', e.target.value); V.said = ''; };
$('talkset').hidden = !canSpeak;
$('lessons').onclick = e => {
  const d = e.target.closest('button')?.dataset;
  if (d?.theme) { showTrain(); train.theme(d.theme); } else if (d?.ply) { goto(+d.ply); scrollTo({ top: 0, behavior: 'smooth' }); }
};

/* ---------- Analyse ---------- */

function showError(msg) { $('error').textContent = msg; $('error').hidden = !msg; }

// record : { pgn, evals? } ; lève une erreur si le PGN est illisible.
async function open(record, { ply = 0, save = true, level = $('depth').value, prefix = '' } = {}) {
  const game = parseGame(record.pgn);
  stopAll(); setAuto(false); V.said = '';
  const run = S.openRun = ++S.run;
  Object.assign(S, { game, pgn: record.pgn, evals: record.evals || [], report: null, ply: 0, line: [], pv: null, retry: null, thinking: false, busy: !record.evals });
  board.flipped = myColor() === 'b';
  showError('');
  $('report').hidden = $('keep').hidden = true;
  $('progress').hidden = Boolean(record.evals);
  renderHeader(); render();

  if (!record.evals) {
    const total = game.fens.length, evals = S.evals = new Array(total);
    const todo = [];
    game.fens.forEach((fen, i) => {
      const t = terminalScore(fen);
      if (t) evals[i] = { depth: 0, lines: [{ score: t, pv: [] }] }; else todo.push(i);
    });
    let done = total - todo.length;
    const tick = () => {
      $('bar').value = done / total;
      $('progresstext').textContent = prefix + (done ? `Analyse en cours : ${done} positions sur ${total}` : 'Chargement du moteur…');
    };
    tick();
    try {
      await analyseAll(todo.map(i => game.fens[i]), LEVELS[level], (k, ev) => {
        if (run !== S.openRun) return;
        evals[todo[k]] = ev; done++; tick();
      });
    } catch (err) {
      if (err.name !== 'AbortError') {
        S.busy = false; $('progress').hidden = true;
        showError(`L’analyse a échoué. ${err.message}`);
      }
      return;
    }
    record = { pgn: record.pgn, evals };
  }
  S.busy = false;
  $('progress').hidden = true;
  S.report = buildReport(game, S.evals, book);
  if (save) {
    const label = `${nameOf('w')} – ${nameOf('b')}`;
    const list = store.get('games', []).filter(g => g.pgn !== record.pgn);
    store.set('games', [{ ...record, label, at: Date.now() }, ...list].slice(0, 15));
  }
  if (save) saveLevel();
  renderHeader(); renderReport(); goto(ply);
  if (!prefix) maybeTour();
}

// Coup joué librement sur l'échiquier : on l'évalue comme un coup de la partie.
async function playFree(uci) {
  const before = fenNow(), evalBefore = evalNow(), prev = last();
  const g = new Chess(before);
  const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const move = { san: m.san, uci: m.lan, from: m.from, to: m.to, color: m.color, piece: m.piece, captured: m.captured, before: m.before, after: m.after };
  if (!S.line.length && S.retry === null && S.game.moves[S.ply]?.uci === move.uci) return goto(S.ply + 1);
  const run = ++S.run;
  S.line.push(move);
  S.thinking = true;
  render();
  try {
    const t = terminalScore(move.after);
    let ev = t && { depth: 0, lines: [{ score: t, pv: [] }] };
    if (!ev) await analyseAll([move.after], LEVELS.standard, (_, r) => { ev = r; });
    if (run !== S.run) return;
    S.line[S.line.length - 1] = { ...judgeMove({ move, evalBefore, evalAfter: ev, prev }), evalAfter: ev };
  } catch (err) {
    if (run !== S.run) return;
    S.line.pop();
    if (err.name !== 'AbortError') showError(err.message);
  }
  S.thinking = false;
  render();
}

/* ---------- Commandes ---------- */

const undo = () => { S.run++; S.thinking = false; S.line.pop(); render(); };
const actions = {
  retry() { const i = S.ply - 1; goto(i); S.retry = i; render(); revealBoard(); },
  again: undo, undo,
  solution() { goto(S.retry + 1); showLine(0); },
  best() { showLine(0); },
  step: () => forward(),
  back() { if (S.pv) { S.pv = null; render(); } else goto(S.retry !== null ? S.retry + 1 : S.ply); },
  key() { goto(nextBad()); revealBoard(); },
};
$('coach').onclick = e => {
  const d = e.target.closest('button')?.dataset;
  if (d?.line) showLine(+d.line); else actions[d?.act]?.();
};
function forward() {
  if (!S.pv) return goto(S.ply + 1);
  if (S.pv.k < S.pv.moves.length) { S.pv.k++; render(); }
}
function back() {
  if (!S.pv) return stepBack();
  if (S.pv.k > 1) S.pv.k--; else S.pv = null;
  render();
}
const stepBack = () => S.line.length ? undo() : goto(S.ply - 1);
$('first').onclick = () => goto(0);
$('prev').onclick = back;
$('next').onclick = forward;
$('last').onclick = () => goto(Infinity);
$('flip').onclick = () => { board.flipped = !board.flipped; render(); };
addEventListener('keydown', e => {
  if (e.key === 'Escape' && step >= 0) { endTour(); return; }
  if (!S.game || step >= 0 || page !== 'review' || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea')) return;
  const k = { ArrowLeft: back, ArrowRight: forward, Home: () => goto(0), End: () => goto(Infinity), f: $('flip').onclick }[e.key];
  if (k) { e.preventDefault(); k(); }
});
$('graph').onclick = e => {
  const r = $('graph').getBoundingClientRect();
  goto(Math.round((e.clientX - r.left) / r.width * S.game.moves.length));
};
$('moves').onclick = e => { const b = e.target.closest('button'); if (b) goto(+b.dataset.ply); };
$('classes').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const hits = S.report.moves.flatMap((m, i) => m.color === b.dataset.c && m.cls === b.dataset.k ? [i + 1] : []);
  goto(hits.find(p => p > S.ply) ?? hits[0]);
};
$('cancel').onclick = () => { stopAll(); S.busy = false; $('progress').hidden = true; showError('Analyse annulée. Choisissez une partie pour recommencer.'); };

/* ---------- Choix de la partie ---------- */

const TABS = ['site', 'pgn', 'lib', 'saved'];
function tab(name) {
  for (const t of TABS) {
    $('tab-' + t).setAttribute('aria-selected', t === name);
    $('pane-' + t).hidden = t !== name;
  }
  if (name === 'lib') renderLib();
  if (name === 'saved') {
    const list = store.get('games', []);
    $('saved').innerHTML = list.map((g, i) => `<li><button data-i="${i}"><span></span><span>${esc(g.label)}</span><span></span><em>Analysée le ${new Date(g.at).toLocaleDateString('fr-FR')}</em></button></li>`).join('')
      || '<li class="hint">Les 15 dernières parties analysées dans ce navigateur apparaîtront ici.</li>';
  }
}
TABS.forEach(t => { $('tab-' + t).onclick = () => tab(t); });
$('new').onclick = () => { $('dialog').showModal(); if (store.get('user', '')) link(store.get('user', '')); };
$('close').onclick = () => $('dialog').close();
$('dialog').onclick = e => { if (e.target === $('dialog')) $('dialog').close(); };
$('depth').value = store.get('depth', 'standard');
$('depth').onchange = () => store.set('depth', $('depth').value);

function pgnError(err) {
  const at = err.location?.start;
  const why = at ? `Vérifiez la ligne ${at.line}, colonne ${at.column}.`
    : /^Invalid move/.test(err.message) ? `Coup impossible : ${err.message.split(': ').pop()}.`
    : /^Aucun coup/.test(err.message) ? err.message : 'Seules les parties d’échecs classiques sont prises en charge.';
  return `Ce PGN n’est pas lisible. ${why}`;
}
// Pas d'analyse pendant une partie contre une autre personne.
function fairPlay() {
  if (!play?.versusFriend()) return false;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  showPlay(); $('mnote').textContent = 'L’analyse sera disponible à la fin de votre partie.';
  return true;
}
function launch(record, onError) {
  if (fairPlay()) return;
  try { parseGame(record.pgn); } catch (err) { onError(err); return; }
  $('dialog').close(); hideHome();
  open(record).catch(err => showError(err.message));
}

$('pgn').value = store.get('draft', '');
$('pgn').oninput = () => store.set('draft', $('pgn').value);
$('pgnform').onsubmit = e => {
  e.preventDefault();
  $('pgnmsg').textContent = '';
  if (!$('pgn').value.trim()) { $('pgnmsg').textContent = 'Collez d’abord le PGN de la partie.'; return; }
  launch({ pgn: $('pgn').value.trim() }, err => { $('pgnmsg').textContent = pgnError(err); });
};
$('file').onchange = async e => {
  const f = e.target.files[0];
  if (f) { $('pgn').value = await f.text(); $('pgn').oninput(); }
  e.target.value = '';
};

let loadedAt = 0, blocked = false, found = [], older = null, currentUser = '';
addEventListener('securitypolicyviolation', e => { if (e.blockedURI.includes('chess.com')) blocked = true; });
// Ouvre une partie de la liste ; si elle est déjà analysée, le résultat est immédiat.
function openFound(i, onError) {
  const { pgn } = found[i], known = store.get('games', []).find(g => g.pgn === pgn);
  launch(known ? { pgn, evals: known.evals } : { pgn }, onError);
}
const OUTCOME = { win: 'Gagnée', loss: 'Perdue', draw: 'Nulle' };
const PACE = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Différé' };
let loading = false;
async function loadGames(first) {
  loading = true;
  const mine = ++loadRun;
  try { await fetchGames(first); } finally { if (mine === loadRun) loading = false; }
}
let loadRun = 0;
async function fetchGames(first) {
  $('more').hidden = true;
  $('sitemsg').textContent = $('homemsg').textContent = 'Recherche des parties…';
  if (first) { found = []; older = null; $('games').innerHTML = ''; }
  const user = currentUser;
  try {
    if (first) {
      const p = await profile(user);
      if (user !== currentUser) return;
      store.set('user', p.name); store.set('profile', p); showAccount(p); renderChip();
      if (wanted) { openWanted(); }
    }
    const r = await recentGames(user, older);
    if (user !== currentUser) return;
    found.push(...r.games); older = r.older;
    $('sitemsg').textContent = found.length ? '' : 'Aucune partie classique trouvée pour ce pseudo.';
    $('games').innerHTML = found.map((g, i) => `<li><button data-i="${i}"><span class="chip ${g.white ? 'w' : 'b'}" title="${g.white ? 'Blancs' : 'Noirs'}"></span><span>${esc(g.opponent)} (${esc(g.opponentRating)})</span><span>${OUTCOME[g.outcome]}</span><em>${esc(PACE[g.timeClass] || g.timeClass)}, ${g.date.toLocaleDateString('fr-FR')}</em></button></li>`).join('');
    $('more').hidden = !older.length;
    $('batch').hidden = found.length < 2;
    loadedAt = Date.now();
    if (!$('home').hidden) showHome();
    $('homemsg').textContent = $('sitemsg').textContent;
  } catch (err) {
    if (user !== currentUser) return;
    await new Promise(r => setTimeout(r, 50));
    $('sitemsg').textContent = blocked
      ? 'Cette version en ligne ne peut pas contacter chess.com. Collez le PGN de la partie dans l’onglet PGN, ou lancez l’application sur votre ordinateur.'
      : err instanceof TypeError ? 'Impossible de joindre chess.com. Vérifiez votre connexion, ou collez le PGN.' : err.message;
    loadedAt = Date.now(); // ne pas réessayer en boucle
    $('homemsg').textContent = $('sitemsg').textContent;
  }
}
$('user').value = store.get('user', '');
$('userform').onsubmit = e => {
  e.preventDefault();
  currentUser = $('user').value.trim();
  if (!currentUser) return;
  loadGames(true);
};
function showAccount(p) {
  $('userform').hidden = Boolean(p); $('account').hidden = !p;
  if (p) $('account').innerHTML = (p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : '')
    + `<div><b>${esc(p.name)}</b><p>${p.ratings.map(([k, r]) => `${PACE[k]} ${esc(r)}`).join(', ')}</p></div><button id="unlink">Délier</button>`;
}
// Compte déjà lié : recharge le profil et les dernières parties.
function link(user) { currentUser = user; $('user').value = user; loadGames(true); }
$('account').onclick = e => { if (e.target.id === 'unlink') unlink(); };
function unlink() {
  store.set('user', ''); store.set('profile', null); loadedAt = 0; currentUser = ''; found = [];
  $('user').value = $('games').innerHTML = $('sitemsg').textContent = ''; $('more').hidden = $('batch').hidden = true;
  showAccount(null); renderChip();
}
// Analyse rapide des dernières parties, l'une après l'autre. S'arrête si on annule ou change de partie.
$('batch').onclick = async () => {
  if (fairPlay()) return;
  hideHome();
  const games = found.slice(0, 10).filter(g => { try { return parseGame(g.pgn); } catch { return false; } });
  const done = new Set(store.get('level', []).map(g => g.key));
  const todo = games.filter(g => !done.has(gameKey(parseGame(g.pgn))));
  $('dialog').close();
  for (const [i, g] of (todo.length ? todo : games.slice(0, 1)).entries()) {
    const p = open({ pgn: g.pgn }, { level: 'fast', prefix: todo.length > 1 ? `Partie ${i + 1} sur ${todo.length}. ` : '' });
    const mine = S.openRun;
    await p;
    if (S.openRun !== mine || !S.report) return;
  }
  $('level').scrollIntoView({ block: 'center' });
};
$('more').onclick = () => loadGames(false);
$('games').onclick = e => {
  const b = e.target.closest('button');
  if (b) openFound(+b.dataset.i, err => { $('sitemsg').textContent = pgnError(err); });
};
$('saved').onclick = e => {
  const b = e.target.closest('button');
  if (b) { const { pgn, evals } = store.get('games', [])[b.dataset.i]; launch({ pgn, evals }, err => showError(err.message)); }
};

// Partie demandée par l'extension ou par un lien : ?game=live/123
let wanted = /^(live|daily)\/\d+$/.exec(new URLSearchParams(location.search).get('game') || '')?.[0];
async function openWanted() {
  const id = wanted, user = store.get('user', '');
  if (!id) return;
  const ask = msg => { tab('site'); if (!$('dialog').open) $('dialog').showModal(); $('sitemsg').textContent = msg; };
  if (!user) return ask('Liez votre compte : la partie ouverte sera ensuite analysée.');
  wanted = null; hideHome();
  history.replaceState(null, '', location.pathname);
  try {
    const g = await findGame(user, id);
    if (!g) { showError(`Cette partie n’est pas dans vos parties récentes. Si vous venez de la finir, chess.com peut mettre un moment à la rendre disponible. Sinon, collez son PGN.`); return; }
    if (g.rules !== 'chess') { showError('Cette variante n’est pas prise en charge.'); return; }
    const known = store.get('games', []).find(r => r.pgn === g.pgn);
    launch(known ? { pgn: known.pgn, evals: known.evals } : { pgn: g.pgn }, err => showError(pgnError(err)));
  } catch (err) {
    showError(err instanceof TypeError ? 'Impossible de joindre chess.com. Vérifiez votre connexion, ou collez le PGN.' : err.message);
  }
}

/* ---------- Parties enregistrées ---------- */

const CATS = ['Mes meilleures parties', 'À revoir', 'Ouvertures', 'Finales'];
let libCat = '';
const library = () => store.get('library', []);
const allCats = () => [...new Set([...CATS, ...library().map(g => g.cat)])];
const kept = () => S.game && library().find(g => g.key === gameKey(S.game));
function renderKeep() {
  const on = Boolean(kept());
  $('keep').textContent = on ? '★ Enregistrée' : '☆ Enregistrer';
  $('keep').classList.toggle('on', on);
}
$('keep').onclick = () => {
  const g = kept(), all = allCats(), sel = g?.cat ?? CATS[0];
  $('cats').innerHTML = '<legend>Catégorie</legend>' + all.map(c => `<label><input type="radio" name="cat" value="${esc(c)}"${c === sel ? ' checked' : ''}>${esc(c)}</label>`).join('');
  $('newcat').value = ''; $('note').value = g?.note ?? ''; $('keepmsg').textContent = '';
  $('unkeep').hidden = !g;
  $('keepdlg').showModal();
};
$('keepform').onsubmit = e => {
  e.preventDefault();
  const c = myColor(), key = gameKey(S.game), old = kept();
  const game = {
    key, pgn: S.pgn, evals: S.evals, label: `${nameOf('w')} – ${nameOf('b')}`, note: $('note').value.trim(),
    cat: $('newcat').value.trim() || $('cats').querySelector(':checked').value,
    acc: c ? S.report[c].accuracy : null, at: old?.at ?? Date.now(),
  };
  if (!store.set('library', [game, ...library().filter(g => g.key !== key)])) {
    $('keepmsg').textContent = 'Il n’y a plus de place dans le navigateur. Téléchargez vos parties, puis retirez-en quelques-unes.';
    return;
  }
  $('keepdlg').close(); renderKeep(); renderSide();
};
$('unkeep').onclick = () => {
  store.set('library', library().filter(g => g.key !== gameKey(S.game)));
  $('keepdlg').close(); renderKeep(); renderSide();
};
function shownLib() {
  const list = library().filter(g => !libCat || g.cat === libCat);
  return $('libsort').value === 'acc' ? list.sort((x, y) => (y.acc ?? -1) - (x.acc ?? -1)) : list.sort((x, y) => y.at - x.at);
}
function renderLib() {
  const cats = allCats();
  if (!cats.includes(libCat)) libCat = '';
  $('libcat').innerHTML = `<option value="">Toutes les catégories</option>` + cats.map(c => `<option${c === libCat ? ' selected' : ''}>${esc(c)}</option>`).join('');
  $('lib').innerHTML = shownLib().map(g => `<li><button data-key="${esc(g.key)}"><span></span><span>${esc(g.label)}</span><span>${g.acc == null ? '' : g.acc.toFixed(1).replace('.', ',') + ' %'}</span><em>${esc(g.cat)}, ${new Date(g.at).toLocaleDateString('fr-FR')}</em>${g.note ? `<em class="note">${esc(g.note)}</em>` : ''}</button></li>`).join('')
    || `<li class="hint">${libCat ? `Rien dans « ${esc(libCat)} » pour l’instant. ` : ''}Ouvrez une partie, puis cliquez sur « Enregistrer » pour la garder ici.</li>`;
  $('export').hidden = online || !library().length;
}
$('libcat').onchange = e => { libCat = e.target.value; renderLib(); };
$('libsort').onchange = renderLib;
$('lib').onclick = e => {
  const g = library().find(x => x.key === e.target.closest('button')?.dataset.key);
  if (g) launch({ pgn: g.pgn, evals: g.evals }, err => showError(pgnError(err)));
};
$('export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([shownLib().map(g => g.pgn.trim()).join('\n\n\n') + '\n'], { type: 'application/x-chess-pgn' }));
  a.download = 'pabchess.pgn'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/* ---------- Menu latéral ---------- */

const ICONS = {
  home: '<path d="M3 11 12 4l9 7M5.5 9.500V20h13V9.500M10 20v-6h4v6"/>',
  games: '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/><path d="M4 4h8v8H4zM12 12h8v8h-8z" fill="currentColor" stroke="none"/>',
  paste: '<path d="M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6M9 16h4"/>',
  best: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5H3.500c0 3.5 1.5 5 4 5M17 5h3.500c0 3.5-1.5 5-4 5M12 14v4M8 21h8M9.5 18h5"/>',
  review: '<path d="M2 12s3.5-6.5 10-6.500S22 12 22 12s-3.5 6.5-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  opening: '<path d="M12 6.500C10 5 6.5 4.5 3 5v13.500c3.5-.5 7 0 9 1.5 2-1.5 5.5-2 9-1.500V5c-3.5-.5-7 0-9 1.500zM12 6.500V20"/>',
  ending: '<path d="M5 21V4M5 4h14l-3.5 4.500L19 13H5"/>',
  folder: '<path d="M3 6h6l2 2.500h10V19H3z"/>',
  play: '<circle cx="12" cy="6.5" r="3.5"/><path d="M9 10h6M10.5 10c0 4-1.5 6-3.500 8h10c-2-2-3.500-4-3.500-8M5.500 21h13"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  chart: '<path d="M3 20h18M4 15l5-6 4 4 7-9"/><circle cx="20" cy="4" r="1.5" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.500v3M12 18.500v3M2.5 12h3M18.5 12h3M5.3 5.300l2.1 2.100M16.6 16.600l2.1 2.100M5.3 18.700l2.1-2.100M16.6 7.400l2.1-2.1"/>',
};
const CAT_ICON = { [CATS[0]]: 'best', [CATS[1]]: 'review', [CATS[2]]: 'opening', [CATS[3]]: 'ending' };
function renderSide() {
  const count = {};
  for (const g of library()) count[g.cat] = (count[g.cat] || 0) + 1;
  let i = 0;
  const item = (act, icon, name, { n = 0, on = false, end = false } = {}) =>
    `<button data-act="${act}" data-name="${esc(name)}" style="--i:${i++}" class="${icon}${end ? ' end' : ''}" aria-label="${esc(name)}${n ? `, ${n}` : ''}"${on ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><span>${esc(name)}</span>${n ? `<em>${n}</em>` : ''}</button>`;
  $('items').innerHTML = allCats().map(c => item('cat', CAT_ICON[c] || 'folder', c, { n: count[c] })).join('');
  renderTabs();
}
$('side').onclick = e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (step >= 0) endTour();
  setAuto(false);
  libCat = d.name; pick('lib');
};

/* ---------- Barre du bas ---------- */

// « Jouer » est au centre de la barre, loupe comprise.
const TABBAR = [['home', 'home', 'Accueil'], ['train', 'target', 'Exercices'], ['review', 'chart', 'Analyse'], ['play', 'play', 'Jouer'], ['lib', 'folder', 'Parties'], ['settings', 'gear', 'Réglages']];
$('tabs').insertAdjacentHTML('beforeend', TABBAR.map(([act, icon, name]) => `<button data-act="${act}" class="${icon}" aria-label="${name}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><span>${name}</span></button>`).join(''));
function lensTo(b) {
  const l = $('lens'), from = parseFloat(l.dataset.x ?? b.offsetLeft), far = Math.abs(b.offsetLeft - from);
  l.dataset.x = b.offsetLeft;
  l.style.width = b.offsetWidth + 'px'; l.style.translate = `${b.offsetLeft}px 0`;
  if (far > 2 && !still()) l.animate([{ transform: 'none' }, { transform: `scale(${1 + Math.min(0.4, far / 300)},.86)`, offset: 0.25 }, { transform: 'scale(.95,1.04)', offset: 0.6 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
}
const activeTab = () => $('tabs').querySelector(`[data-act=${page}]`);
function renderTabs() {
  play?.active() && $('tabs').querySelector('[data-act=play]').classList.toggle('dot', play.myTurn() && page !== 'play');
  for (const b of $('tabs').querySelectorAll('button')) b === activeTab() ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  lensTo(activeTab());
}
$('tabs').addEventListener('pointerover', e => { const b = e.target.closest('button'); if (b && e.pointerType === 'mouse' && !$('dock').classList.contains('search')) lensTo(b); });
$('tabs').addEventListener('pointerleave', () => lensTo(activeTab()));
new ResizeObserver(() => { if (!$('dock').classList.contains('search') && !$('tabs').matches(':hover')) lensTo(activeTab()); }).observe($('tabs'));
$('tabs').onclick = e => {
  const act = e.target.closest('button')?.dataset.act;
  if (!act) return;
  if (step >= 0) endTour();
  const searching = $('dock').classList.contains('search');
  closeFind(); setAuto(false);
  if (act === 'home') { if (!searching || $('home').hidden) $('brand').onclick(); }
  else if (act === 'play') showPlay();
  else if (act === 'train') showTrain();
  else if (act === 'review') { if (!fairPlay()) hideHome(); }
  else if (act === 'lib') { libCat = ''; pick('lib'); }
  else $('settings').onclick();
};

// Recherche dans les parties enregistrées, récentes et chargées depuis chess.com
const plain = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let hits = [];
function search() {
  const words = plain($('findbox').value).split(/\s+/).filter(Boolean), seen = new Set();
  const all = [
    ...library().map(g => ({ pgn: g.pgn, evals: g.evals, title: g.label, sub: g.note ? `${g.cat} : ${g.note}` : g.cat, at: g.at })),
    ...store.get('games', []).map(g => ({ pgn: g.pgn, evals: g.evals, title: g.label, sub: 'Analysée', at: g.at })),
    ...found.map(g => ({ pgn: g.pgn, title: `${g.opponent} (${g.opponentRating})`, sub: `${OUTCOME[g.outcome]}, ${PACE[g.timeClass] || g.timeClass}`, at: +g.date })),
  ];
  hits = all.filter(g => {
    const text = plain(`${g.title} ${g.sub}`);
    return words.every(w => text.includes(w)) && !seen.has(g.pgn) && seen.add(g.pgn);
  }).slice(0, 8);
  const typed = $('findbox').value.trim();
  $('results').innerHTML = hits.map((g, i) => `<button type="button" data-i="${i}"><b>${esc(g.title)}</b><small>${new Date(g.at).toLocaleDateString('fr-FR')}</small><small>${esc(g.sub)}</small></button>`).join('')
    + (hits.length ? '' : `<p>${typed ? 'Aucune partie ne correspond.' : 'Vos parties apparaîtront ici.'}</p>`)
    + (typed && !online && /^[\w-]{3,25}$/.test(typed) ? `<button type="button" data-user="${esc(typed)}"><b>Voir les parties de ${esc(typed)}</b><small>chess.com</small></button>` : '');
}
function openFind() {
  if (step >= 0) endTour();
  $('dock').classList.add('search'); $('findbtn').setAttribute('aria-expanded', 'true');
  $('findbox').tabIndex = 0; search(); $('results').hidden = false; $('findbox').focus();
}
function closeFind() {
  if (!$('dock').classList.contains('search')) return;
  $('dock').classList.remove('search'); $('findbtn').setAttribute('aria-expanded', 'false');
  $('findbox').tabIndex = -1; $('findbox').value = ''; $('findbox').blur(); $('results').hidden = true;
}
$('find').onsubmit = e => {
  e.preventDefault();
  if (!$('dock').classList.contains('search')) openFind();
  else if (!$('findbox').value.trim()) closeFind();
  else $('results').querySelector('button')?.click();
};
$('findbox').oninput = search;
$('results').onclick = e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  closeFind();
  if (d.user) { pick('site'); showAccount(null); $('user').value = d.user; $('user').focus(); return; }
  const { pgn, evals } = hits[d.i];
  launch(evals ? { pgn, evals } : { pgn }, err => showError(pgnError(err)));
};
$('dock').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { closeFind(); $('findbtn').focus(); } });
addEventListener('pointerdown', e => { if (!e.target.closest('#dock')) closeFind(); });

// Le menu s'ouvre au survol (ou au clavier) et une goutte de verre glisse vers l'élément visé.
function dropTo(b) {
  const y = b.offsetTop - $('items').scrollTop, d = $('drop'), from = parseFloat(d.dataset.y ?? y), far = Math.abs(y - from);
  d.dataset.y = y;
  if (!d.classList.contains('on')) { d.style.transition = 'none'; d.style.translate = `0 ${y}px`; d.offsetWidth; d.style.transition = ''; }
  else if (far && !still()) d.animate([{ transform: 'none' }, { transform: `scale(.93,${1 + Math.min(0.45, far / 260)})`, offset: 0.25 }, { transform: 'scale(1.03,.94)', offset: 0.6 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
  d.style.translate = `0 ${y}px`;
  d.classList.add('on');
}
$('side').addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') $('side').classList.add('open'); });
$('side').addEventListener('pointerleave', () => { $('side').classList.remove('open'); $('drop').classList.remove('on'); });
$('side').addEventListener('pointerover', e => { const b = e.target.closest('button'); if (b && e.pointerType === 'mouse') dropTo(b); });
$('side').addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { $('side').classList.add('open'); dropTo(e.target); } });
$('side').addEventListener('focusout', e => { if (!$('side').contains(e.relatedTarget) && !$('side').matches(':hover')) { $('side').classList.remove('open'); $('drop').classList.remove('on'); } });
// Reflet sous la souris
addEventListener('pointermove', e => {
  const b = e.target.closest?.('button');
  if (!b || e.pointerType !== 'mouse') return;
  const el = b.closest('#side') ? $('drop') : b.closest('#tabs') ? $('lens') : b, r = b.getBoundingClientRect();
  el.style.setProperty('--mx', e.clientX - r.left + 'px'); el.style.setProperty('--my', e.clientY - r.top + 'px');
}, { passive: true });
// Seuls les navigateurs Chromium savent déformer l'arrière-plan avec un filtre SVG.
document.documentElement.classList.toggle('chromium', Boolean(navigator.userAgentData?.brands.some(b => b.brand === 'Chromium')));
if (document.documentElement.classList.contains('chromium')) setupGlass($('lenses'), ['tabs', 'find', 'side', 'chip', 'offer'].map($));

/* ---------- Réglages et guide ---------- */

for (const d of document.querySelectorAll('dialog')) {
  d.querySelector('.x')?.addEventListener('click', () => d.close());
  if (d.id !== 'dialog') d.addEventListener('click', e => { if (e.target === d) d.close(); });
}
$('settings').onclick = () => $('setdlg').showModal();
for (const id of ['arrows', 'motion']) {
  $(id).checked = store.get(id, true);
  $(id).onchange = () => { store.set(id, $(id).checked); document.body.classList.toggle('still', still()); if (S.game) render(); };
}
document.body.classList.toggle('still', still());
$('flag').innerHTML = [['', 'Automatique'], ['none', 'Aucun'], ...flagList()].map(([c, n]) => `<option value="${c}">${c && c !== 'none' ? flagEmoji(c) + ' ' : ''}${esc(n)}</option>`).join('');
$('flag').value = store.get('flag', '');
$('flag').onchange = () => { store.set('flag', $('flag').value); play.redraw(); };

setupFloats($('home'), still);

// Photo de fond de l'accueil
let wallUrl = null, wallSize = null;
// Version coquine : la photo est posée à droite et se fond dans le noir. Ailleurs, elle couvre la page.
const pink = () => document.documentElement.dataset.colors === 'orange';
const startPlace = () => pink() && innerWidth > 1000 ? { zoom: .7, x: 1, y: 0 } : { zoom: 1, x: 0, y: 0 };
const placeKey = () => pink() ? 'placepink' : 'place';
let place = startPlace();
function movePhoto() {
  if (!wallSize) return;
  const p = placePhoto(wallSize.w, wallSize.h, document.documentElement.clientWidth, innerHeight, place), i = $('wall').firstElementChild, [t, r, b, l] = p.edges;
  Object.assign(i.style, { left: p.left + 'px', top: p.top + 'px', width: p.w + 'px', height: p.h + 'px' });
  // Un bord visible se fond dans le décor.
  i.style.maskImage = pink() ? 'radial-gradient(closest-side,#000 50%,#0000 100%)' : `linear-gradient(90deg,#0000 0,#000 ${l ? 22 : 0}%,#000 ${r ? 78 : 100}%,#0000 100%),linear-gradient(#0000 0,#000 ${t ? 18 : 0}%,#000 ${b ? 82 : 100}%,#0000 100%)`;
}
function showPlace() {
  place = { ...startPlace(), ...store.get(placeKey(), {}) };
  $('pz').value = place.zoom * 100; $('px').value = Math.round(place.x * 100); $('py').value = Math.round(place.y * 100); movePhoto(); }
function setPlace(p) { store.set(placeKey(), p); showPlace(); }
for (const [id, k] of [['pz', 'zoom'], ['px', 'x'], ['py', 'y']]) $(id).oninput = e => setPlace({ ...place, [k]: e.target.value / 100 });
const photoShown = () => $('home').classList.toggle('photo', Boolean(wallSize) && (!$('photopink').checked || document.documentElement.dataset.colors === 'orange'));
const setPink = on => { $('photopink').checked = on; $('wall').classList.toggle('pinkonly', on); photoShown(); };
setPink(store.get('photopink', false));
$('photopink').onchange = e => { setPink(e.target.checked); store.set('photopink', e.target.checked); };
$('photoreset').onclick = () => setPlace({});
addEventListener('resize', showPlace);
// Pendant le réglage, la fenêtre s'efface pour laisser voir la photo.
const peek = on => $('setdlg').classList.toggle('peek', on && page === 'home');
$('phototune').addEventListener('pointerdown', e => { if (e.target.type === 'range') peek(true); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => peek(false));
async function showPhoto(blob) {
  const size = blob && await createImageBitmap(blob);
  wallSize = size ? { w: size.width, h: size.height } : null;
  size?.close();
  if (wallUrl) URL.revokeObjectURL(wallUrl);
  wallUrl = blob ? URL.createObjectURL(blob) : null;
  $('wall').firstElementChild.style.backgroundImage = blob ? `url(${wallUrl})` : '';
  $('wall').hidden = $('photodrop').hidden = $('phototune').hidden = !blob;
  showPlace(); photoShown();
  $('photopick').textContent = blob ? 'Changer' : 'Choisir une photo';
}
const setDim = v => { $('dim').value = v; $('wall').style.setProperty('--dim', v + '%'); };
const PHOTO_HINT = $('photomsg').textContent;
setDim(store.get('dim', 45));
$('dim').oninput = e => { setDim(e.target.value); store.set('dim', +e.target.value); };
$('photopick').onclick = () => $('photofile').click();
$('photofile').onchange = e => { const file = e.target.files[0]; e.target.value = ''; usePhoto(file); };
// Une image glissée sur l'accueil devient aussi la photo de fond.
$('home').addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
$('home').addEventListener('drop', e => { const file = e.dataTransfer.files[0]; if (file) { e.preventDefault(); usePhoto(file); } });
async function usePhoto(file) {
  if (!file) return;
  let blob;
  $('photomsg').textContent = 'Préparation de la photo…';
  try { blob = await shrink(file); } catch { $('photomsg').textContent = 'Cette image ne peut pas être lue. Essayez une photo JPG ou PNG.'; $('homemsg').textContent = $('photomsg').textContent; return; }
  $('homemsg').textContent = '';
  if (pink() && store.get('photopink', null) === null) { setPink(true); store.set('photopink', true); }
  setPlace({}); await showPhoto(blob);
  try { await savePhoto(blob); $('photomsg').textContent = PHOTO_HINT; } catch { $('photomsg').textContent = 'La photo s’affiche, mais ce navigateur n’a pas pu l’enregistrer : elle disparaîtra à la fermeture.'; }
}
$('photodrop').onclick = async () => { showPhoto(null); store.set('noown', true); $('photomsg').textContent = PHOTO_HINT; try { await removePhoto(); } catch { $('photomsg').textContent = 'La photo n’a pas pu être effacée de ce navigateur. Réessayez.'; } };
// L'extension personnelle et l'aperçu privé peuvent contenir leur propre photo (fond-perso.webp) ; elle n'est jamais dans le dépôt.
async function ownPhoto() {
  if ((location.protocol !== 'chrome-extension:' && !window.claude) || store.get('noown', false)) return null;
  const r = await fetch('fond-perso.webp').catch(() => null);
  if (!r?.ok) return null;
  if (store.get('photopink', null) === null) setPink(true);
  if (store.get('dim', null) === null) setDim(20);
  return r.blob();
}
loadPhoto().catch(() => null).then(async b => b ?? await ownPhoto()).then(b => b && showPhoto(b)).catch(() => {});

const STEPS = [
  ['nav', 'Parcourez la partie', 'Avancez coup par coup avec ces boutons, ou avec les flèches du clavier.'],
  ['boardrow', 'Lisez les flèches', 'Sur une faute, la flèche verte montre le meilleur coup, la rouge la réponse adverse. Vous pouvez aussi jouer vos propres coups. Un double-clic sur une pièce montre où elle peut aller ; un clic droit glissé dessine votre flèche.'],
  ['coach', 'Comprenez chaque coup', 'Le commentaire, les meilleurs coups possibles, et un bouton pour réessayer.'],
  ['voicebox', 'Écoutez l’analyse', '« Lecture commentée » fait défiler toute la partie à voix haute.'],
  ['graph', 'Repérez les moments clés', 'Chaque point est un coup marquant. Cliquez sur la courbe pour y aller.'],
  ['keep', 'Gardez vos meilleures parties', 'Enregistrez une partie dans une catégorie, avec une note.'],
];
let step = -1;
function maybeTour() {
  if (!store.get('guide', false) && page === 'review' && S.report && !$('dialog').open && step < 0) startTour();
}
function startTour() { setAuto(false); step = 0; $('tour').hidden = false; showStep(); $('tournext').focus({ preventScroll: true }); }
function endTour() { step = -1; $('tour').hidden = true; store.set('guide', true); }
function showStep() {
  const [id, title, text] = STEPS[step];
  if ($(id).hidden) return nextStep();
  $('tourtitle').textContent = title; $('tourtext').textContent = text;
  $('tournext').textContent = step === STEPS.length - 1 ? 'Terminer' : 'Suivant';
  $('tourend').hidden = step === STEPS.length - 1;
  $(id).scrollIntoView({ block: 'center' });
  placeStep();
}
function placeStep() {
  if (step < 0) return;
  const r = $(STEPS[step][0]).getBoundingClientRect(), b = $('bubble'), pad = 6;
  Object.assign($('spot').style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + 2 * pad + 'px', height: r.height + 2 * pad + 'px' });
  const h = b.offsetHeight, w = b.offsetWidth, below = r.bottom + 22 + h < innerHeight, above = r.top - 22 - h > 0;
  const top = below ? r.bottom + 22 : above ? r.top - 22 - h : innerHeight - h - 16;
  const mid = r.left + r.width / 2, left = Math.max(16, Math.min(innerWidth - w - 16, mid - w / 2));
  b.classList.toggle('up', !below && above);
  Object.assign(b.style, { left: left + 'px', top: top + 'px' });
  b.style.setProperty('--x', Math.max(16, Math.min(w - 34, mid - left - 9)) + 'px');
}
const nextStep = () => { if (++step >= STEPS.length) endTour(); else showStep(); };
$('tournext').onclick = nextStep;
$('tourend').onclick = endTour;
$('guide').onclick = () => { $('setdlg').close(); startTour(); };
addEventListener('resize', placeStep);
addEventListener('scroll', placeStep, { passive: true });

/* ---------- Accueil ---------- */

// Le coup à trouver : une vraie faute, prise dans les parties déjà analysées (ou dans l'exemple).
let demo = null;
const Q = { list: [], i: 0, from: null, done: false };
// Le meilleur coup, ou un autre presque aussi bon.
function goodMove({ m }, uci) {
  const side = m.color === 'w' ? 1 : -1, win = c => side * winProb(c.score);
  return m.choices.some(c => c.pv[0] === uci && win(m.choices[0]) - win(c) < 0.02);
}
const quiz = new Board($('quiz'), uci => {
  const { m } = Q.list[Q.i], ok = goodMove(Q.list[Q.i], uci);
  if (ok) solve(uci, uci === m.best.uci ? 'Bravo, c’est le meilleur coup !' : 'Bravo, ce coup est aussi bon que le meilleur !', 'ok');
  else if (uci === m.uci) { sayQuiz('C’est justement le coup joué dans la partie. Cherchez mieux.', 'ko'); showQuiz(); }
  else { sayQuiz('Il y a mieux. Essayez encore.', 'ko'); showQuiz(); }
});
const sayQuiz = (text, cls = '') => { $('quiztext').textContent = text; $('quizside').className = cls; };
const showQuiz = () => { const { m } = Q.list[Q.i]; quiz.flipped = m.color === 'b'; quiz.show({ fen: m.before, live: true }); };
function solve(uci, text, cls) {
  const { m } = Q.list[Q.i], after = new Chess(m.before), x = after.move(uci);
  quiz.show({ fen: after.fen(), from: x.from, to: x.to, cls: 'best', mark: CLASSES.best.mark, animate: !still() });
  sayQuiz(text, cls); Q.done = true; $('quizshow').hidden = true;
}
function renderQuiz(step = 0) {
  const games = store.get('games', []).slice(0, 6);
  const key = games.map(g => g.at).join() || (demo ? 'demo' : '');
  if (!book || !key) return;
  if (Q.from !== key) {
    const find = list => list.flatMap(g => {
      try {
        const game = parseGame(g.pgn), c = myColor(game.headers);
        return buildReport(game, g.evals, book).moves.map((m, i) => ({ m, i, g, h: game.headers, c })).filter(x => BAD.has(x.m.cls) && x.m.loss >= 0.1 && (!c || x.m.color === c));
      } catch { return []; }
    });
    Q.list = find(games); if (!Q.list.length && demo) Q.list = find([demo]);
    Q.from = key; Q.i = Q.list.length ? Math.floor(Date.now() / 864e5) % Q.list.length : 0; Q.done = false;
  } else if (!step) return;
  $('quizcard').hidden = !Q.list.length;
  if (!Q.list.length) return;
  Q.i = (Q.i + step) % Q.list.length; Q.done = false;
  const { m, h, c } = Q.list[Q.i];
  $('quizshow').hidden = false; $('quiznext').hidden = Q.list.length < 2;
  sayQuiz(`Les ${m.color === 'w' ? 'Blancs' : 'Noirs'} jouent. Quel est le meilleur coup ?`);
  $('quizfrom').textContent = c ? `Une faute de votre partie contre ${h[c === 'w' ? 'Black' : 'White'] || 'un inconnu'}.` : `Partie ${h.White || '?'} – ${h.Black || '?'}.`;
  showQuiz();
}
$('quiznext').onclick = () => renderQuiz(1);
$('quizshow').onclick = () => { const { m } = Q.list[Q.i]; solve(m.best.uci, `Le meilleur coup était ${sanFr(new Chess(m.before).move(m.best.uci).san)}.`, ''); };
$('quizgame').onclick = () => openMistake(Q.list[Q.i]);
$('quizmore').onclick = () => showTrain('path');
function openMistake({ g, i }) {
  if (fairPlay()) return;
  hideHome(); open({ pgn: g.pgn, evals: g.evals }, { ply: i + 1, save: false }).catch(err => showError(err.message));
}
const pill = k => `<i class="${k}" title="${OUTCOME[k]}">${{ win: 'G', loss: 'P', draw: 'N' }[k]}</i>`;
function renderMe() {
  const rows = [], e = myLevel(), rank = ranking(store.get('results', [])), place = rank.findIndex(p => p.p === store.get('pid', ''));
  if (e) rows.push(['Niveau estimé', `≈ ${e.elo}<small>entre ${e.low} et ${e.high}</small>`]);
  if (store.get('user', '') && found.length && currentUser.toLowerCase() === store.get('user', '').toLowerCase())
    rows.push(['5 dernières', `<span class="form">${found.slice(0, 5).reverse().map(g => pill(g.outcome)).join('')}</span>`]);
  const t = train?.summary();
  if (t) rows.push(['Parcours', `Niveau ${t.level}<small>rang ${t.tier}</small>`]);
  if (t) rows.push(['Score aux exercices', `${t.score}<small>${t.days} jour${t.days > 1 ? 's' : ''} de suite</small>`]);
  if (place >= 0) rows.push(['Classement entre amis', `${place + 1}<sup>${place ? 'e' : 'er'}</sup> sur ${rank.length}<small>${Math.round(rank[place].elo)} points</small>`]);
  $('menone').hidden = rows.length > 0;
  $('me').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  renderElo();
  const on = play?.active();
  const [name, about] = $('homebot').querySelectorAll('b,small');
  name.textContent = on ? 'Reprendre la partie' : 'Ordinateur';
  about.textContent = on ? (play.myTurn() ? 'C’est à vous de jouer' : 'Votre partie est en cours') : 'Cinq niveaux';
  $('homeworld').hidden = $('homefriend').hidden = $('homesolo').hidden = Boolean(on);
}
// Classement en ligne : mon Elo chez Lichess, mes derniers résultats et les premiers joueurs de PabChess.
let eloView = 'rank';
function renderElo() {
  const { on, me, team } = play?.standing() ?? {}, k = me?.rapid || !me?.classical ? 'rapid' : 'classical', mine = me?.[k];
  const last = store.get('liresults', []).slice(-5), at = team ? team.findIndex(p => p.id === me?.id) : -1;
  const friends = eloView === 'mates', codes = friends && !online ? play?.codeFriends() ?? [] : [];
  for (const b of $('elotabs').children) b.setAttribute('aria-pressed', b.dataset.view === eloView);
  $('eloplay').hidden = online;
  $('eloplay').textContent = !on ? 'Me connecter avec Lichess' : friends ? 'Ajouter un ami' : 'Jouer en ligne';
  if (friends && !online) {
    const list = on ? play.matesHtml() : '';
    $('elobox').innerHTML = `<ul class="mates">${list}${codes.map(f => `<li><i class="lamp"></i><span><b>${esc(f.name)}</b><small>Ami par code</small></span><button data-code>Défier</button></li>`).join('')}</ul>` + (list || codes.length ? '' : `<p>${on ? 'Ajoutez des joueurs pour voir qui est en ligne et les défier.' : 'Connectez-vous pour ajouter des amis, voir qui est en ligne et les défier.'}</p>`);
    return;
  }
  $('elobox').innerHTML = online ? '<p>Le jeu en ligne fonctionne sur le site et dans l’extension PabChess.</p>'
    : !on ? '<p>Jouez contre le monde entier et suivez votre Elo ici.</p>'
    : `<p class="elo"><b>${mine ? mine.elo + (mine.sure ? '' : ' ?') : '–'}</b><span>${mine ? `Elo ${k === 'rapid' ? 'rapide' : 'longue'}, ${mine.games} partie${mine.games > 1 ? 's' : ''}` : 'Jouez une partie classée pour obtenir votre Elo'}</span></p>`
      + (team?.length ? `<p>${at < 0 ? 'Vous n’êtes pas encore inscrit au classement.' : mine ? `${at + 1}${at ? 'e' : 'er'} sur ${team.filter(p => p.elo).length} joueurs PabChess` : ''}</p>` : '')
      + (last.length ? `<p class="form">${last.map(g => pill(g.r === 'd' ? 'draw' : g[g.r].p === store.get('pid', '') ? 'win' : 'loss')).join('')}</p>` : '')
      + (team?.length ? `<ol class="top">${team.map((p, i) => [p, i]).filter(([, i]) => i < 5 || i === at).map(([p, i]) => `<li${i === at ? ' class="me"' : ''}><span class="medal m${p.elo ? i + 1 : 0}">${p.elo ? i + 1 : '–'}</span><b>${esc(p.name)}</b><em>${p.elo || '–'}</em>${play.addHtml(p)}</li>`).join('')}</ol>` : '');
}
$('elotabs').onclick = e => { const v = e.target.closest('button')?.dataset.view; if (v) { eloView = v; renderElo(); play?.loadStanding(); } };
$('elobox').onclick = e => { if (e.target.closest('[data-code]')) $('homefriend').onclick(); else play?.mateClick(e); };
$('eloplay').onclick = () => { $('homeworld').onclick(); if (eloView === 'mates' && play.standing().on) { $('mateform').scrollIntoView({ block: 'center' }); $('matename').focus(); } };
$('homebot').onclick = () => { if (!play.active()) $('toai').onclick(); showPlay(); };
$('homesolo').onclick = () => play.startSolo();
$('homeworld').onclick = () => { $('toworld').onclick(); showPlay(); };
$('homefriend').onclick = () => { $('tofriend').onclick(); showPlay(); };

// Compte lié, en haut à droite : photo, pseudo et classement principal.
function renderChip() {
  const user = store.get('user', ''), p = store.get('profile', null), mine = p?.name?.toLowerCase() === user.toLowerCase() ? p : null;
  $('chip').hidden = online;
  const face = `<i class="face">${esc(user[0] ?? '').toUpperCase()}${mine?.avatar ? `<img src="${esc(mine.avatar)}" alt="">` : ''}</i>`;
  const best = ['rapid', 'blitz', 'bullet', 'daily'].map(k => mine?.ratings?.find(r => r[0] === k)).find(Boolean);
  $('chip').innerHTML = user ? `${face}<span><b>${esc(user)}</b>${best ? `<small>${PACE[best[0]]} ${esc(best[1])}</small>` : ''}</span>` : 'Se connecter';
  $('chip').classList.toggle('out', !user);
  $('chip').setAttribute('aria-label', user ? `Compte chess.com de ${user}` : 'Se connecter à chess.com');
  $('userinfo').innerHTML = `${face}<div><b>${esc(user)}</b><small>Compte chess.com lié</small></div>` + (mine?.ratings?.length ? `<dl>${mine.ratings.map(([k, r]) => `<div><dt>${PACE[k] || esc(k)}</dt><dd>${esc(r)}</dd></div>`).join('')}</dl>` : '');
  $('userlink').href = 'https://www.chess.com/member/' + encodeURIComponent(user);
  // Photo indisponible : l'initiale reste visible.
  for (const img of document.querySelectorAll('.face img')) img.onerror = () => img.remove();
}
$('chip').onclick = e => {
  if (store.get('user', '')) return;
  e.preventDefault();
  if (page !== 'home') showHome();
  $('homeuser').scrollIntoView({ block: 'center' }); $('homeuser').focus();
};
$('usergames').onclick = () => { $('usermenu').hidePopover(); pick('site'); };
$('userout').onclick = () => { $('usermenu').hidePopover(); unlink(); if (page === 'home') showHome(); };

function setPage(p) {
  page = p;
  $('home').hidden = p !== 'home'; document.querySelector('main').hidden = p !== 'review'; $('match').hidden = p !== 'play'; $('train').hidden = p !== 'train';
  renderSide();
}
function showHome() {
  setAuto(false); hush(); V.said = '';
  const user = store.get('user', ''), list = store.get('games', []);
  $('homeform').hidden = online || Boolean(user);
  $('homegames').hidden = online || !user;
  $('homelead').textContent = user ? `Bonjour ${user} !` : 'Jouez, entraînez-vous, progressez.';
  $('homeresume').hidden = Boolean(list.length);
  const mine = user && currentUser.toLowerCase() === user.toLowerCase() ? found.slice(0, 5) : [];
  const done = new Set(list.map(g => g.pgn));
  $('homelast').hidden = $('homemine').hidden = !mine.length;
  $('homefound').innerHTML = mine.map((g, i) => `<li><button data-i="${i}"><i class="chip ${g.white ? 'w' : 'b'}" title="${g.white ? 'Blancs' : 'Noirs'}"></i><span>${esc(g.opponent)} (${esc(g.opponentRating)})</span><b class="${g.outcome}">${OUTCOME[g.outcome]}</b><time>${done.has(g.pgn) ? 'Analysée' : g.date.toLocaleDateString('fr-FR')}</time></button></li>`).join('');
  $('homerecent').hidden = !list.length || mine.length > 0;
  $('homelist').innerHTML = list.slice(0, 4).map((g, i) => `<li><button data-i="${i}"><span>${esc(g.label)}</span><time>${new Date(g.at).toLocaleDateString('fr-FR')}</time></button></li>`).join('');
  setPage('home'); renderQuiz(); renderMe(); play?.loadStanding();
  // Recharge les parties du compte lié, au plus une fois par minute.
  if (!online && user && !loading && Date.now() - loadedAt > 60000) link(user);
}
function hideHome() {
  if (page === 'review') return;
  setPage('review');
  if (S.game) render();
  maybeTour();
}
const pick = name => { tab(name); $('dialog').showModal(); };
$('brand').onclick = () => { showHome(); scrollTo(0, 0); };
$('homeform').onsubmit = e => {
  e.preventDefault();
  const user = $('homeuser').value.trim();
  if (user) link(user);
};
$('homegames').onclick = () => { tab('site'); $('new').onclick(); };
$('homepgn').onclick = () => pick('pgn');
$('homelast').onclick = () => openFound(0, err => { $('homemsg').textContent = pgnError(err); });
$('homefound').onclick = e => {
  const b = e.target.closest('button');
  if (b) openFound(+b.dataset.i, err => { $('homemsg').textContent = pgnError(err); });
};
$('homeresume').onclick = () => { if (!fairPlay()) hideHome(); };
$('homelist').onclick = e => {
  const b = e.target.closest('button');
  if (b) { const { pgn, evals } = store.get('games', [])[b.dataset.i]; launch({ pgn, evals }, err => showError(pgnError(err))); }
};
// Si on ferme la fenêtre après avoir lié son compte, l'accueil doit en tenir compte.
$('dialog').addEventListener('close', () => { if (!$('home').hidden) showHome(); });
function showPlay() {
  setAuto(false); hush(); V.said = '';
  if (page !== 'play') { setPage('play'); scrollTo(0, 0); }
  play?.refresh();
}
function showTrain(mode) {
  setAuto(false); hush(); V.said = '';
  if (page !== 'train') { setPage('train'); scrollTo(0, 0); }
  train.open(mode);
}
train = setupTrain({ store, still, goodMove, openMistake, mistakes: () => { renderQuiz(); return Q.list.filter(x => x.g !== demo); } });
play = setupPlay({
  store, esc, online, still, showPage: showPlay,
  identify: async name => { const p = await profile(name); link(p.name); return p.name; },
  analyse: pgn => launch({ pgn, evals: store.get('games', []).find(g => g.pgn === pgn)?.evals }, err => showError(pgnError(err))),
  ranked: () => { if (page === 'home') renderElo(); },
  changed: () => $('tabs').querySelector('[data-act=play]').classList.toggle('dot', Boolean(play?.myTurn()) && page !== 'play'),
});
renderSide(); renderChip();
if (play.returned) showPlay(); else if (play.invited()) { showPlay(); $('invited').scrollIntoView({ block: 'center' }); } else if (!wanted) showHome();

/* ---------- Démarrage ---------- */

const setColors = c => { for (const r of $('colors').querySelectorAll('input')) r.checked = r.value === c; document.documentElement.dataset.colors = c; photoShown(); showPlace(); };
setColors(store.get('colors', 'marine'));
$('colors').onchange = e => { setColors(e.target.value); store.set('colors', e.target.value); };
const setTheme = t => { $('theme').value = t; $('board').dataset.board = $('quiz').dataset.board = t; play.setTheme(t); train.setTheme(t); };
setTheme(store.get('theme', 'marine'));
$('theme').onchange = e => { setTheme(e.target.value); store.set('theme', e.target.value); };
tab(window.claude ? 'pgn' : 'site');
try {
  const load = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} : ${r.status}`); return r.json(); };
  const [b, example] = await Promise.all([load('data/openings.json'), load('data/demo.json')]);
  book = b; demo = example;
  if (page === 'home') renderQuiz();
  const recent = store.get('games', [])[0];
  if (recent) await open(recent, { save: false });
  else { await open(demo, { ply: 31, save: false }); $('subtitle').textContent += ' (partie d’exemple)'; }
  openWanted();
} catch (err) {
  hideHome();
  $('subtitle').textContent = '';
  showError(`Le chargement a échoué. ${err.message}`);
}
