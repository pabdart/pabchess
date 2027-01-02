// Lichess : connexion au compte, recherche d'un adversaire et suivi d'une partie, avec l'API « Board ».
// https://lichess.org/api : réservée aux humains, sans aucune aide pendant la partie, cadences rapides et longues seulement.
const CLIENT = 'pabchess', SCOPE = 'board:play';
// Cadences acceptées pour une partie contre un inconnu : « minutes+secondes ajoutées ».
export const PACES = { '10+0': '10 min', '10+5': '10 min + 5 s', '15+10': '15 min + 10 s', '30+0': '30 min', '30+20': '30 min + 20 s' };
const ENDS = {
  mate: 'mate', resign: 'resign', stalemate: 'stalemate', timeout: 'left', outoftime: 'time', noStart: 'nostart',
  cheat: 'cheat', insufficientMaterialClaim: 'material', draw: 'agreed', unknownFinish: 'other', variantEnd: 'other',
};
const wait = ms => new Promise(r => setTimeout(r, ms));

// Lichess note parfois le roque « roi vers tour » (e1h1) : on revient à e1g1. pieceAt : case → { type, color }.
export function plainMove(uci, pieceAt) {
  const from = uci.slice(0, 2), to = uci.slice(2, 4), king = pieceAt(from), rook = pieceAt(to);
  return king?.type === 'k' && rook?.type === 'r' && rook.color === king.color ? from + (to[0] > from[0] ? 'g' : 'c') + from[1] : uci;
}
// Fin de partie annoncée par Lichess : null tant qu'elle continue, { aborted } si elle est annulée, sinon { r, reason }.
export function ending(state) {
  if (['created', 'started'].includes(state.status)) return null;
  if (state.status === 'aborted') return { aborted: true };
  const r = { white: 'w', black: 'b' }[state.winner] ?? 'd';
  return { r, reason: r !== 'd' && state.status === 'draw' ? 'other' : ENDS[state.status] ?? 'other' };
}
// Lit un flux « un objet JSON par ligne » ; les lignes vides servent à garder la liaison ouverte.
export async function readLines(body, each) {
  const reader = body.getReader(), text = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? text.decode() + '\n' : text.decode(value, { stream: true });
    const lines = rest.split('\n');
    rest = lines.pop();
    for (const l of lines) if (l.trim()) each(JSON.parse(l));
    if (done) return;
  }
}

const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const secret = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const challengeOf = async verifier => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));

const card = ({ id, username, name, perfs, profile }) => { const p = perfs?.rapid, on = p?.games > 0; return { id, name: username ?? name ?? id, elo: on ? p.rating : 0, games: p?.games ?? 0, sure: !p?.prov, flag: profile?.flag }; };
// Nom de joueur accepté par Lichess, en minuscules, ou null.
export const cleanName = s => (n => /^[a-z0-9][a-z0-9_-]{1,29}$/.test(n) ? n : null)(String(s).trim().replace(/^@/, '').toLowerCase());
// Défi reçu, prêt à afficher, ou null si PabChess ne sait pas y jouer.
export function readChallenge(e, me) {
  const c = e.challenge, t = c?.timeControl, side = { white: 'w', black: 'b' }[c?.color] ?? 'r';
  if (e.type !== 'challenge' || !c.challenger || c.challenger.id === me || (c.variant?.key ?? 'standard') !== 'standard' || t?.type !== 'clock' || (e.compat ?? c.compat)?.board === false) return null;
  return { id: c.id, from: c.challenger.id, name: c.challenger.name, elo: c.challenger.rating, color: side, rated: Boolean(c.rated), time: `${Math.round(t.limit / 6) / 10} min${t.increment ? ` + ${t.increment} s` : ''}`.replace('.', ',') };
}

export class LichessError extends Error { constructor(message, status) { super(message); this.status = status; } }

// Adresse de retour pour l'extension : Lichess n'accepte pas les adresses chrome-extension://.
const SITE = 'https://pabdart.github.io/pabchess/';
// Connexion depuis l'extension, dans un onglet normal. La fenêtre de chrome.identity se ferme
// dès qu'une page répond par une erreur, par exemple une vérification anti-robot ou un mot de passe erroné.
function throughTab(url, redirect, state) {
  return new Promise((ok, no) => {
    let id, home;
    const end = (done, value) => { chrome.tabs.onUpdated.removeListener(seen); chrome.tabs.onRemoved.removeListener(closed); done(value); };
    const seen = (tab, change) => {
      if (tab !== id || !change.url?.startsWith(redirect)) return;
      const q = new URL(change.url).searchParams;
      if (q.get('state') !== state) return;
      end(ok, q);
      if (home) chrome.tabs.update(home, { active: true }).catch(() => {});
      chrome.tabs.remove(id).catch(() => {});
    };
    const closed = tab => { if (tab === id) end(no, new LichessError('L’onglet de Lichess a été fermé avant la fin de la connexion. Réessayez.', 0)); };
    chrome.tabs.onUpdated.addListener(seen); chrome.tabs.onRemoved.addListener(closed);
    chrome.tabs.getCurrent().then(t => { home = t?.id; return chrome.tabs.create({ url, ...(t ? { index: t.index + 1, openerTabId: t.id } : {}) }); })
      .then(t => { id = t.id; }, () => end(no, new LichessError('Chrome n’a pas pu ouvrir la page de Lichess.', 0)));
  });
}

export class Lichess {
  constructor(store, host = 'https://lichess.org') { this.store = store; this.host = host; this.me = store.get('lichess', null); }
  get on() { return Boolean(this.me?.token); }

  async call(path, { method = 'GET', form, text, signal } = {}) {
    let r;
    try {
      r = await fetch(this.host + path, { method, signal, headers: this.on ? { Authorization: `Bearer ${this.me.token}` } : {}, body: text ?? (form && new URLSearchParams(form)) });
    } catch (err) { if (err.name === 'AbortError') throw err; throw new LichessError('Lichess ne répond pas. Vérifiez votre connexion internet.', 0); }
    if (r.ok) return r;
    if (r.status === 401) { this.forget(); throw new LichessError('Votre connexion à Lichess a expiré. Reconnectez-vous.', 401); }
    if (r.status === 429) throw new LichessError('Trop de demandes envoyées à Lichess. Attendez une minute, puis réessayez.', 429);
    const why = await r.json().then(d => typeof d.error === 'string' ? d.error : '', () => '');
    throw new LichessError(`Lichess a refusé la demande${why ? ` : ${why}` : ''}.`, r.status);
  }

  /* ---------- Compte ---------- */

  // Sur le site, la page part chez Lichess puis revient : voir back(). Dans l'extension, Chrome ouvre une fenêtre.
  async login() {
    const verifier = secret(), state = secret(), ext = location.protocol === 'chrome-extension:';
    const redirect = ext ? SITE : location.origin + location.pathname;
    const url = `${this.host}/oauth?${new URLSearchParams({ response_type: 'code', client_id: CLIENT, redirect_uri: redirect, code_challenge_method: 'S256', code_challenge: await challengeOf(verifier), scope: SCOPE, state })}`;
    if (!ext) { sessionStorage.setItem('lichess', JSON.stringify({ verifier, state, redirect })); location.assign(url); return false; }
    await this.trade(await throughTab(url, redirect, state), { verifier, state, redirect });
    return true;
  }
  // Retour de Lichess sur le site. Rend false si la page n'a pas été ouverte par ce retour.
  async back() {
    const q = new URLSearchParams(location.search), asked = JSON.parse(sessionStorage.getItem('lichess') || 'null');
    if (!asked || !q.has('state') || !(q.has('code') || q.has('error'))) return false;
    sessionStorage.removeItem('lichess');
    history.replaceState(null, '', location.pathname + location.hash);
    await this.trade(q, asked);
    return true;
  }
  async trade(q, { verifier, state, redirect }) {
    if (q.get('state') !== state) throw new LichessError('La connexion à Lichess n’a pas pu être vérifiée. Réessayez.', 0);
    if (!q.get('code')) throw new LichessError(q.get('error') === 'access_denied' ? 'Vous avez refusé l’accès à Lichess. Réessayez et choisissez « Autoriser ».' : `Lichess a refusé la connexion : ${q.get('error_description') || q.get('error') || 'raison inconnue'}.`, 0);
    this.me = null;
    const r = await (await this.call('/api/token', { method: 'POST', form: { grant_type: 'authorization_code', code: q.get('code'), code_verifier: verifier, redirect_uri: redirect, client_id: CLIENT } })).json();
    this.me = { token: r.access_token };
    await this.refresh();
  }
  // Nom et points de chaque cadence.
  async refresh() {
    const a = await (await this.call('/api/account')).json(), perf = p => p?.games ? { elo: p.rating, games: p.games, sure: !p.prov } : null;
    this.me = { ...this.me, id: a.id, name: a.username, flag: a.profile?.flag ?? '', rapid: perf(a.perfs?.rapid), classical: perf(a.perfs?.classical) };
    this.store.set('lichess', this.me);
  }
  // Joueurs de PabChess, du mieux classé au moins bien classé ; false si l'équipe n'existe pas.
  // Fiches de plusieurs joueurs (300 au plus) ; un nom inconnu est simplement absent.
  async users(ids) { return ids.length ? (await (await this.call('/api/users', { method: 'POST', text: ids.join(',') })).json()).filter(u => !u.disabled).map(card) : []; }
  // Joueurs connectés en ce moment : Map identifiant → 'online' ou 'playing'.
  async status(ids) { return new Map(ids.length ? (await (await this.call(`/api/users/status?ids=${ids.map(encodeURIComponent).join(',')}`)).json()).filter(u => u.online || u.playing).map(u => [u.id, u.playing ? 'playing' : 'online']) : []); }
  async team(id = 'pabchess') {
    const list = [];
    try { await readLines((await this.call(`/api/team/${id}/users?full=true`)).body, u => { if (u.title !== 'BOT' && !u.disabled) list.push(u); }); } catch (err) { if (err.status === 404) return false; throw err; }
    return list.map(card).sort((a, b) => b.elo - a.elo);
  }
  // Drapeau choisi par un joueur sur son profil, s'il en a un.
  async flag(id) { return (await (await this.call(`/api/user/${encodeURIComponent(id)}`)).json()).profile?.flag ?? ''; }
  forget() { this.me = null; this.store.set('lichess', null); }
  async logout() { try { await this.call('/api/token', { method: 'DELETE' }); } finally { this.forget(); } }

  /* ---------- Parties ---------- */

  // Cherche un adversaire jusqu'à en trouver un ; rend l'identifiant de la partie. signal arrête la recherche.
  async seek({ pace, rated }, signal) {
    const [time, increment] = pace.split('+'), stop = new AbortController(), quit = () => stop.abort();
    signal.addEventListener('abort', quit);
    try {
      // Le flux d'événements s'ouvre avant la demande, pour ne pas manquer le début de la partie.
      const events = await this.call('/api/stream/event', { signal: stop.signal });
      let found, failed;
      const game = new Promise((resolve, reject) => { found = resolve; failed = reject; });
      game.catch(() => {});
      readLines(events.body, e => {
        const g = e.game;
        if (e.type === 'gameStart' && g.compat?.board !== false && g.speed !== 'correspondence' && (g.variant?.key ?? 'standard') === 'standard') found(g.gameId);
      }).then(() => failed(new LichessError('La liaison avec Lichess a été coupée. Relancez la recherche.', 0)), failed);
      const ask = async () => {
        while (!stop.signal.aborted) {
          const r = await this.call('/api/board/seek', { method: 'POST', form: { time, increment, rated }, signal: stop.signal });
          await readLines(r.body, () => {});
          // La demande se ferme quand elle est acceptée, ou quand elle expire : dans ce cas on la renouvelle.
          await wait(4000);
        }
      };
      return await Promise.race([game, ask().then(() => game)]);
    } finally { signal.removeEventListener('abort', quit); stop.abort(); }
  }
  // Défie un joueur et attend sa réponse ; rend l'identifiant de la partie. signal retire le défi.
  async challenge(name, { pace, rated, color = 'random' }, signal) {
    const [min, inc] = pace.split('+');
    let id, done;
    try {
      const r = await this.call(`/api/challenge/${encodeURIComponent(name)}`, { method: 'POST', signal, form: { rated, color, variant: 'standard', 'clock.limit': min * 60, 'clock.increment': inc, keepAliveStream: true } });
      await readLines(r.body, e => { id ??= (e.challenge ?? e).id; done = e.done ?? done; });
    } catch (err) { if (signal.aborted && id) this.call(`/api/challenge/${id}/cancel`, { method: 'POST' }).catch(() => {}); throw err; }
    if (done === 'accepted' && id) return id;
    throw new LichessError(done === 'declined' ? `${name} a refusé le défi.` : `${name} n’a pas répondu au défi.`, 0);
  }
  // Écoute les défis reçus, jusqu'à la coupure ou à l'arrêt par signal.
  async hear(on, signal) { await readLines((await this.call('/api/stream/event', { signal })).body, on); }
  async reply(id, yes) { await this.call(`/api/challenge/${id}/${yes ? 'accept' : 'decline'}`, { method: 'POST' }); }
  // Suit une partie ; on(événement) reçoit gameFull, gameState et opponentGone.
  async follow(id, on, signal) { await readLines((await this.call(`/api/board/game/stream/${id}`, { signal })).body, on); }
  async act(id, what) { await this.call(`/api/board/game/${id}/${what}`, { method: 'POST' }); }
}
