// Jouer : contre l'ordinateur ou contre un ami, avec demandes de partie, statistiques et classement.
import { Chess } from '../vendor/chess.js';
import { finale } from './party.js';
import { preview } from './premove.js';
import { inviteLink, readInvite } from './invite.js';
import { Board } from './board.js';
import { BOTS, botMove, stopBot } from './engine.js';
import { Net, cleanCode, isCode, newCode, send, showCode } from './net.js';
import { mergeResults, ranking, versus } from './ranking.js';
import { sanFr } from './analysis.js';
import { captures } from './captures.js';
import { flagCode, flagHtml } from './flags.js';
import { MODES, checksBy, draw, goodSeed, hasMode, modeWin, startFen } from './modes.js';
import { Lichess, PACES, ending, plainMove, cleanName, readChallenge } from './lichess.js';

const $ = id => document.getElementById(id);
const other = c => c === 'w' ? 'b' : 'w';
const TIMES = { '0': 'Sans limite', '300+0': '5 min', '600+0': '10 min', '900+10': '15 min + 10 s' };
const parseTime = s => { const [base, inc] = s.split('+').map(Number); return base ? { base: base * 1000, inc: (inc || 0) * 1000 } : null; };
const REASON = {
  mate: 'par échec et mat', resign: 'par abandon', time: 'au temps', stalemate: 'par pat', repetition: 'par répétition',
  material: 'par manque de matériel', fifty: 'par la règle des 50 coups', agreed: 'par accord', hill: 'car le roi a atteint le centre', checks: 'au troisième échec',
  left: 'car un joueur a quitté la partie', nostart: 'car un joueur n’a pas commencé', cheat: 'sur décision de Lichess', other: 'sur décision de Lichess',
};

// ctx : { store, esc, online, still, showPage, analyse, changed }
export function setupPlay({ store, esc, online, still, showPage, analyse, changed, ranked, identify }) {
  let M = null;        // partie en cours ou tout juste terminée
  let ask = null;      // demande que j'ai envoyée : { conn, name, code, time, color, timer }
  let offer = null;    // demande reçue : { conn, name, pid, code, time, color, timer }
  let opponent = 'ai';
  let wanted = 'classique', seed = 0; // mode choisi pour la prochaine partie, et son tirage
  const mode = () => hasMode(wanted, opponent) ? wanted : 'classique';
  const special = () => Boolean(M?.mode && M.mode !== 'classique');
  const modeName = m => m && m !== 'classique' ? `, ${MODES[m].name}` : '';
  const board = new Board($('arena'), uci => mayPlan() ? plan(uci) : playMine(uci));
  const pid = store.get('pid', '') || (id => { store.set('pid', id); return id; })(crypto.randomUUID());
  const code = isCode(store.get('code', '')) ? store.get('code') : (c => { store.set('code', c); return c; })(newCode());
  const myName = () => (store.get('name', '') || store.get('user', '') || 'Moi').slice(0, 25);
  const results = () => store.get('results', []);
  const friends = () => store.get('friends', []);
  const active = () => Boolean(M && !M.result);
  const solo = () => M?.kind === 'solo', world = () => M?.kind === 'lichess';
  const li = new Lichess(store, store.get('lihost', undefined));
  const meName = () => world() ? li.me?.name ?? myName() : myName();
  // Mon drapeau : celui choisi dans les réglages, sinon celui de Lichess ou de chess.com.
  const myFlag = () => { const f = store.get('flag', ''); return f === 'none' ? '' : flagCode(f) || flagCode(li.me?.flag) || flagCode(store.get('profile', null)?.country); };
  // Relecture : { ply, of, id }, ou null sur la position actuelle. Un nouveau coup ramène à la partie.
  let look = null;
  const seen = () => look && M && look.id === M.id && look.of === M.moves.length ? look.ply : null;
  function goto(ply) {
    if (!M) return;
    const n = M.moves.length, to = Math.max(0, Math.min(n, ply));
    look = to === n ? null : { ply: to, of: n, id: M.id };
    render();
  }
  const mayMove = () => active() && seen() === null && (solo() || M.chess.turn() === M.me);

  // Coups prévus pendant le tour de l'adversaire, sans limite de nombre.
  const mayPlan = () => active() && !solo() && seen() === null && M.chess.turn() !== M.me;
  const plan = uci => { (M.pre ??= []).push(uci); render(); };
  const unplan = () => { if (M) M.pre = []; render(); };
  // Joue le premier coup prévu. S'il n'est plus possible, tous les suivants tombent aussi.
  function playPlanned() {
    if (!active() || solo() || !M.pre?.length || M.chess.turn() !== M.me) return false;
    const uci = M.pre.shift();
    if (!M.chess.moves({ verbose: true }).some(m => m.lan === uci)) { M.pre = []; return false; }
    playMine(uci);
    return true;
  }

  /* ---------- Partie ---------- */

  const chessOf = (moves, start) => { const c = start ? new Chess(start) : new Chess(); for (const m of moves) c.move(m); return c; };
  function begin(m) {
    stopBot(); stopSeek(); if (m.kind !== 'lichess') unfollow(); if (m.kind === 'friend') dropInvite();
    M = { moves: [], result: null, at: Date.now(), ...m };
    M.start = special() ? startFen(M.mode, M.seed) : undefined;
    M.chess = chessOf(M.moves, M.start); seed = draw(mode());
    if (M.conn) M.conn.match = M.id;
    M.clocks ??= M.time ? { w: M.time.base, b: M.time.base } : null;
    M.tick = Date.now();
    board.flipped = M.me === 'b'; board.view = null;
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    save(); showPage('play'); render(); scrollTo(0, 0);
    if (!M.result) think();
  }
  const save = () => store.set('live', active() ? { ...M, gone: undefined, goneTimer: undefined, sending: undefined, hurry: undefined, pre: undefined, chess: undefined, conn: undefined, tick: undefined } : null);

  function apply(uci) {
    const turn = M.chess.turn();
    try { M.chess.move(uci); } catch { return false; }
    M.moves.push(uci); M.drawFrom = null;
    if (M.clocks && M.moves.length > 2) M.clocks[turn] += M.time.inc;
    M.tick = Date.now();
    return true;
  }
  // Retire le temps écoulé au joueur au trait. La pendule part après le premier coup de chacun.
  function runClock() {
    const now = Date.now();
    if (active() && M.clocks && M.moves.length >= 2) M.clocks[M.chess.turn()] -= now - M.tick;
    if (M) M.tick = now;
  }
  function after() {
    const c = M.chess;
    // Chez Lichess, c'est le serveur qui annonce la fin.
    if (world()) { save(); render(); return; }
    const own = special() ? modeWin(M.mode, c) : null;
    if (c.isCheckmate()) finish(other(c.turn()), 'mate');
    else if (own) finish(own.r, own.reason);
    else if (c.isStalemate()) finish('d', 'stalemate');
    else if (c.isInsufficientMaterial() && M.mode !== 'colline') finish('d', 'material');
    else if (c.isThreefoldRepetition()) finish('d', 'repetition');
    else if (c.isDrawByFiftyMoves()) finish('d', 'fifty');
    else if (!playPlanned()) { save(); render(); }
  }
  function playMine(uci) {
    if (!mayMove()) return;
    runClock();
    if (M.clocks && M.clocks[M.me] <= 0 && !world()) return tick();
    const n = M.moves.length;
    if (!apply(uci)) return render();
    if (world()) sendMove(uci); else send(M.conn, { t: 'move', id: M.id, n, uci, ms: M.clocks?.[M.me] });
    after(); think();
  }
  async function think() {
    if (M.kind !== 'ai' || !active() || M.chess.turn() === M.me) return;
    const m = M, n = M.moves.length;
    try {
      const [uci] = await Promise.all([
        botMove(M.chess.fen(), M.level, M.chess.moves({ verbose: true }).map(x => x.lan)),
        new Promise(r => setTimeout(r, 600)),
      ]);
      if (M !== m || !active() || M.moves.length !== n) return;
      apply(uci); after();
    } catch (err) { if (err.name !== 'AbortError' && M === m) note(err.message); }
  }
  // Au temps, un roi seul ne peut pas gagner.
  const bareKing = c => M.mode !== 'colline' && M.chess.board().flat().filter(p => p?.color === c).length === 1;
  function tick() {
    if (!active() || !M.clocks) return;
    runClock();
    const c = M.chess.turn(), left = M.clocks[c];
    if (world()) return renderPlayers();
    // L'adversaire tient sa propre pendule : on lui laisse 5 s pour annoncer sa chute ou son coup.
    if (left <= (c === M.me ? 0 : -5000)) {
      if (c === M.me) send(M.conn, { t: 'flag', id: M.id });
      finish(bareKing(other(c)) ? 'd' : other(c), 'time');
    } else renderPlayers();
  }
  setInterval(tick, 200);

  function pgn() {
    const c = chessOf(M.moves, M.start), d = new Date(M.at), names = solo() ? { w: 'Blancs', b: 'Noirs' } : { [M.me]: meName(), [other(M.me)]: M.opp.name };
    const h = { Event: world() ? 'Partie Lichess' : special() ? `PabChess : ${MODES[M.mode].name}` : 'Partie PabChess', Site: world() ? `https://lichess.org/${M.id}` : 'PabChess', Date: `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`,
      White: names.w, Black: names.b, Result: { w: '1-0', b: '0-1', d: '1/2-1/2' }[M.result?.r] ?? '*' };
    if (world() && M.opp.elo && M.elo) Object.assign(h, { WhiteElo: String(M.me === 'w' ? M.elo : M.opp.elo), BlackElo: String(M.me === 'w' ? M.opp.elo : M.elo) });
    for (const k in h) c.setHeader(k, h[k].replace(/["\\]/g, ''));
    return c.pgn();
  }
  function finish(r, reason) {
    if (!active()) return;
    M.result = { r, reason }; M.pre = [];
    stopBot();
    if (solo()) M.pgn = pgn();
    else if (M.moves.length > 1) {
      M.pgn = pgn();
      const me = { p: pid, n: meName() }, opp = { p: M.opp.pid, n: world() ? 'Joueurs Lichess' : M.opp.name };
      const g = { id: M.id, at: M.at, w: M.me === 'w' ? me : opp, b: M.me === 'w' ? opp : me, r };
      const key = { ai: 'botresults', lichess: 'liresults' }[M.kind] ?? 'results';
      // Les autres modes ne comptent ni dans les points ni dans les statistiques.
      if (!special()) store.set(key, [...store.get(key, []).filter(x => x.id !== M.id), g].slice(-2000));
      store.set('matches', [{ id: M.id, at: M.at, pgn: M.pgn, opp: M.opp.name + modeName(M.mode), me: M.me, r }, ...store.get('matches', []).filter(x => x.id !== M.id)].slice(0, 60));
    }
    save(); render();
    if (!$('match').hidden) finale(solo() && r !== 'd' ? 'win' : r === 'd' ? 'draw' : r === M.me ? 'win' : 'loss', solo() && r !== 'd' ? r : M.me, $('arenarow'));
  }

  /* ---------- Parties contre le monde entier, avec Lichess ---------- */

  let seeking = null;  // recherche en cours : { stop, at }
  let following = null; // partie suivie : { id, stop }
  let sayWorld = '';
  // Lichess n'ouvre qu'un flux d'événements par compte : un seul onglet l'écoute, et une recherche passe devant.
  const alone = (run, options) => navigator.locks ? navigator.locks.request('lichess', options, run) : run();
  const worldNote = t => { sayWorld = t; renderWorld(); };
  function stopSeek() { seeking?.stop.abort(); seeking = null; renderWorld(); }
  function unfollow() { following?.stop.abort(); following = null; }
  async function seek() {
    note('');
    if (active() && !solo()) return note('Terminez d’abord votre partie en cours.');
    if (seeking || !li.on) return;
    dare?.stop.abort();
    const s = seeking = { stop: new AbortController(), at: Date.now() };
    opponent = 'world'; sayWorld = '';
    store.set('lipace', $('wpace').value); store.set('lirated', $('wrated').checked);
    renderLobby();
    try {
      const id = await alone(() => li.seek({ pace: $('wpace').value, rated: $('wrated').checked }, s.stop.signal), { steal: true });
      if (seeking !== s) return;
      seeking = null; follow(id);
    } catch (err) {
      if (seeking !== s) return;
      s.stop.abort(); seeking = null; worldNote(err.name === 'AbortError' ? 'La recherche a été reprise dans un autre onglet.' : err.message); renderLobby();
    }
  }
  // Suit la partie jusqu'à sa fin, en rouvrant la liaison si elle est coupée.
  async function follow(id) {
    unfollow();
    const f = following = { id, stop: new AbortController() };
    while (following === f) {
      try { await li.follow(id, e => { if (following === f) hear(id, e); }, f.stop.signal); } catch (err) {
        if (following !== f) return;
        if (err.status === 401 || err.status === 404) { unfollow(); if (world() && active()) { M = null; save(); } worldNote(err.status === 404 ? 'Cette partie n’existe plus chez Lichess.' : err.message); render(); return; }
      }
      if (following !== f || (world() && M.id === id && M.result)) return;
      if (world() && M.id === id) { M.lost = true; render(); }
      await new Promise(r => setTimeout(r, 2500));
    }
  }
  function hear(id, e) {
    if (e.type === 'gameFull') {
      const me = e.white?.id === li.me?.id ? 'w' : 'b', o = me === 'w' ? e.black : e.white, mine = me === 'w' ? e.white : e.black;
      if (!world() || M.id !== id) begin({
        id, kind: 'lichess', me, at: e.createdAt, speed: e.speed, rated: e.rated, elo: mine?.rating,
        opp: { pid: 'lichess', who: o?.id, name: `${o?.title ? o.title + ' ' : ''}${o?.name ?? 'Anonyme'}`, elo: o?.rating }, time: e.clock ? { base: e.clock.initial, inc: e.clock.increment } : null,
      });
      M.lost = false; M.sending = false;
      if (M.opp.who && M.opp.flag === undefined) li.flag(M.opp.who).then(f => { if (world() && M.id === id) { M.opp.flag = flagCode(f); save(); renderPlayers(); } }, () => {});
      adopt(e.state);
    } else if (!world() || M.id !== id || !active()) return;
    else if (e.type === 'gameState') adopt(e);
    else if (e.type === 'opponentGone') { M.gone = e.gone && Number.isFinite(e.claimWinInSeconds) ? Date.now() + e.claimWinInSeconds * 1000 : null; clearTimeout(M.goneTimer); if (M.gone) M.goneTimer = setTimeout(render, M.gone - Date.now() + 100); render(); }
  }
  // Aligne l'échiquier et les pendules sur l'état donné par Lichess, qui fait foi.
  function adopt(state) {
    const c = new Chess(), moves = [];
    for (const raw of state.moves.split(' ').filter(Boolean)) { const uci = plainMove(raw, sq => c.get(sq)); c.move(uci); moves.push(uci); }
    // Mon coup vient de partir : un état plus ancien ne doit pas l'effacer.
    const early = M.sending && moves.length === M.moves.length - 1 && moves.every((m, i) => m === M.moves[i]);
    if (!early) {
      if (moves.length !== M.moves.length || moves.some((m, i) => m !== M.moves[i])) { M.moves = moves; M.chess = c; M.sure = false; M.gone = null; }
      if (M.time) M.clocks = { w: state.wtime, b: state.btime };
      M.tick = Date.now();
    }
    M.drawFrom = state.wdraw ? 'w' : state.bdraw ? 'b' : null;
    M.hurry = state.expiration ? Date.now() + state.expiration.millisToMove - state.expiration.idleMillis : null;
    const end = ending(state);
    if (!end) { if (!playPlanned()) { save(); render(); } return; }
    unfollow();
    if (end.aborted) { M = null; save(); opponent = 'world'; worldNote('La partie a été annulée avant de commencer.'); render(); return; }
    if (end.reason === 'agreed') end.reason = c.isThreefoldRepetition() ? 'repetition' : c.isDrawByFiftyMoves() ? 'fifty' : c.isInsufficientMaterial() ? 'material' : 'agreed';
    opponent = 'world';
    finish(end.r, end.reason); points();
  }
  async function sendMove(uci) {
    const id = M.id;
    const turn = M.sending = {};
    try { await li.act(id, `move/${uci}`); } catch (err) { if (world() && M.id === id && active()) { note(err.message); follow(id); } } finally { if (M?.id === id && M.sending === turn) M.sending = false; }
  }
  async function tell(what) { try { await li.act(M.id, what); } catch (err) { note(err.message); } }
  // Relit mes points chez Lichess ; après une partie, ils changent au bout d'un instant.
  async function points(pause = 2500) {
    const g = world() && M.result ? M : null;
    await new Promise(r => setTimeout(r, pause));
    if (!li.on) return;
    try {
      await li.refresh();
      // Points gagnés ou perdus, affichés avec le résultat.
      const now = li.me[g?.speed]?.elo;
      if (g?.rated && g.elo && now && M === g) { M.gain = now - M.elo; M.now = now; render(); }
    } catch (err) { if (!li.on) sayWorld = err.message; }
    renderWorld(); loadTeam(true); ranked?.();
  }
  function renderWorld() {
    const box = $('worldbox'), me = li.me;
    box.hidden = opponent !== 'world';
    $('woffline').hidden = !online; $('wlogin').hidden = online || li.on; $('wready').hidden = online || !li.on;
    $('wmsg').textContent = sayWorld; $('wmsg').hidden = !sayWorld;
    $('wform').hidden = Boolean(seeking || dare); $('mwait').hidden = !dare; $('mwaittext').textContent = dare ? `Défi envoyé à ${dare.name}, en attente de sa réponse…` : ''; $('wseek').hidden = !seeking;
    renderTeam(); loadTeam(); renderMates(); listen();
    if (!li.on) return;
    $('wname').textContent = me.name;
    const SPEED = { rapid: 'Rapide', classical: 'Longue' }, cards = ['rapid', 'classical'].map(k => `<div><dt>${SPEED[k]}</dt><dd>${me[k] ? `${me[k].elo}${me[k].sure ? '' : ' ?'}` : '–'}</dd><small>${me[k] ? `${me[k].games} partie${me[k].games > 1 ? 's' : ''}` : 'pas encore jouée'}</small></div>`);
    $('wpoints').innerHTML = cards.join('');
    $('wbetter').textContent = me.rapid?.sure ? '' : me.rapid || me.classical ? 'Le « ? » veut dire que votre niveau n’est pas encore sûr : il se précise en jouant.' : 'Jouez une partie classée pour obtenir vos points.';
  }
  // Classement des joueurs de PabChess : les membres de l'équipe « pabchess » chez Lichess, avec leurs points.
  let team = null, teamAt = 0; // team : null tant qu'il n'est pas lu, false si l'équipe n'existe pas
  async function loadTeam(force, home) {
    if (online || (opponent !== 'world' && !home) || (!force && Date.now() - teamAt < 120000)) return;
    teamAt = Date.now();
    try { team = await li.team(); } catch { team ??= []; $('wplace').textContent = 'Le classement ne répond pas pour le moment.'; $('wteam').hidden = false; return; }
    renderTeam(); ranked?.();
  }
  function renderTeam() {
    $('wteam').hidden = online || !team;
    if (!team) return;
    const at = team.findIndex(p => p.id === li.me?.id), ranked = team.filter(p => p.elo).length;
    $('wjoin').hidden = at >= 0 || !li.on;
    $('wplace').textContent = at < 0 ? (li.on ? 'Dernière étape : touchez « Rejoindre » sur la page qui s’ouvre, puis revenez ici. À faire une seule fois.' : 'Connectez-vous pour y participer.')
      : team[at].elo ? `Vous êtes ${at + 1}${at ? 'e' : 'er'} sur ${ranked}.` : 'Vous êtes inscrit. Jouez une partie rapide classée pour obtenir votre place.';
    $('wrank').innerHTML = team.length ? table(['', 'Joueur', 'Elo', 'Parties', ''], team.map((p, i) => [p, i]).filter(([, i]) => i < 50 || i === at).map(([p, i]) => `<tr${i === at ? ' class="me"' : ''}><td><span class="medal m${p.elo ? i + 1 : 0}">${p.elo ? i + 1 : '–'}</span></td><th>${flagHtml(p.flag)}${esc(p.name)}</th><td><b>${p.elo ? `${p.elo}${p.sure ? '' : ' ?'}` : '–'}</b></td><td>${p.games}</td><td>${addHtml(p)}</td></tr>`)) : '';
  }
  // Au retour de la page d'inscription, la liste est relue.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && team && li.on && !team.some(p => p.id === li.me.id)) loadTeam(true); });

  /* ---------- Amis du jeu en ligne ---------- */
  // Mes amis, gardés sur cet appareil : [{ id, name, elo, sure, flag }].
  const mates = () => store.get('mates', []), isMate = id => mates().some(f => f.id === id);
  let here = new Map(), hereAt = 0, cardsAt = 0;
  const addHtml = p => p.id === li.me?.id || !li.on ? '' : isMate(p.id) ? '<span class="ismate" title="Dans vos amis">✓</span>' : `<button type="button" class="plus" data-add="${esc(p.id)}" aria-label="Ajouter ${esc(p.name)} en ami" title="Ajouter en ami">+</button>`;
  const STATE = { online: 'en ligne', playing: 'en partie' };
  function matesHtml() {
    const order = { online: 0, playing: 1 }, rank = f => order[here.get(f.id)] ?? 2;
    return [...mates()].sort((a, b) => rank(a) - rank(b) || b.elo - a.elo).map(f => {
      const s = here.get(f.id), guest = Array.isArray(team) && !team.some(p => p.id === f.id);
      return `<li><i class="lamp ${s ?? ''}"></i><span><b>${flagHtml(f.flag)}${esc(f.name)}</b><small>${f.elo ? `Elo ${f.elo}${f.sure ? '' : ' ?'}, ` : ''}${STATE[s] ?? 'hors ligne'}${guest ? ', pas dans le classement' : ''}</small></span><button type="button" data-dare="${esc(f.id)}"${dare || active() && !solo() ? ' disabled' : ''}>Défier</button><button type="button" class="x" data-unmate="${esc(f.id)}" aria-label="Retirer ${esc(f.name)}">✕</button></li>`;
    }).join('');
  }
  function renderMates() {
    $('matelist').innerHTML = matesHtml(); $('matenone').hidden = mates().length > 0;
    $('matenames').innerHTML = (team || []).filter(p => p.id !== li.me?.id && !isMate(p.id)).map(p => `<option value="${esc(p.name)}">`).join('');
    ranked?.();
  }
  const keepMate = p => store.set('mates', [{ id: p.id, name: p.name, elo: p.elo, sure: p.sure, flag: p.flag }, ...mates().filter(f => f.id !== p.id)].slice(0, 100));
  async function addMate(text) {
    const id = cleanName(text);
    if (!id) return sayMate('Ce nom n’est pas valable.');
    if (id === li.me?.id) return sayMate('C’est votre propre nom.');
    if (isMate(id)) return sayMate('Ce joueur est déjà dans vos amis.');
    try {
      const p = (team || []).find(x => x.id === id) ?? (await li.users([id]))[0];
      if (!p) return sayMate('Aucun joueur ne porte ce nom.');
      keepMate(p); sayMate(`${p.name} est dans vos amis.`); $('matename').value = '';
      renderTeam(); renderMates(); loadMates(true);
    } catch (err) { sayMate(err.message); }
  }
  const sayMate = t => { $('matemsg').textContent = t; };
  // Relit qui est connecté (toutes les 30 s au plus) et les points (toutes les 5 min).
  async function loadMates(force) {
    const ids = mates().map(f => f.id), now = Date.now();
    if (online || !li.on || !ids.length || document.hidden || (!force && now - hereAt < 28000)) return;
    hereAt = now;
    try {
      here = await li.status(ids);
      if (now - cardsAt > 300000) { cardsAt = now; const cards = new Map((await li.users(ids)).map(p => [p.id, p])); store.set('mates', mates().map(f => cards.has(f.id) ? { ...f, ...cards.get(f.id), games: undefined } : f)); }
    } catch { return; }
    renderMates();
  }
  setInterval(() => { if ($('matelist').offsetParent || $('elobox').offsetParent) loadMates(); }, 5000);
  // Boutons des listes, ici et sur l'accueil.
  function mateClick(e) {
    const d = e.target.closest('button')?.dataset;
    if (d?.add) addMate(d.add);
    else if (d?.unmate) { store.set('mates', mates().filter(f => f.id !== d.unmate)); sayMate(''); renderTeam(); renderMates(); }
    else if (d?.dare) challengeMate(mates().find(f => f.id === d.dare));
  }
  let dare = null; // défi envoyé : { id, name, stop }
  async function challengeMate(f) {
    if (!f || !li.on || dare) return;
    if (active() && !solo()) return note('Terminez d’abord votre partie en cours.');
    stopSeek();
    const d = dare = { ...f, stop: new AbortController() };
    opponent = 'world'; sayWorld = ''; showPage('play'); render();
    try {
      const id = await li.challenge(f.name, { pace: $('wpace').value, rated: $('wrated').checked }, d.stop.signal);
      if (dare !== d) return;
      dare = null; follow(id);
    } catch (err) {
      if (dare !== d) return;
      dare = null; worldNote(err.name === 'AbortError' ? '' : err.message);
    }
    renderLobby();
  }
  // Défis reçus, tant que PabChess est ouvert et qu'aucune partie en ligne n'est en cours.
  let ear = null;
  function listen() {
    const want = !online && li.on && !seeking && !(world() && active());
    if (want === Boolean(ear)) return;
    if (!want) { ear.abort(); ear = null; if (offer?.li) closeOffer(); return; }
    const mine = ear = new AbortController();
    (async () => {
      while (ear === mine) {
        const turn = new AbortController(), quit = () => turn.abort();
        mine.signal.addEventListener('abort', quit);
        try { await alone(() => li.hear(heard, turn.signal), { signal: mine.signal }); } catch (err) { if (err.status === 401 && ear === mine) { ear = null; return renderLobby(); } }
        turn.abort(); mine.signal.removeEventListener('abort', quit);
        await new Promise(r => setTimeout(r, 5000));
      }
    })();
  }
  function heard(e) {
    if ((e.type === 'challengeCanceled' || e.type === 'challengeDeclined') && offer?.li === e.challenge?.id) return closeOffer();
    const c = readChallenge(e, li.me?.id);
    if (!c || offer || (active() && !solo())) return;
    openOffer({ li: c.id, name: c.name, color: c.color, info: `${c.time}, partie ${c.rated ? 'classée' : 'amicale'}${c.elo ? `, Elo ${c.elo}` : ''}` });
  }
  async function takeChallenge(id, yes) {
    try { await li.reply(id, yes); if (!yes) return; dare?.stop.abort(); dare = null; stopSeek(); opponent = 'world'; follow(id); } catch (err) { if (yes) { opponent = 'world'; showPage('play'); worldNote(err.status === 404 ? 'Ce défi n’est plus disponible.' : err.message); render(); } }
  }
  setInterval(() => { if (seeking) { const s = Math.floor((Date.now() - seeking.at) / 1000); $('wwait').textContent = `Recherche d’un adversaire… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; } }, 500);

  /* ---------- Liaison avec l'adversaire ---------- */

  const net = new Net({
    status(state, message) { $('netmsg').textContent = state === 'on' ? 'Connecté : vos amis peuvent vous défier.' : message; renderLobby(); if (state === 'on' && M?.lost) resume(); if (state === 'on') join(); else if (joining) sayInvite(message); },
    close(conn) {
      if (offer?.conn === conn) closeOffer();
      if (ask?.conn === conn) { const a = ask; endAsk(); note(`${a.name || 'Ce joueur'} n’est plus connecté.`); }
      if (active() && M.conn === conn) { M.lost = true; render(); resume(); }
    },
    data: receive,
  }, store.get('broker', undefined));
  const goOnline = () => { store.set('netplay', true); net.start(code); };
  const hello = () => ({ name: myName(), pid, code, flag: myFlag() });
  const shareResults = conn => { const all = results().slice(-400); for (let i = 0; i < all.length; i += 30) send(conn, { t: 'results', list: all.slice(i, i + 30) }); };
  const who = d => typeof d.pid === 'string' && /^[\w-]{8,40}$/.test(d.pid) && d.pid !== pid && typeof d.name === 'string' && d.name.trim() && isCode(d.code)
    ? { pid: d.pid, name: d.name.trim().slice(0, 25), code: d.code, flag: flagCode(d.flag) } : null;
  const befriend = p => store.set('friends', [p, ...friends().filter(f => f.pid !== p.pid && f.code !== p.code)].slice(0, 50));

  let resuming = false;
  async function resume() {
    if (resuming) return;
    resuming = true;
    while (active() && M.kind === 'friend' && M.lost) {
      try {
        const conn = await net.connect(M.opp.code);
        if (active() && M.lost) send(conn, { t: 'resume', id: M.id, pid, moves: M.moves });
      } catch { /* l'adversaire n'est pas revenu */ }
      await new Promise(r => setTimeout(r, 5000));
    }
    resuming = false;
  }
  // Rejoue les coups que l'adversaire a joués pendant la coupure.
  function catchUp(moves) {
    if (!Array.isArray(moves) || !active() || !M.moves.every((m, i) => moves[i] === undefined || moves[i] === m)) return;
    for (const uci of moves.slice(M.moves.length, M.moves.length + 1)) if (M.chess.turn() !== M.me) { runClock(); apply(String(uci)); }
    after();
  }

  function receive(conn, d) {
    const mine = M?.kind === 'friend' && d.id === M.id;
    switch (d.t) {
      case 'results': { const before = results(), all = mergeResults(before, d.list, pid); if (all.length !== before.length) { store.set('results', all); renderStats(); } break; }
      case 'challenge': {
        const p = who(d);
        if (!p || !(d.time in TIMES) || !['w', 'b', 'r'].includes(d.color)) return;
        if ((active() && !solo()) || offer || ask) return void send(conn, { t: 'busy' });
        openOffer({ conn, ...p, time: d.time, color: d.color, mode: hasMode(d.mode, 'friend') ? d.mode : 'classique' });
        break;
      }
      case 'cancel': if (offer?.conn === conn) closeOffer(); break;
      case 'busy': case 'refuse':
        if (ask?.conn === conn) { const a = ask; endAsk(); note(d.t === 'busy' ? `${a.name || 'Ce joueur'} est déjà en partie.` : `${a.name || 'Ce joueur'} a refusé la partie.`); }
        break;
      case 'accept': {
        const p = who(d);
        if (ask?.conn !== conn || !p || typeof d.id !== 'string' || d.id.length > 40) return;
        // Un ancien PabChess ne connaît pas les modes : il répond sans, et la partie est classique.
        const gm = d.mode === ask.mode ? d.mode : 'classique';
        if (!goodSeed(gm, d.seed ?? 0)) return;
        const a = ask; endAsk(); befriend(p); shareResults(conn);
        // L'accord ne peut pas changer la couleur que j'ai demandée.
        begin({ id: d.id, kind: 'friend', me: a.color === 'r' ? (d.white ? 'w' : 'b') : a.color, opp: p, time: parseTime(a.time), timeKey: a.time, mode: gm, seed: d.seed ?? 0, conn });
        if (gm !== a.mode) note(`${p.name} n’a pas la dernière version de PabChess : la partie est classique.`);
        break;
      }
      case 'resume':
        if (!mine || d.pid !== M.opp.pid) return void send(conn, { t: 'gone', id: d.id });
        M.conn = conn; conn.match = M.id; M.lost = false;
        send(conn, { t: 'sync', id: M.id, moves: M.moves });
        if (M.result) return void send(conn, { t: 'end', id: M.id, ...M.result });
        catchUp(d.moves);
        break;
      case 'sync': if (mine) { M.conn = conn; conn.match = M.id; M.lost = false; catchUp(d.moves); } break;
      case 'gone': if (mine && active() && M.lost) { M.lost = false; M = null; save(); render(); note('La partie n’existe plus chez votre adversaire : elle est annulée.'); } break;
    }
    // Après une coupure, chacun peut avoir rétabli sa propre liaison : toutes celles de la partie comptent.
    if (!mine || !active() || conn.match !== M.id) return;
    M.conn = conn;
    const opp = other(M.me);
    switch (d.t) {
      case 'move':
        if (d.n !== M.moves.length || M.chess.turn() !== opp || typeof d.uci !== 'string') return;
        runClock();
        if (M.clocks && Number.isFinite(d.ms)) { const inc = M.moves.length > 1 ? M.time.inc : 0; M.clocks[opp] = Math.max(0, Math.min(d.ms - inc, M.time.base + M.moves.length * M.time.inc)); }
        if (apply(d.uci)) after();
        break;
      case 'resign': finish(M.me, 'resign'); break;
      case 'flag': finish(bareKing(M.me) ? 'd' : M.me, 'time'); break;
      case 'draw': M.drawFrom = opp; render(); break;
      case 'drawno': M.drawFrom = null; render(); note(`${M.opp.name} refuse la nulle.`); break;
      // Fin annoncée par l'adversaire : il peut perdre, accepter ma nulle, ou m'avoir battu au temps pendant une coupure.
      case 'end':
        if (Object.hasOwn(REASON, d.reason) && (d.r === M.me || (d.r === 'd' && d.reason === 'agreed' && M.drawFrom === M.me) || (d.reason === 'time' && M.clocks && [opp, 'd'].includes(d.r)))) finish(d.r, d.reason);
        break;
    }
  }

  /* ---------- Demandes de partie ---------- */

  async function challenge(to, name, time, color, absent, gm = 'classique') {
    note('');
    if (active() && !solo()) return note('Terminez d’abord votre partie en cours.');
    if (!isCode(to)) return note('Ce code n’est pas valide : il contient 8 lettres ou chiffres.');
    if (to === code) return note('C’est votre propre code. Entrez celui de votre ami.');
    if (ask) return;
    const a = ask = { code: to, name, time, color, mode: gm };
    renderLobby();
    try {
      const conn = await net.connect(to);
      if (ask !== a) return conn.close();
      a.conn = conn;
      send(conn, { t: 'challenge', ...hello(), time, color, mode: gm });
      a.timer = setTimeout(() => { if (ask === a) { send(conn, { t: 'cancel' }); endAsk(); note('Pas de réponse à votre demande.'); } }, 60000);
      renderLobby();
    } catch (err) {
      if (ask !== a) return;
      endAsk();
      if (absent && err.absent) return absent();
      if (absent) { joining = false; sayInvite(''); renderLobby(); }
      note(err.absent ? `${name || 'Ce joueur'} n’est pas connecté. Demandez-lui d’ouvrir PabChess, puis réessayez.` : err.message);
    }
  }
  /* ---------- Invitation par lien ---------- */

  let invite = online ? null : readInvite(location.hash, TIMES), joining = false, again = null;
  const sayInvite = t => { $('invmsg').textContent = t; };
  function dropInvite() {
    clearTimeout(again); invite = null; joining = false;
    if (/[#&]ami=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }
  function showInvite() {
    if (!invite) return;
    if (invite.code === code) { dropInvite(); opponent = 'friend'; note('C’est votre propre lien : envoyez-le à un ami.'); return; }
    opponent = 'friend';
    $('invfrom').textContent = `${invite.name} vous invite à jouer`;
    $('invinfo').textContent = `${TIMES[invite.time]}${modeName(invite.mode)}, ${{ w: 'vous aurez les Noirs', b: 'vous aurez les Blancs', r: 'couleurs au hasard' }[invite.color]}.`;
    $('invname').value = myName() === 'Moi' ? '' : myName();
    $('invlinkbox').hidden = Boolean(store.get('user', ''));
  }
  // Rejoindre : si celui qui invite n'est pas encore là, on réessaie tout seul.
  function join() {
    clearTimeout(again);
    if (!invite || !joining || ask || active()) return;
    if (net.state !== 'on') { sayInvite('Connexion…'); return; }
    sayInvite(`Recherche de ${invite.name}…`);
    challenge(invite.code, invite.name, invite.time, invite.color === 'r' ? 'r' : other(invite.color), () => {
      if (!joining) return;
      sayInvite(`${invite.name} n’a pas encore ouvert PabChess. Gardez cette page ouverte, nouvel essai dans un instant…`);
      again = setTimeout(join, 5000);
    }, invite.mode);
  }
  $('invited').onsubmit = async e => {
    e.preventDefault();
    const name = $('invname').value.trim();
    if (!name || joining) return;
    note('');
    if (active()) return sayInvite('Terminez d’abord votre partie en cours.');
    let shown = name;
    if ($('invlink').checked && !$('invlinkbox').hidden) {
      $('invgo').disabled = true; sayInvite('Recherche de votre compte chess.com…');
      try { shown = await identify(name); } catch (err) { sayInvite(err.message); return; } finally { $('invgo').disabled = false; }
    }
    store.set('name', shown.slice(0, 25)); joining = true;
    goOnline(); renderLobby(); join();
  };
  $('invno').onclick = () => { dropInvite(); if (ask) { if (ask.conn) send(ask.conn, { t: 'cancel' }); endAsk(); } render(); };
  $('invite').onclick = async () => {
    const url = inviteLink({ code, name: myName(), time: $('ltime').value, color: $('lcolor').value, mode: mode() });
    $('invurl').hidden = false; $('invurl').value = url;
    let text = 'Lien copié';
    try {
      if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: 'PabChess', text: `${myName()} vous invite à jouer aux échecs`, url }); text = 'Lien envoyé'; }
      else await navigator.clipboard.writeText(url);
    } catch { $('invurl').select(); text = 'Copiez le lien ci-dessous'; }
    $('invite').textContent = text;
    setTimeout(() => { $('invite').textContent = 'Copier le lien d’invitation'; }, 2500);
  };

  function endAsk() { clearTimeout(ask?.timer); if (ask?.conn && joining) { joining = false; sayInvite(''); } ask = null; renderLobby(); }
  const title = document.title;
  function openOffer(o) {
    offer = o;
    o.timer = setTimeout(() => answer(false), 60000);
    $('offertext').innerHTML = `<b>${esc(o.name)}</b> vous défie`;
    $('offerinfo').textContent = `${o.info ?? TIMES[o.time] + modeName(o.mode)}, ${{ w: 'vous jouez les Noirs', b: 'vous jouez les Blancs', r: 'couleurs au hasard' }[o.color]}`;
    $('offer').showPopover();
    document.title = `♟ ${o.name} vous défie`;
  }
  function closeOffer() { clearTimeout(offer?.timer); offer = null; $('offer').hidePopover(); document.title = title; }
  function answer(yes) {
    const o = offer;
    if (!o) return;
    closeOffer();
    if (o.li) return void takeChallenge(o.li, yes);
    if (!yes) return void send(o.conn, { t: 'refuse' });
    const white = o.color === 'r' ? Math.random() < 0.5 : o.color === 'w', id = crypto.randomUUID(), n = draw(o.mode);
    if (!send(o.conn, { t: 'accept', ...hello(), id, white, mode: o.mode, seed: n })) return;
    befriend({ pid: o.pid, name: o.name, code: o.code, flag: o.flag }); shareResults(o.conn);
    begin({ id, kind: 'friend', me: white ? 'b' : 'w', opp: { pid: o.pid, name: o.name, code: o.code, flag: o.flag }, time: parseTime(o.time), timeKey: o.time, mode: o.mode, seed: n, conn: o.conn });
  }
  $('offeryes').onclick = () => answer(true);
  $('offerno').onclick = () => answer(false);

  /* ---------- Affichage ---------- */

  const note = t => { $('mnote').textContent = t; };
  const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  let caps = captures(new Chess());
  // Pièces prises, groupées par sorte, et avance en points.
  const capsHtml = (c, { taken, lead }) => taken.length || lead ? `<span class="caps" data-board="${$('arena').dataset.board}" role="img" aria-label="${taken.length} pièce${taken.length > 1 ? 's' : ''} prise${taken.length > 1 ? 's' : ''}${lead ? `, avance de ${lead}` : ''}" title="${taken.length} pièce${taken.length > 1 ? 's' : ''} prise${taken.length > 1 ? 's' : ''}">${taken.map((t, i) => `<i class="pc ${other(c)}${t}${i && taken[i - 1] !== t ? ' new' : ''}"></i>`).join('')}${lead ? `<em>+${lead}</em>` : ''}</span>` : '';
  function renderPlayers() {
    const row = c => {
      const name = solo() ? (c === 'w' ? 'Blancs' : 'Noirs') : M ? (c === M.me ? meName() : M.opp.name) : c === 'w' ? myName() : 'Adversaire';
      const on = active() && M.chess.turn() === c;
      const flag = solo() ? '' : flagHtml(c === (M?.me ?? 'w') ? myFlag() : M?.opp.flag);
      return `<span class="chip ${c}"></span>${flag}<b>${esc(name)}</b>${world() && (c === M.me ? M.elo : M.opp.elo) ? `<small>${c === M.me ? M.elo : M.opp.elo}</small>` : ''}${M ? capsHtml(c, caps[c]) : ''}${M?.clocks ? `<time class="${on ? 'on' : ''}${M.clocks[c] < 20000 ? ' low' : ''}">${clock(M.clocks[c])}</time>` : on ? '<time class="on">Au trait</time>' : ''}`;
    };
    const c = board.flipped ? 'w' : 'b';
    for (const [id, x] of [['mtop', c], ['mbottom', other(c)]]) { const h = row(x); if ($(id).dataset.h !== h) $(id).innerHTML = $(id).dataset.h = h; }
  }
  const btn = (act, text, cls = '') => `<button data-act="${act}" class="${cls}">${text}</button>`;
  function render() {
    const c = M?.chess ?? new Chess(startFen(mode(), seed)), at = seen(), v = at === null ? c : chessOf(M.moves.slice(0, at), M.start), m = v.history({ verbose: true }).at(-1), last = M?.moves.length ?? 0;
    caps = captures(v);
    $('mfirst').disabled = $('mprev').disabled = !last || at === 0; $('mnext').disabled = $('mlast').disabled = at === null;
    $('mlook').hidden = at === null; $('mlook').textContent = at === null ? '' : `${at ? `Coup ${at} sur ${last}` : 'Position de départ'} : revenir à la partie`;
    const planning = mayPlan(), pre = planning ? { color: M.me, list: M.pre ??= [], cancel: unplan } : undefined;
    board.show({ fen: pre?.list.length ? preview(v.fen(), pre.list, M.me) : v.fen(), from: m?.from, to: m?.to, live: mayMove() || planning, animate: !still(), keep: true, pre });
    renderPlayers();
    $('mcard').hidden = !M;
    if (M) {
      const mine = c.turn() === M.me, r = M.result;
      $('mstate').textContent = r ? (r.r === 'd' ? 'Partie nulle' : r.r === M.me ? 'Vous avez gagné !' : 'Vous avez perdu')
        : M.lost ? (world() ? 'Connexion coupée' : 'Adversaire déconnecté') : mine ? 'À vous de jouer' : `${M.opp.name} réfléchit…`;
      $('mtext').textContent = r ? REASON[r.reason][0].toUpperCase() + REASON[r.reason].slice(1) + '.' + (M.now ? ` Votre Elo : ${M.now} (${M.gain > 0 ? '+' : M.gain < 0 ? '−' : '='}${M.gain ? Math.abs(M.gain) : ''}).` : '')
        : M.lost ? 'Reconnexion en cours. La partie reprendra toute seule.'
        : M.drawFrom === other(M.me) ? `${M.opp.name} propose la nulle.` : M.drawFrom ? 'Nulle proposée.' : c.isCheck() ? 'Échec !' : M.gone ? `${M.opp.name} a quitté la partie.` : world() && M.hurry && mine && M.moves.length < 2 ? 'Jouez vite votre premier coup, sinon la partie sera annulée.' : '';
      if (M.mode === 'echecs3') $('mtext').textContent += (n => ` Échecs donnés : Blancs ${n.w}, Noirs ${n.b}.`)(checksBy(c));
      else if (special() && !$('mtext').textContent) $('mtext').textContent = `${MODES[M.mode].name}. ${MODES[M.mode].text}`;
      $('mcard').className = r ? (r.r === 'd' ? 'draw' : r.r === M.me ? 'win' : 'loss') : '';
      $('mbuttons').innerHTML = r ? (M.pgn ? btn('analyse', 'Analyser la partie', 'primary') : '') + (world() && M.opp.who && !isMate(M.opp.who) ? btn('mate', 'Ajouter en ami') : '') + btn('again', world() ? 'Autre adversaire' : 'Revanche') + btn('leave', 'Nouvelle partie')
        : M.drawFrom === other(M.me) ? btn('drawyes', 'Accepter la nulle', 'primary') + btn('drawno', 'Refuser')
        : (M.sure ? btn('resign', 'Confirmer l’abandon', 'primary') + btn('unsure', 'Continuer') : btn('sure', M.moves.length < 2 ? 'Annuler la partie' : 'Abandonner'))
          + (M.gone && Date.now() >= M.gone ? btn('claim', 'Réclamer la victoire', 'primary') : '') + (['friend', 'lichess'].includes(M.kind) && !M.lost && !M.drawFrom && M.moves.length > 1 ? btn('draw', 'Proposer la nulle') : '')
          + (M.lost && !world() ? btn('drop', 'Quitter sans résultat') : '') + (pre?.list.length ? btn('unplan', pre.list.length > 1 ? `Annuler les ${pre.list.length} coups prévus` : 'Annuler le coup prévu') : '');
      if (solo()) {
        $('mstate').textContent = !r ? `Aux ${c.turn() === 'w' ? 'Blancs' : 'Noirs'} de jouer` : r.r === 'd' ? 'Partie nulle' : `Les ${r.r === 'w' ? 'Blancs' : 'Noirs'} gagnent !`;
        $('mcard').className = r ? (r.r === 'd' ? 'draw' : 'win') : '';
        $('mbuttons').innerHTML = (M.moves.length ? btn('undo', 'Annuler le coup') + btn('analyse', 'Analyser la partie', 'primary') + btn('restart', 'Recommencer') : '') + btn('leave', 'Quitter');
      }
      const san = c.history().map(sanFr);
      $('mmoves').innerHTML = san.map((s, i) => `${i % 2 ? '' : `<i>${i / 2 + 1}.</i>`}<button type="button" data-ply="${i + 1}"${i + 1 === (at ?? last) ? ' aria-current="true"' : ''}>${esc(s)}</button>`).join(' ');
      const now = $('mmoves').querySelector('[aria-current]');
      if (at === null) $('mmoves').scrollTop = 1e6; else if (now) $('mmoves').scrollTop = now.offsetTop - $('mmoves').offsetTop - 50;
    }
    renderLobby(); renderStats(); changed();
  }
  function renderLobby() {
    $('lobby').hidden = active();
    $('toai').setAttribute('aria-pressed', opponent === 'ai'); $('tofriend').setAttribute('aria-pressed', opponent === 'friend'); $('tosolo').setAttribute('aria-pressed', opponent === 'solo'); $('toworld').setAttribute('aria-pressed', opponent === 'world'); renderWorld(); $('solobox').hidden = opponent !== 'solo';
    $('aiform').hidden = opponent !== 'ai'; $('friendbox').hidden = opponent !== 'friend';
    const on = net.state !== 'off';
    $('modebox').hidden = opponent === 'world' || (opponent === 'friend' && (online || Boolean(invite) || Boolean(ask)));
    for (const b of $('modes').children) { b.hidden = !hasMode(b.dataset.mode, opponent); b.setAttribute('aria-pressed', b.dataset.mode === mode()); }
    $('modeinfo').textContent = MODES[mode()].text + (mode() === 'classique' ? '' : ' Ces parties ne comptent pas dans le classement.');
    $('offline').hidden = !online; $('connect').hidden = online || on || Boolean(invite); $('connected').hidden = online || !on || Boolean(invite);
    $('invited').hidden = !invite; $('invgo').hidden = $('invname').disabled = joining; $('invno').textContent = joining ? 'Annuler' : 'Non merci';
    $('invitebox').hidden = Boolean(ask) || net.state !== 'on';
    if (invite && ask?.conn) sayInvite(`Demande envoyée à ${invite.name}, en attente de sa réponse…`);
    $('friendform').hidden = Boolean(ask) || net.state !== 'on'; $('waiting').hidden = !ask;
    $('waittext').textContent = ask?.conn ? `Demande envoyée${ask.name ? ` à ${ask.name}` : ''}, en attente de sa réponse…` : 'Recherche du joueur…';
    $('friendlist').innerHTML = friends().map(f => `<li><span><b>${flagHtml(f.flag)}${esc(f.name)}</b><small>${showCode(f.code)}</small></span><button type="button" data-code="${f.code}">Défier</button><button type="button" class="x" data-forget="${f.code}" aria-label="Retirer ${esc(f.name)}">✕</button></li>`).join('');
    $('friendsbox').hidden = !friends().length || Boolean(ask) || net.state !== 'on';
  }
  const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  function renderStats() {
    const vs = [...versus(results(), pid), ...versus(store.get('liresults', []), pid), ...versus(store.get('botresults', []), pid)];
    const sum = k => vs.reduce((s, x) => s + x[k], 0), n = sum('wins') + sum('draws') + sum('losses');
    $('statsbox').hidden = !n;
    $('stats').innerHTML = n ? `<div id="bar3" role="img" aria-label="${sum('wins')} victoires, ${sum('draws')} nulles, ${sum('losses')} défaites">${[['wins', 'w'], ['draws', 'd'], ['losses', 'l']].map(([k, c]) => sum(k) ? `<i class="${c}" style="flex:${sum(k)}"></i>` : '').join('')}</div>
      <p class="keys"><span><i class="key" style="--k:var(--best)"></i>${sum('wins')} gagnées</span><span><i class="key" style="--k:#8b879c"></i>${sum('draws')} nulles</span><span><i class="key" style="--k:var(--miss)"></i>${sum('losses')} perdues</span></p>`
      + table(['Adversaire', 'G', 'N', 'P', 'Score'], vs.map(x => `<tr><th>${esc(x.n)}</th><td>${x.wins}</td><td>${x.draws}</td><td>${x.losses}</td><td>${Math.round(100 * (x.wins + x.draws / 2) / (x.wins + x.draws + x.losses))} %</td></tr>`)) : '';
    const rank = ranking(results());
    $('rankbox').hidden = !rank.length;
    $('rank').innerHTML = table(['', 'Joueur', 'Points', 'Parties'], rank.slice(0, 50).map((p, i) => `<tr${p.p === pid ? ' class="me"' : ''}><td><span class="medal m${i + 1}">${i + 1}</span></td><th>${esc(p.p === pid ? myName() : p.n)}</th><td><b>${Math.round(p.elo)}</b></td><td>${p.games}</td></tr>`));
    const past = store.get('matches', []);
    $('pastbox').hidden = !past.length;
    $('past').innerHTML = past.slice(0, 10).map((g, i) => `<li><button data-i="${i}"><span class="chip ${g.me}"></span><span>${esc(g.opp)}</span><span>${g.r === 'd' ? 'Nulle' : g.r === g.me ? 'Gagnée' : 'Perdue'}</span><em>${new Date(g.at).toLocaleDateString('fr-FR')}</em></button></li>`).join('');
  }

  /* ---------- Commandes ---------- */

  const step = d => goto((seen() ?? M?.moves.length ?? 0) + d);
  $('mfirst').onclick = () => goto(0); $('mprev').onclick = () => step(-1); $('mnext').onclick = () => step(1); $('mlast').onclick = $('mlook').onclick = () => goto(Infinity);
  $('mmoves').onclick = e => { const b = e.target.closest('button'); if (b) goto(+b.dataset.ply); };
  addEventListener('keydown', e => {
    if (!M || $('match').hidden || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea')) return;
    const k = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Home: () => goto(0), End: () => goto(Infinity) }[e.key];
    if (k) { e.preventDefault(); k(); }
  });

  $('modes').innerHTML = Object.entries(MODES).map(([k, m]) => `<button type="button" data-mode="${k}">${m.name}</button>`).join('');
  $('modes').onclick = e => { const b = e.target.closest('button'); if (!b) return; wanted = b.dataset.mode; seed = draw(wanted); if (!M) board.view = null; render(); };
  const startBot = (level, color, gm = 'classique', n = draw(gm), me = color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color) => begin({ id: crypto.randomUUID(), kind: 'ai', level, mode: gm, seed: gm === 'avantage' ? +(me === 'w') : n, me, opp: { pid: 'ordi-' + level, name: `Ordinateur (${BOTS[level].name})` }, time: null });
  $('ailevel').innerHTML = BOTS.map((b, i) => `<option value="${i}"${i === store.get('bot', 1) ? ' selected' : ''}>${b.name}</option>`).join('');
  $('ltime').innerHTML = $('ftime').innerHTML = Object.entries(TIMES).map(([k, t]) => `<option value="${k}"${k === '600+0' ? ' selected' : ''}>${t}</option>`).join('');
  $('aiform').onsubmit = e => { e.preventDefault(); note(''); store.set('bot', +$('ailevel').value); startBot(+$('ailevel').value, $('aicolor').value, mode(), seed); };
  const startSolo = (gm = 'classique', n = draw(gm)) => begin({ id: crypto.randomUUID(), kind: 'solo', mode: gm, seed: n, me: 'w', opp: { pid: 'seul', name: 'Noirs' }, time: null });
  $('startsolo').onclick = () => { note(''); startSolo(mode(), seed); };
  $('toworld').onclick = () => { opponent = 'world'; note(''); render(); };
  $('wpace').innerHTML = Object.entries(PACES).map(([k, t]) => `<option value="${k}"${k === store.get('lipace', '10+0') ? ' selected' : ''}>${t}</option>`).join('');
  $('wrated').checked = store.get('lirated', true);
  $('wform').onsubmit = e => { e.preventDefault(); seek(); };
  $('wcancel').onclick = () => { stopSeek(); renderLobby(); };
  $('wconnect').onclick = async () => {
    $('wconnect').disabled = true; worldNote('');
    try { if (await li.login()) points(0); } catch (err) { worldNote(err.message); } finally { $('wconnect').disabled = false; renderLobby(); }
  };
  $('wout').onclick = async () => { if (active() && world()) return; stopSeek(); dare?.stop.abort(); dare = null; try { await li.logout(); worldNote(''); } catch { worldNote('Déconnecté ici. Lichess n’a pas répondu : vous pouvez aussi retirer l’accès de PabChess dans vos réglages Lichess.'); } renderLobby(); };
  $('matelist').onclick = $('wrank').onclick = mateClick;
  $('mateform').onsubmit = e => { e.preventDefault(); addMate($('matename').value); };
  $('matename').oninput = () => sayMate('');
  $('mcancel').onclick = () => { dare?.stop.abort(); dare = null; renderLobby(); };
  $('tosolo').onclick = () => { opponent = 'solo'; note(''); render(); };
  $('toai').onclick = () => { opponent = 'ai'; note(''); render(); };
  $('tofriend').onclick = () => { opponent = 'friend'; note(''); render(); };
  $('myname').value = myName() === 'Moi' ? '' : myName();
  $('connect').onsubmit = e => { e.preventDefault(); const n = $('myname').value.trim(); if (!n) return; store.set('name', n.slice(0, 25)); goOnline(); render(); };
  $('mycode').textContent = showCode(code);
  $('copycode').onclick = async () => {
    try { await navigator.clipboard.writeText(showCode(code)); $('copycode').textContent = 'Copié'; } catch { getSelection().selectAllChildren($('mycode')); $('copycode').textContent = 'Sélectionné'; }
    setTimeout(() => { $('copycode').textContent = 'Copier'; }, 1800);
  };
  $('disconnect').onclick = () => { if (active() && M.kind === 'friend') return; store.set('netplay', false); net.stop(); };
  $('friendform').onsubmit = e => { e.preventDefault(); const c = cleanCode($('fcode').value); challenge(c, friends().find(f => f.code === c)?.name, $('ftime').value, $('fcolor').value, undefined, mode()); };
  $('friendlist').onclick = e => {
    const d = e.target.closest('button')?.dataset;
    if (d?.code) challenge(d.code, friends().find(f => f.code === d.code)?.name, $('ftime').value, $('fcolor').value, undefined, mode());
    if (d?.forget) { store.set('friends', friends().filter(f => f.code !== d.forget)); renderLobby(); }
  };
  $('unask').onclick = () => { send(ask?.conn, { t: 'cancel' }); endAsk(); };
  $('mflip').onclick = () => { board.flipped = !board.flipped; board.render(); renderPlayers(); };
  $('mbuttons').onclick = e => {
    const act = e.target.closest('button')?.dataset.act;
    if (!act || !M) return;
    note('');
    const sure = M.sure; M.sure = false;
    if (act === 'sure') { M.sure = true; render(); }
    else if (act === 'unsure') render();
    else if (act === 'unplan') unplan();
    else if (act === 'resign' && sure && world()) { render(); tell(M.moves.length < 2 ? 'abort' : 'resign'); }
    else if (world() && act === 'draw') tell('draw/yes');
    else if (world() && act === 'drawyes') tell('draw/yes');
    else if (world() && act === 'drawno') { M.drawFrom = null; render(); tell('draw/no'); }
    else if (act === 'claim') tell('claim-victory');
    else if (act === 'resign' && sure) { send(M.conn, { t: 'resign', id: M.id }); finish(other(M.me), 'resign'); }
    else if (act === 'draw') { M.drawFrom = M.me; send(M.conn, { t: 'draw', id: M.id }); render(); }
    else if (act === 'drawyes') { send(M.conn, { t: 'end', id: M.id, r: 'd', reason: 'agreed' }); finish('d', 'agreed'); }
    else if (act === 'drawno') { M.drawFrom = null; send(M.conn, { t: 'drawno', id: M.id }); render(); }
    else if (act === 'drop') { M = null; save(); render(); }
    else if (act === 'analyse') analyse(M.pgn ?? pgn());
    else if (act === 'undo' && solo()) { M.moves.pop(); M.chess = chessOf(M.moves, M.start); M.result = null; M.pgn = undefined; save(); render(); }
    else if (act === 'restart') startSolo(M.mode);
    else if (act === 'mate') addMate(M.opp.who).then(() => { note($('matemsg').textContent); render(); });
    else if (act === 'leave') { M = null; save(); render(); }
    else if (act === 'again') {
      if (world()) { M = null; save(); render(); seek(); }
      else if (M.kind === 'ai') startBot(M.level, other(M.me), M.mode);
      else { opponent = 'friend'; challenge(M.opp.code, M.opp.name, M.timeKey ?? '0', other(M.me), undefined, M.mode); $('waiting').scrollIntoView({ block: 'center' }); }
    }
  };
  $('past').onclick = e => { const b = e.target.closest('button'); if (b) analyse(store.get('matches', [])[b.dataset.i].pgn); };

  /* ---------- Reprise après fermeture ---------- */

  const live = store.get('live', null);
  if (live?.moves && live.opp) try {
    M = { ...live, chess: chessOf(live.moves, live.start), tick: Date.now(), lost: live.kind !== 'ai' && live.kind !== 'solo', sure: false };
    board.flipped = M.me === 'b';
    if (M.kind === 'friend') opponent = 'friend';
    if (world()) { opponent = 'world'; if (online || !li.on) M = null; else follow(M.id); }
    if (M) think();
  } catch { M = null; store.set('live', null); }
  if (!online && (store.get('netplay', false) || M?.kind === 'friend')) goOnline();
  showInvite(); render();
  if (!online && li.on) points(0);
  // Retour de la page de connexion de Lichess.
  let returned = false;
  if (!online && sessionStorage.getItem('lichess') && /[?&]state=/.test(location.search)) {
    returned = true; opponent = 'world'; worldNote('Connexion à Lichess…');
    li.back().then(() => { sayWorld = ''; points(0); }, err => { sayWorld = err.message; }).finally(renderLobby);
  }
  return { returned, invited: () => Boolean(invite), refresh: render, active, versusFriend: () => active() && ['friend', 'lichess'].includes(M.kind), startSolo, myTurn: () => active() && !solo() && M.chess.turn() === M.me, setTheme: t => { $('arena').dataset.board = t; renderPlayers(); }, redraw: renderPlayers,
    standing: () => ({ on: li.on, me: li.me, team }), loadStanding: () => { if (li.on) { loadTeam(false, true); loadMates(); } },
    addHtml, matesHtml, mateClick, codeFriends: friends };
}
