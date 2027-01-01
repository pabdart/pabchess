// Liaison directe entre deux joueurs (WebRTC). Un serveur public PeerJS met seulement les deux navigateurs en relation.
const PREFIX = 'pabchess-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map(n => ALPHABET[n % 32]).join('');
export const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isCode = s => typeof s === 'string' && /^[A-HJ-NP-Z2-9]{8}$/.test(s);
export const showCode = c => c.slice(0, 4) + '-' + c.slice(4);

let lib;
const load = () => lib ??= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url);
  s.onload = () => resolve(window.peerjs.Peer);
  s.onerror = () => { lib = null; reject(new Error('Le module de jeu en ligne n’a pas pu être chargé.')); };
  document.head.append(s);
});

export class Net {
  // on : { status(état, message), data(conn, message), close(conn) } ; broker : autre serveur PeerJS (facultatif)
  constructor(on, broker) { this.on = on; this.broker = broker; this.waiting = new Map(); this.state = 'off'; }

  set(state, message = '') { this.state = state; this.on.status(state, message); }

  async start(code) {
    if (this.peer) return;
    this.code = code; this.set('wait', 'Connexion…');
    let Peer;
    try { Peer = await load(); } catch (err) { this.set('off', err.message); return; }
    if (this.peer) return;
    const peer = this.peer = new Peer(PREFIX + code, { debug: 0, ...this.broker });
    peer.on('open', () => this.set('on'));
    peer.on('connection', c => this.adopt(c));
    peer.on('disconnected', () => {
      if (this.peer !== peer || peer.destroyed) return;
      this.set('wait', 'Connexion perdue, nouvel essai…');
      setTimeout(() => { if (this.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 4000);
    });
    peer.on('error', err => {
      if (err.type === 'peer-unavailable') {
        for (const [id, w] of this.waiting) if (err.message.includes(id)) w.reject(Object.assign(new Error('Ce joueur n’est pas connecté.'), { absent: true }));
        return;
      }
      if (this.peer !== peer) return;
      if (err.type === 'unavailable-id') return this.again('PabChess est déjà ouvert dans un autre onglet. Nouvel essai…');
      if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) return this.again('Le serveur de mise en relation ne répond pas. Nouvel essai…');
      if (err.type === 'browser-incompatible') this.set('off', 'Ce navigateur ne permet pas le jeu en ligne.');
    });
  }

  again(message) {
    const peer = this.peer;
    this.peer = null; peer.destroy();
    this.set('wait', message);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.start(this.code), 6000);
  }

  stop() { clearTimeout(this.timer); const p = this.peer; this.peer = null; p?.destroy(); this.set('off'); }

  adopt(conn) {
    conn.on('data', d => { conn.seen = Date.now(); if (d && typeof d === 'object' && d.t !== 'ping') this.on.data(conn, d); });
    const close = () => { if (!conn.gone) { conn.gone = true; clearInterval(conn.beat); this.on.close(conn); } };
    conn.on('close', close); conn.on('error', close);
    // Un onglet fermé brutalement ne prévient pas : sans nouvelle depuis 15 s, la liaison est coupée.
    const beat = () => {
      conn.seen = Date.now();
      conn.beat = setInterval(() => {
        if (Date.now() - conn.seen > 15000) { conn.close(); close(); } else send(conn, { t: 'ping' });
      }, 4000);
    };
    if (conn.open) beat(); else conn.on('open', beat);
    return conn;
  }

  // Une liaison peut se perdre au moment de s'établir : deuxième essai automatique.
  async connect(code) {
    try { return await this.dial(code, 7000); } catch (err) { if (!err.slow) throw err; return this.dial(code, 15000); }
  }

  dial(code, wait) {
    const id = PREFIX + code;
    return new Promise((resolve, reject) => {
      if (this.state !== 'on') return reject(new Error('Vous n’êtes pas encore en ligne.'));
      const conn = this.peer.connect(id, { reliable: true, serialization: 'json' });
      const end = f => x => { clearTimeout(timer); this.waiting.delete(id); f(x); };
      const ko = end(err => { conn.close(); reject(err); });
      const timer = setTimeout(() => ko(Object.assign(new Error('La liaison n’a pas pu s’établir. Un réseau d’entreprise ou d’école peut la bloquer.'), { slow: true })), wait);
      this.waiting.set(id, { reject: ko });
      conn.on('open', end(() => resolve(conn)));
      this.adopt(conn);
    });
  }
}

export function send(conn, message) { try { if (conn?.open) { conn.send(message); return true; } } catch { /* liaison coupée */ } return false; }
