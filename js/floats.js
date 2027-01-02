// Décor de l'accueil : pièces, masques et cœurs fuient la souris, sautent au clic et se lancent à la main.
const STIFF = 46, DAMP = 5.2, REACH = 150;

// Un pas de ressort : chaque objet revient à sa place. s : { x, y, vx, vy, a, va } ; fx, fy : poussée.
export function spring(s, dt, fx = 0, fy = 0) {
  s.vx += (fx - STIFF * s.x - DAMP * s.vx) * dt; s.vy += (fy - STIFF * s.y - DAMP * s.vy) * dt;
  s.x += s.vx * dt; s.y += s.vy * dt;
  s.va += (-STIFF * .7 * s.a - DAMP * .8 * s.va) * dt; s.a += s.va * dt;
  return s;
}

export function setupFloats(home, still) {
  const items = [...home.querySelectorAll('#floats > *')].map(el => ({ el, s: { x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0 }, base: null }));
  const wall = home.querySelector('#wall i'), mouse = { x: -1e4, y: -1e4 };
  let frame = 0, last = 0, held = null;
  const box = it => { const r = it.el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.max(r.width, r.height) / 2, on: r.width > 0 }; };
  const under = e => e.target.closest?.('button,a,input,select,label,article,#logo span') ? null
    : items.map(it => [it, box(it)]).filter(([it, b]) => b.on && !it.gone && Math.hypot(e.clientX - b.x, e.clientY - b.y) < Math.max(b.r * .9, 34)).sort((a, b) => a[1].r - b[1].r)[0]?.[0];

  function wake() { if (!frame && !still() && !home.hidden) { last = performance.now(); frame = requestAnimationFrame(step); } }
  function step(now) {
    frame = 0;
    const dt = Math.min(.03, (now - last) / 1000); last = now;
    let busy = Boolean(held);
    for (const it of items) {
      const b = box(it), s = it.s;
      if (!b.on) continue;
      let fx = 0, fy = 0;
      if (it === held) { s.vx = (held.tx - s.x) * 14; s.vy = (held.ty - s.y) * 14; s.x += s.vx * dt; s.y += s.vy * dt; s.a += (Math.max(-35, Math.min(35, s.vx * .05)) - s.a) * .2; }
      else {
        // Position de repos : la fuite ne dépend pas du déplacement déjà fait.
        const dx = b.x - s.x - mouse.x, dy = b.y - s.y - mouse.y, d = Math.hypot(dx, dy) || 1, reach = REACH + b.r;
        if (d < reach) { const f = (1 - d / reach) * Math.min(1, b.r / 70) * 1700; fx = dx / d * f; fy = dy / d * f; s.va += dx / d * (1 - d / reach) * 260 * dt; }
        spring(s, dt, fx, fy);
      }
      if (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.a) + Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.va) < .6 && !fx && !fy && it !== held) {
        if (it.base !== null) { Object.assign(s, { x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0 }); it.base = null; it.el.style.translate = it.el.style.rotate = ''; }
        continue;
      }
      it.base ??= parseFloat(getComputedStyle(it.el).rotate) || 0;
      it.el.style.translate = `${s.x.toFixed(1)}px ${s.y.toFixed(1)}px`; it.el.style.rotate = `${(it.base + s.a).toFixed(1)}deg`;
      busy = true;
    }
    if (busy) frame = requestAnimationFrame(step);
  }

  function burst(x, y, heart) {
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('i'), t = Math.random() * Math.PI * 2, d = 60 + Math.random() * 90;
      p.className = heart ? 'spark heart' : 'spark';
      p.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(t) * d}px;--dy:${Math.sin(t) * d}px;animation-duration:${.6 + Math.random() * .5}s`;
      p.onanimationend = () => p.remove();
      document.body.append(p);
    }
  }
  function kick(it, x) {
    const b = box(it), side = x < b.x ? 1 : -1;
    it.s.vy -= 900; it.s.vx += side * 260; it.s.va += side * 1900;
    const heart = it.el.className === 'heart';
    burst(b.x, b.y, heart || document.documentElement.dataset.colors === 'orange');
    if (heart) { it.gone = true; it.el.style.visibility = 'hidden'; setTimeout(() => { it.gone = false; it.el.style.visibility = ''; }, 1400); }
    wake();
  }

  addEventListener('pointermove', e => {
    if (home.hidden || still() || e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (held) { held.tx = e.clientX - held.ox; held.ty = e.clientY - held.oy; held.moved ||= Math.hypot(e.clientX - held.sx, e.clientY - held.sy) > 6; }
    home.classList.toggle('grab', Boolean(held || under(e)));
    // La photo de fond suit la souris de quelques pixels.
    if (wall) wall.style.translate = `${(.5 - e.clientX / innerWidth) * 18}px ${(.5 - e.clientY / innerHeight) * 14}px`;
    wake();
  });
  home.addEventListener('pointerdown', e => {
    const it = e.pointerType === 'mouse' && e.button === 0 && !still() && under(e);
    if (!it) return;
    e.preventDefault();
    held = Object.assign(it, { ox: e.clientX - it.s.x, oy: e.clientY - it.s.y, tx: it.s.x, ty: it.s.y, sx: e.clientX, sy: e.clientY, moved: false });
    wake();
  });
  addEventListener('pointerup', e => { const it = held; held = null; if (it && !it.moved) kick(it, e.clientX); });
  addEventListener('pointercancel', () => { held = null; });
  // Au doigt : un toucher fait sauter l'objet, sans gêner le défilement.
  home.addEventListener('click', e => { if (e.pointerType && e.pointerType !== 'mouse' && !still()) { const it = under(e); if (it) kick(it, e.clientX); } });
  document.documentElement.addEventListener('pointerleave', () => { mouse.x = mouse.y = -1e4; });
}
