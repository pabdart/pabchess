// Version coquine : rideau d'ouverture et pluie de cœurs.
const on = () => document.documentElement.dataset.colors === 'orange' && !document.body.classList.contains('still') && !matchMedia('(prefers-reduced-motion:reduce)').matches;

export function openCurtain() {
  const c = document.getElementById('curtain');
  if (!on()) return;
  c.hidden = true; void c.offsetWidth; c.hidden = false;
  clearTimeout(openCurtain.timer);
  openCurtain.timer = setTimeout(() => { c.hidden = true; }, 2600);
}
export function rainHearts() {
  if (!on()) return;
  const box = document.createElement('div');
  box.className = 'rain'; box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 36; i++) {
    const h = document.createElement('i');
    h.style.cssText = `left:${Math.random() * 100}%;--s:${16 + Math.random() * 30}px;--r:${Math.random() * 80 - 40}deg;animation-delay:${Math.random() * 1.6}s;animation-duration:${2.4 + Math.random() * 1.8}s`;
    box.append(h);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 6000);
}
