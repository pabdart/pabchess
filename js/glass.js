// Verre liquide : chaque surface reçoit sa propre lentille, calculée à sa taille. Les bords dévient ce qui
// passe derrière, comme un verre bombé, avec un léger décalage des couleurs. Chromium seulement ; ailleurs, le flou suffit.
const NS = 'http://www.w3.org/2000/svg', BEND = 46;

// Carte de déviation d'un rectangle arrondi (rouge : horizontal, vert : vertical, 128 : aucun effet).
export function lensMap(w, h, radius, bezel) {
  const px = new Uint8ClampedArray(w * h * 4), r = Math.min(radius, w / 2, h / 2);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) {
    const cx = x + .5 - w / 2, cy = y + .5 - h / 2, qx = Math.abs(cx) - (w / 2 - r), qy = Math.abs(cy) - (h / 2 - r);
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
    const depth = r - len - Math.min(Math.max(qx, qy), 0);
    // Direction vers le bord le plus proche.
    let nx = 0, ny = 0;
    if (len > 0) { nx = ox / len * Math.sign(cx); ny = oy / len * Math.sign(cy); } else if (qx > qy) nx = Math.sign(cx); else ny = Math.sign(cy);
    const t = Math.min(1, Math.max(0, 1 - depth / bezel)), m = 1 - Math.sqrt(1 - t * t);
    px[k] = 128 - nx * m * 127; px[k + 1] = 128 - ny * m * 127; px[k + 2] = 128; px[k + 3] = 255;
  }
  return px;
}

function el(name, attrs, ...kids) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
}
export function setupGlass(svg, surfaces) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  for (const target of surfaces) {
    const id = `glass-${target.id}`, image = el('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'map' });
    // Rouge, vert et bleu sont déviés un peu différemment : c'est la frange irisée du bord.
    const pass = (i, scale) => [
      el('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale, xChannelSelector: 'R', yChannelSelector: 'G', result: `d${i}` }),
      el('feColorMatrix', { in: `d${i}`, values: [0, 1, 2].map(c => c === i ? [0, 1, 2, 3, 4].map(n => +(n === i)).join(' ') : '0 0 0 0 0').join(' ') + ' 0 0 0 1 0', result: `c${i}` })];
    const filter = el('filter', { id, x: 0, y: 0, width: 1, height: 1, 'color-interpolation-filters': 'sRGB' }, image,
      ...pass(0, BEND * 1.12), ...pass(1, BEND), ...pass(2, BEND * .88),
      el('feBlend', { in: 'c0', in2: 'c1', mode: 'screen', result: 'rg' }), el('feBlend', { in: 'rg', in2: 'c2', mode: 'screen' }));
    svg.append(filter);
    let last = '';
    new ResizeObserver(() => {
      const w = target.offsetWidth, h = target.offsetHeight;
      if (!w || !h || last === w + 'x' + h) return;
      last = w + 'x' + h;
      // La carte est calculée en demi-taille : elle est lisse, l'agrandir ne se voit pas.
      canvas.width = Math.ceil(w / 2); canvas.height = Math.ceil(h / 2);
      ctx.putImageData(new ImageData(lensMap(canvas.width, canvas.height, parseFloat(getComputedStyle(target).borderRadius) / 2, Math.min(11, h / 5)), canvas.width, canvas.height), 0, 0);
      image.setAttribute('width', w); image.setAttribute('height', h); image.setAttribute('href', canvas.toDataURL());
      target.style.setProperty('--lens', `url(#${id})`);
    }).observe(target);
  }
}
