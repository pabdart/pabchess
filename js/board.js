// Échiquier : affichage, flèche, pastille, coups au clic ou au glisser.
import { Chess } from '../vendor/chess.js';

export const badge = (cls, mark) =>
  `<span class="badge" style="--c:var(--${cls})${cls === 'inaccuracy' || cls === 'mistake' ? ';--t:#1d1833' : ''}" aria-hidden="true">${mark}</span>`;

export class Board {
  constructor(el, onMove) {
    this.el = el; this.onMove = onMove; this.flipped = false; this.view = null; this.sel = null;
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.drag(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', () => this.render());
  }

  // view : { fen, from, to, cls, mark, arrow, live }
  show(view) { this.view = view; this.sel = this.held = null; this.render(); }

  render() {
    const { fen, from, to, cls, mark, arrow, live } = this.view;
    const g = this.game = new Chess(fen);
    const targets = new Map(this.sel ? g.moves({ square: this.sel, verbose: true }).map(m => [m.to, m]) : []);
    let html = '';
    for (let i = 0; i < 64; i++) {
      const n = this.flipped ? 63 - i : i, file = n % 8, rank = 7 - (n >> 3);
      const sq = 'abcdefgh'[file] + (rank + 1), p = g.get(sq), t = targets.get(sq);
      const c = ['sq', (file + rank) % 2 ? '' : 'd', sq === from || sq === to ? 'hl' : '', sq === this.sel ? 'sel' : '',
        t ? 'to' : '', t?.captured ? 'cap' : '', cls && sq === to ? 'badged' : ''].join(' ');
      html += `<div class="${c}" data-sq="${sq}"${cls ? ` style="--c:var(--${cls})"` : ''}>`
        + (i % 8 === 0 ? `<small class="r">${rank + 1}</small>` : '') + (i > 55 ? `<small class="f">${'abcdefgh'[file]}</small>` : '')
        + (p ? `<div class="pc ${p.color}${p.type}"></div>` : '') + (cls && sq === to ? badge(cls, mark) : '') + '</div>';
    }
    this.el.innerHTML = html + (arrow ? this.arrow(arrow) : '');
    this.el.classList.toggle('live', Boolean(live));
  }

  arrow(uci) {
    const at = s => {
      const x = s.charCodeAt(0) - 97, y = 8 - s[1];
      return this.flipped ? [7.5 - x, 7.5 - y] : [x + 0.5, y + 0.5];
    };
    const [x1, y1] = at(uci.slice(0, 2)), [x2, y2] = at(uci.slice(2, 4));
    const len = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    return `<svg viewBox="0 0 8 8"><path transform="translate(${x1} ${y1}) rotate(${a})" fill="#45802a" fill-opacity=".85" d="M.25-.09H${len - 0.38}V-.25L${len} 0 ${len - 0.38} .25V.09H.25Z"/></svg>`;
  }

  squareAt(e) { return document.elementFromPoint(e.clientX, e.clientY)?.closest('#board .sq')?.dataset.sq; }

  down(e) {
    if (!this.view?.live || e.button || e.target.closest('#promo')) return;
    const sq = this.squareAt(e);
    if (!sq) return;
    if (this.sel && this.sel !== sq && this.try(this.sel, sq)) return;
    const mine = this.game.get(sq)?.color === this.game.turn();
    this.again = this.sel === sq;
    this.sel = mine ? sq : null;
    this.render();
    if (!mine) return;
    e.preventDefault();
    this.el.setPointerCapture(e.pointerId);
    this.held = { el: this.el.querySelector(`[data-sq=${sq}] .pc`), x: e.clientX, y: e.clientY };
  }
  drag(e) {
    if (!this.held) return;
    const { el, x, y } = this.held;
    el.parentElement.style.overflow = 'visible';
    el.parentElement.style.zIndex = 8;
    el.classList.add('drag');
    el.style.transform = `translate(${e.clientX - x}px,${e.clientY - y}px)`;
  }
  up(e) {
    if (!this.held) return;
    this.held = null;
    const sq = this.squareAt(e);
    if (sq && sq !== this.sel && this.try(this.sel, sq)) return;
    if (sq === this.sel && this.again) this.sel = null;
    this.render();
  }

  try(from, to) {
    const options = this.game.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!options.length) return false;
    this.held = this.sel = null;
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
