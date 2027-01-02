// Page d'entraînement : problèmes à mon niveau, par thème, à revoir, et mes propres fautes.
import { Chess } from '../vendor/chess.js';
import { Board } from './board.js';
import { CLASSES, sanFr } from './analysis.js';
import { THEMES, newScore, parsePuzzles, pickPuzzle, streak } from './puzzles.js';

const $ = id => document.getElementById(id);
const START = 800;

// ctx : { store, still, mistakes(), goodMove(faute, uci), openMistake(faute) }
export function setupTrain({ store, still, mistakes, goodMove, openMistake }) {
  let all = null, T = null, timer = null, mode = 'level', turn = 0;
  const board = new Board($('drill'), uci => play(uci));
  const get = () => ({ score: START, played: 0, won: 0, run: 0, best: 0, days: [], seen: [], retry: [], themes: {}, ...store.get('train', {}) });
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

  async function load() {
    if (all) return true;
    try {
      const r = await fetch('data/puzzles.json');
      if (!r.ok) throw new Error(r.status);
      all = parsePuzzles(await r.json());
      return true;
    } catch { say('Les problèmes n’ont pas pu être chargés. Rechargez la page.', '', 'ko'); return false; }
  }

  function say(title, text = '', cls = '') {
    $('tstate').textContent = title; $('ttext').textContent = text; $('tcard').className = cls;
  }
  const side = () => T.me === 'w' ? 'Blancs' : 'Noirs';
  function show(extra = {}) {
    const m = T.chess.history({ verbose: true }).at(-1) ?? T.last;
    board.show({ fen: T.chess.fen(), from: m?.from, to: m?.to, live: !T.done && !T.wait, animate: !still(), ...extra });
  }
  function buttons() {
    const b = (act, text, cls = '') => `<button data-act="${act}" class="${cls}">${text}</button>`;
    $('tbuttons').innerHTML = !T ? '' : T.done ? b('next', 'Problème suivant', 'primary') + b('again', 'Refaire') + (T.own ? b('open', 'Ouvrir la partie') : '')
      : b('hint', 'Indice') + b('solve', 'Voir la solution') + b('next', 'Passer');
  }

  // Prochain problème du mode choisi. Passer un problème ne coûte rien.
  async function next() {
    clearTimeout(timer);
    if (!await load()) return;
    const d = get();
    if (mode === 'own') {
      const list = mistakes();
      if (!list.length) return empty('Aucune faute à travailler', 'Analysez une ou deux de vos parties : vos erreurs deviendront des problèmes à résoudre ici.');
      turn = T?.own ? turn + 1 : 0;
      return start({ own: list[turn % list.length] });
    }
    if (mode === 'retry') {
      const p = d.retry.map(id => all.find(x => x.id === id)).filter(Boolean).find((x, i, l) => l.length < 2 || x !== T?.p);
      if (!p) return empty('Rien à revoir', 'Les problèmes que vous ratez reviennent ici jusqu’à ce que vous les réussissiez.');
      return start({ p });
    }
    const gap = { easy: -250, hard: 250 }[$('tlevel').value] ?? 0;
    start({ p: pickPuzzle(all, { target: d.score + gap, theme: mode === 'theme' ? $('ttheme').value : '', seen: d.seen }) });
  }
  function empty(title, text) {
    T = null; say(title, text); buttons();
    board.show({ fen: new Chess().fen(), live: false });
    $('tinfo').textContent = '';
    renderStats();
  }
  function start({ p, own }) {
    clearTimeout(timer);
    T = own ? { own, chess: new Chess(own.m.before), me: own.m.color, k: 0, moves: [own.m.best.uci] } : { p, chess: new Chess(p.fen), me: p.fen.split(' ')[1] === 'w' ? 'b' : 'w', k: 0, moves: p.moves };
    board.flipped = T.me === 'b'; board.view = null;
    $('tinfo').textContent = own ? (own.c ? `Une faute de votre partie contre ${own.h[own.c === 'w' ? 'Black' : 'White'] || 'un inconnu'}.` : `Partie ${own.h.White || '?'} – ${own.h.Black || '?'}.`) : `Problème de niveau ${p.rating}`;
    if (own) ready();
    else { T.wait = true; show(); say('Regardez bien…', 'Votre adversaire joue.'); timer = setTimeout(() => { reply(); ready(); }, still() ? 250 : 700); }
    buttons(); renderStats();
  }
  function ready() { T.wait = false; show(); say(`Aux ${side()} de jouer`, 'Trouvez le meilleur coup.'); }
  function reply() { T.chess.move(T.moves[T.k++]); }

  function play(uci) {
    if (!T || T.done || T.wait) return;
    const c = new Chess(T.chess.fen()), want = T.moves[T.k], m = c.move(uci);
    const good = T.own ? goodMove(T.own, uci) : uci === want || c.isCheckmate();
    if (!good) {
      fail();
      T.wait = true;
      board.show({ fen: c.fen(), from: m.from, to: m.to, cls: 'blunder', mark: CLASSES.blunder.mark, live: false });
      say('Ce n’est pas le bon coup', 'Essayez encore.', 'ko');
      const t = T;
      timer = setTimeout(() => { if (T === t) { T.wait = false; show(); } }, 800);
      return;
    }
    T.chess.move(uci); T.k++;
    if (T.k >= T.moves.length || T.chess.isCheckmate()) return finish();
    T.wait = true; show({ cls: 'best', mark: CLASSES.best.mark });
    say('Bien vu !', 'Ce n’est pas fini…', 'ok');
    const t = T;
    timer = setTimeout(() => { if (T !== t) return; reply(); T.wait = false; show(); say(`Encore aux ${side()} de jouer`, 'Continuez.', 'ok'); }, still() ? 400 : 850);
  }

  // Le premier essai compte pour le score ; un problème raté revient dans « À revoir ».
  function record(won) {
    if (T.counted) return;
    T.counted = true;
    if (T.redo) return; // refait juste après : ne compte pas
    const d = get(), day = today();
    if (d.days.at(-1) !== day) d.days = [...d.days, day].slice(-400);
    if (T.p) {
      const again = d.seen.includes(T.p.id), old = d.score;
      if (!again) {
        d.score = newScore(d.score, T.p.rating, won, d.played); d.played++; d.won += won ? 1 : 0;
        for (const t of T.p.themes) { const x = d.themes[t] ?? [0, 0]; d.themes[t] = [x[0] + (won ? 1 : 0), x[1] + 1]; }
      }
      T.gain = d.score - old;
      d.seen = [...d.seen.filter(id => id !== T.p.id), T.p.id].slice(-3000);
      d.retry = d.retry.filter(id => id !== T.p.id);
      if (!won) d.retry = [...d.retry, T.p.id].slice(-100);
    }
    d.run = won ? d.run + 1 : 0; d.best = Math.max(d.best, d.run);
    store.set('train', d); renderStats();
  }
  const fail = () => record(false);
  const points = () => T.gain ? ` ${T.gain > 0 ? '+' : '−'}${Math.abs(T.gain)} points.` : '';
  function finish() {
    const clean = !T.counted && !T.redo;
    record(true);
    T.done = true; show({ cls: 'best', mark: CLASSES.best.mark });
    const names = T.p?.themes.map(t => THEMES[t]).join(', ');
    say(clean ? 'Bravo, problème réussi !' : 'Trouvé !', (names ? `Thème : ${names}.` : 'C’est le coup qu’il fallait jouer.') + points(), 'ok');
    buttons();
  }
  function solve() {
    fail(); clearTimeout(timer);
    const from = T.chess, line = [], c = new Chess(from.fen());
    for (const u of T.moves.slice(T.k)) line.push(sanFr(c.move(u).san));
    T.done = true; buttons();
    say('La solution', line.join(', ') + '.' + points());
    const t = T;
    const step = () => {
      if (T !== t || T.k >= T.moves.length) return;
      const mine = T.chess.turn() === T.me;
      reply(); show(mine ? { cls: 'best', mark: CLASSES.best.mark } : {});
      timer = setTimeout(step, 1000);
    };
    step();
  }
  function hint() {
    if (T.wait) return;
    fail();
    const u = T.moves[T.k], names = { p: 'un pion', n: 'un cavalier', b: 'un fou', r: 'une tour', q: 'la dame', k: 'le roi' };
    if (T.hinted === T.k) { show({ arrows: [{ uci: u, color: '#62a81f' }] }); say('Voici le coup', 'Jouez-le sur l’échiquier.'); return; }
    T.hinted = T.k;
    show({ from: u.slice(0, 2), to: u.slice(0, 2) });
    say('Indice', `Il faut jouer ${names[T.chess.get(u.slice(0, 2)).type]}. Cliquez encore pour voir le coup.`);
  }

  function renderStats() {
    const d = get(), row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    $('tstats').innerHTML = row('Score', d.score) + row('Réussis', d.played ? `${d.won}<small>sur ${d.played}</small>` : '0') + row('D’affilée', `${d.run}<small>record ${d.best}</small>`) + row('Jours de suite', streak(d.days, today()));
    $('tretry').textContent = `À revoir${d.retry.length ? ` (${d.retry.length})` : ''}`;
    for (const b of $('tmodes').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
    $('tthemebox').hidden = mode !== 'theme'; $('tlevelbox').hidden = mode === 'own' || mode === 'retry';
    const list = Object.entries(d.themes).filter(([t]) => THEMES[t]).map(([t, [w, n]]) => ({ t, w, n, r: w / n })).sort((a, b) => a.r - b.r || b.n - a.n);
    $('tthemes').hidden = !list.length;
    $('tbars').innerHTML = list.map(x => `<li><button data-theme="${x.t}"><span>${THEMES[x.t]}</span><i><b style="width:${Math.round(x.r * 100)}%"></b></i><small>${x.w} sur ${x.n}</small></button></li>`).join('');
  }

  $('ttheme').innerHTML = Object.entries(THEMES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
  $('tmodes').onclick = e => { const m = e.target.closest('button')?.dataset.mode; if (m) { mode = m; next(); } };
  $('ttheme').onchange = $('tlevel').onchange = () => next();
  $('tbars').onclick = e => { const t = e.target.closest('button')?.dataset.theme; if (t) { mode = 'theme'; $('ttheme').value = t; next(); scrollTo(0, 0); } };
  $('tflip').onclick = () => { board.flipped = !board.flipped; board.render(); };
  $('tbuttons').onclick = e => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'next') next();
    else if (act === 'again') { const { p, own } = T; start({ p, own }); T.redo = true; }
    else if (act === 'hint') hint();
    else if (act === 'solve') solve();
    else if (act === 'open') openMistake(T.own);
  };
  return {
    open(m) { if (m) mode = m; if (!T || m) next(); else renderStats(); },
    setTheme(t) { $('drill').dataset.board = t; },
    summary() { const d = get(); return d.played ? { score: d.score, days: streak(d.days, today()) } : null; },
  };
}
