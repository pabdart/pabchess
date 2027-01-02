// Échiquier : affichage, flèche, pastille, coups au clic ou au glisser.
// Double-clic sur une pièce : flèches vers ses cases. Clic droit glissé : flèche libre ; clic droit : case entourée.
import { Chess } from '../vendor/chess.js';
import { premoves } from './premove.js';

// Signes dessinés, plus nets que les caractères ; les autres coups gardent « !! », « ! », « ? »…
const SIGNS = {
  best: '<path d="m12 1.8 3.1 6.7 7.3.9-5.4 5 1.4 7.2L12 18l-6.4 3.6L7 14.4 1.6 9.4l7.3-.9z"/>',
  excellent: '<path d="M2 10.5h4.5V21H2zM8 10.5l4-8.5c1.8 0 2.8 1.3 2.5 3L13.9 8.5h5.6c1.6 0 2.7 1.4 2.3 3l-1.7 7.2c-.3 1.4-1.4 2.3-2.8 2.3H8z"/>',
  good: '<path class="line" d="m4 12.5 5.5 5.5L20 6.5"/>',
  book: '<path d="M11 5.5C8.5 3.9 5.5 3.5 2 4v14.5c3.5-.4 6.5 0 9 1.5zM13 5.5c2.5-1.6 5.5-2 9-1.5v14.5c-3.5-.4-6.5 0-9 1.5z"/>',
  forced: '<path class="line" d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5"/>',
  miss: '<path class="line" d="m5.5 5.5 13 13M18.5 5.5l-13 13"/>',
};
export const badge = (cls, mark) =>
  `<span class="badge" style="--c:var(--${cls})" aria-hidden="true">${SIGNS[cls] ? `<svg viewBox="0 0 24 24">${SIGNS[cls]}</svg>` : mark}</span>`;

export class Board {
  constructor(el, onMove) {
    this.el = el; this.onMove = onMove; this.flipped = false; this.view = null; this.sel = null; this.marks = [];
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.drag(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', () => { this.held = this.draw = this.twice = null; if (this.view) this.render(); });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  // view : { fen, from, to, cls, mark, arrows: [{ uci, color }], live, animate, keep, pre }
  // keep : garder la pièce en main si la position change. pre : { color, list, cancel } pour prévoir des coups.
  show(view) {
    const before = this.view?.fen, fresh = before !== view.fen;
    const sel = this.sel, held = this.held, was = sel && this.game.get(sel), now = sel && view.keep && view.live && new Chess(view.fen).get(sel);
    const same = now && was && now.type === was.type && now.color === was.color && now.color === (view.pre?.color ?? view.fen.split(' ')[1]);
    this.view = view; this.sel = same ? sel : null; this.held = same ? held : null;
    if (fresh) { this.marks = []; this.draw = this.twice = this.tap = null; }
    this.render(fresh && view.animate);
    if (fresh && before && view.animate && !this.dropped) this.slide(before);
    this.dropped = false;
  }

  // Fait glisser les pièces depuis leur case précédente. Sans effet si la position change trop.
  slide(before) {
    const old = new Chess(before), left = [], came = [];
    for (const el of this.el.querySelectorAll('.sq')) {
      const sq = el.dataset.sq, a = old.get(sq), b = this.game.get(sq);
      const ka = a && a.color + a.type, kb = b && b.color + b.type;
      if (ka === kb) continue;
      if (ka) left.push({ sq, k: ka });
      if (kb) came.push({ sq, k: kb, el });
    }
    if (came.length > 2 || left.length > 4) return;
    for (const c of came) {
      // Une promotion glisse depuis la case du pion.
      const o = left.find(l => l.k === c.k) || left.find(l => l.k === c.k[0] + 'p' && l.sq !== c.sq);
      const piece = c.el.querySelector('.pc');
      if (!o || !piece.animate) continue;
      const [x1, y1] = this.at(o.sq), [x2, y2] = this.at(c.sq);
      Object.assign(c.el.style, { overflow: 'visible', zIndex: 4 });
      piece.animate([{ transform: `translate(${(x1 - x2) * 100}%,${(y1 - y2) * 100}%)` }, { transform: 'translate(0,0) scale(1.06)', offset: 0.7 }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.3,.9,.35,1)' })
        .onfinish = () => Object.assign(c.el.style, { overflow: '', zIndex: '' });
    }
  }

  render(fresh = false) {
    const { fen, from, to, cls, mark, live, pre } = this.view, planned = pre?.list.join(' ') ?? '';
    const draw = this.draw && this.draw.to ? [this.draw.from + this.draw.to] : [];
    const arrows = [...this.view.arrows ?? [], ...[...this.marks, ...draw].map(uci => ({ uci, color: 'var(--mark,#f2a31b)' }))];
    const g = this.game = new Chess(fen);
    const targets = new Map(this.sel ? this.options(this.sel).filter(m => !m.own).map(m => [m.to, m]) : []);
    const danger = g.isCheck() && !planned ? g.turn() + 'k' : '';
    let html = '';
    for (let i = 0; i < 64; i++) {
      const n = this.flipped ? 63 - i : i, file = n % 8, rank = 7 - (n >> 3);
      const sq = 'abcdefgh'[file] + (rank + 1), p = g.get(sq), t = targets.get(sq);
      const c = ['sq', (file + rank) % 2 ? '' : 'd', sq === from || sq === to ? 'hl' : '', sq === this.sel ? 'sel' : '',
        t ? 'to' : '', t?.captured ? 'cap' : '', planned.includes(sq) ? 'pre' : '', p && p.color + p.type === danger ? 'check' : '', cls && sq === to ? 'badged' : ''].join(' ');
      html += `<div class="${c}" data-sq="${sq}"${cls ? ` style="--c:var(--${cls})"` : ''}>`
        + (i % 8 === 0 ? `<small class="r">${rank + 1}</small>` : '') + (i > 55 ? `<small class="f">${'abcdefgh'[file]}</small>` : '')
        + (p ? `<div class="pc ${p.color}${p.type}"></div>` : '') + (cls && sq === to ? badge(cls, mark) : '') + '</div>';
    }
    this.el.innerHTML = html + (arrows.length ? `<svg viewBox="0 0 8 8">${arrows.map(a => this.arrow(a)).join('')}</svg>` : '');
    this.el.classList.toggle('fresh', Boolean(fresh));
    this.el.classList.toggle('live', Boolean(live));
    if (this.held) this.carry();
  }

  options(sq) { return this.view.pre ? premoves(this.game, sq) : this.game.moves({ square: sq, verbose: true }); }

  // Centre d'une case, en nombre de cases depuis le coin haut gauche affiché.
  at(s) {
    const x = s.charCodeAt(0) - 97, y = 8 - s[1];
    return this.flipped ? [7.5 - x, 7.5 - y] : [x + 0.5, y + 0.5];
  }

  // Flèches montrant où la pièce peut aller, même si ce n'est pas à son camp de jouer.
  reach(sq) {
    const p = this.game.get(sq);
    if (!p) return [];
    try {
      const f = this.view.fen.split(' ');
      if (f[1] !== p.color) { f[1] = p.color; f[3] = '-'; }
      // Une seule flèche par direction : la plus longue.
      const far = new Map();
      for (const m of new Chess(f.join(' ')).moves({ square: sq, verbose: true })) {
        const x = m.to.charCodeAt(0) - sq.charCodeAt(0), y = m.to[1] - sq[1], way = Math.atan2(y, x).toFixed(3), len = Math.hypot(x, y);
        if (!(far.get(way)?.len >= len)) far.set(way, { len, uci: m.from + m.to });
      }
      return [...far.values()].map(m => m.uci);
    } catch { return []; }
  }

  arrow({ uci, color }) {
    const [x1, y1] = this.at(uci.slice(0, 2)), [x2, y2] = this.at(uci.slice(2, 4));
    if (x1 === x2 && y1 === y2) return `<circle cx="${x1}" cy="${y1}" r=".44" fill="none" stroke="${color}" stroke-width=".08" stroke-opacity=".9"/>`;
    const len = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    return `<path transform="translate(${x1} ${y1}) rotate(${a})" fill="${color}" fill-opacity=".85" d="M.25-.09H${len - 0.38}V-.25L${len} 0 ${len - 0.38} .25V.09H.25Z"/>`;
  }

  squareAt(e) { const sq = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq'); return this.el.contains(sq) ? sq?.dataset.sq : undefined; }

  down(e) {
    if (!this.view || e.target.closest('#promo')) return;
    const sq = this.squareAt(e);
    if (!sq) return;
    if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
      e.preventDefault();
      this.el.setPointerCapture(e.pointerId);
      this.sel = this.tap = null; this.draw = { from: sq, to: null };
      return;
    }
    if (e.button) return;
    this.twice = this.tap?.sq === sq && e.timeStamp - this.tap.at < 400 ? sq : null;
    this.tap = this.twice ? null : { sq, at: e.timeStamp };
    if (this.marks.length) { this.marks = []; this.render(); }
    if (!this.view.live) return;
    const mine = this.game.get(sq)?.color === (this.view.pre?.color ?? this.game.turn());
    // Pour prévoir une reprise sur une de mes pièces, il faut glisser : un clic choisit l'autre pièce.
    if (this.sel && this.sel !== sq && !(this.view.pre && mine) && this.try(this.sel, sq)) return;
    this.again = this.sel === sq;
    this.sel = mine ? sq : null;
    this.render();
    if (!mine) return;
    e.preventDefault();
    this.el.setPointerCapture(e.pointerId);
    this.held = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
  }
  // Pose la pièce tenue sous le pointeur et entoure la case visée.
  carry() {
    const { dx, dy, over } = this.held, el = this.el.querySelector(`[data-sq=${this.sel}] .pc`);
    if (!el || (!dx && !dy)) return;
    Object.assign(el.parentElement.style, { overflow: 'visible', zIndex: 8 });
    el.classList.add('drag');
    el.style.transform = `translate(${dx}px,${dy}px) scale(1.12)`;
    this.el.querySelector('.over')?.classList.remove('over');
    if (over) this.el.querySelector(`[data-sq=${over}]`)?.classList.add('over');
  }
  drag(e) {
    if (this.draw) {
      const sq = this.squareAt(e), to = sq === this.draw.from ? null : sq;
      if (to !== this.draw.to) { this.draw.to = to; this.render(); }
      return;
    }
    if (!this.held) return;
    Object.assign(this.held, { dx: e.clientX - this.held.x, dy: e.clientY - this.held.y, over: this.squareAt(e) });
    this.carry();
  }
  up(e) {
    const sq = this.squareAt(e);
    if (this.draw) {
      const { from } = this.draw, uci = from + sq;
      this.draw = null;
      // Un clic droit annule les coups prévus, comme sur chess.com.
      if (sq === from && this.view.pre?.list.length) return this.view.pre.cancel();
      // Refaire la même marque l'efface.
      if (sq) this.marks = this.marks.includes(uci) ? this.marks.filter(m => m !== uci) : [...this.marks, uci];
      return this.render();
    }
    if (this.twice && this.twice === sq) {
      this.twice = this.held = this.sel = null;
      this.marks = this.reach(sq);
      return this.render();
    }
    if (!this.held) return;
    this.held = null;
    if (sq && sq !== this.sel) {
      this.dropped = true; // déjà amenée à la main : pas d'animation
      if (this.try(this.sel, sq)) return;
      this.dropped = false;
    }
    if (sq === this.sel && this.again) this.sel = null;
    this.render();
  }

  try(from, to) {
    const options = this.options(from).filter(m => m.to === to);
    if (!options.length) return false;
    this.held = this.sel = this.tap = this.twice = null;
    if (options.length === 1) { this.onMove(options[0].lan); return true; }
    this.render();
    const box = document.createElement('div');
    box.id = 'promo';
    const names = { q: 'Dame', r: 'Tour', b: 'Fou', n: 'Cavalier' };
    box.innerHTML = Object.keys(names).map(p => `<button data-p="${p}" aria-label="${names[p]}"><div class="pc ${this.game.turn()}${p}"></div></button>`).join('');
    box.onclick = e => {
      const p = e.target.closest('button')?.dataset.p;
      if (p) this.onMove(from + to + p); else this.render();
    };
    this.el.append(box);
    return true;
  }
}
