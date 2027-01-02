// Fêtes et petits drames : pluie de confettis ou de cœurs, et animation de fin de partie.
const pink = () => document.documentElement.dataset.colors === 'orange';
const on = () => !document.body.classList.contains('still') && !matchMedia('(prefers-reduced-motion:reduce)').matches;
const rand = (a, b) => a + Math.random() * (b - a), pick = list => list[Math.floor(Math.random() * list.length)];

function rain(cls, n, colors) {
  const box = document.createElement('div');
  box.className = 'rain ' + cls; box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < n; i++) {
    const h = document.createElement('i');
    h.style.cssText = `left:${rand(0, 100)}%;--s:${rand(cls ? 9 : 16, cls ? 18 : 46)}px;--r:${cls ? rand(-900, 900) : rand(-40, 40)}deg;animation-delay:${rand(0, 1.6)}s;animation-duration:${rand(2.4, 4.2)}s${colors ? `;background:${pick(colors)}` : ''}`;
    box.append(h);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 6000);
}
// Version coquine : pluie de cœurs.
export function rainHearts() { if (on() && pink()) rain('', 36); }

const SAY = {
  win: [['Victoire !', 'Votre roi fait la fête.'], ['Victoire !', 'Le roi d’en face est tombé de haut.'], ['Victoire !', 'Les pions dansent en votre honneur.']],
  loss: [['Défaite', 'Votre roi a besoin d’une sieste.'], ['Défaite', 'Les pions d’en face se moquent un peu.'], ['Défaite', 'La revanche sera terrible.']],
  draw: [['Égalité !', 'Deux rois, aucun gagnant.']],
};
const SAY_PINK = {
  win: [['Très coquin ! 🍆', 'Tout le monde craque pour votre roi.'], ['Quel charme !', 'Champagne pour tout le monde.']],
  loss: [['Gros bouffon !', 'Votre roi s’est fait avoir comme un débutant.'], ['Gros bouffon !', 'Votre roi rentre seul ce soir.']],
  draw: [['C’est compliqué…', 'Deux rois, et aucun n’a conclu.']],
};
let now = null;
// what : 'win', 'loss' ou 'draw'. color : mon camp. place : élément qui contient l'échiquier.
export function finale(what, color, place) {
  now?.remove(); now = null;
  if (!on()) return;
  const love = pink(), other = color === 'w' ? 'b' : 'w', [title, text] = pick((love ? SAY_PINK : SAY)[what]);
  const pc = (k, cls, css = '') => `<b class="pc ${k} ${cls}" style="${css}"></b>`, toy = (k, css) => `<i class="${k}" style="${css}"></i>`;
  const row = (c, cls) => Array.from({ length: 6 }, (_, i) => pc(c + 'p', cls, `left:${4 + i * 16}%;animation-delay:${i * .12}s`)).join('');
  const box = now = document.createElement('div');
  box.className = 'fin ' + what; box.setAttribute('aria-hidden', 'true'); box.dataset.board = place.firstElementChild.dataset.board;
  box.innerHTML = `<div class="stage">${{
    win: pc(color + 'k', 'hero') + pc(other + 'k', 'fall') + row(color, 'dance') + (love ? toy('mask', 'width:25%;left:13.5%;top:28%') + toy('flute', 'width:11%;left:48%;top:3%') + toy('rose', 'width:13%;right:7%;top:3%') : '<i class="rays"></i>'),
    loss: (love ? toy('heart broken', 'width:28%;left:36%;top:2%') + toy('heart broken right', 'width:28%;left:36%;top:2%') : '<i class="cloud"></i>' + Array.from({ length: 9 }, (_, i) => `<i class="drop" style="left:${33 + i * 4}%;animation-delay:${(i * 7 % 9) / 10}s"></i>`).join('')) + pc(color + 'k', 'sad') + row(other, 'dance'),
    draw: pc('wk', 'bump') + pc('bk', 'bump right'),
  }[what]}</div><p><strong>${title}</strong><span>${text}</span></p>`;
  place.append(box);
  if (what === 'win') { if (love) rain('', 44); else rain('paper', 80, ['#ffc83d', '#ff5b4a', '#4fd1a5', '#5b8cff', '#fff', '#c58bff']); }
  if (what === 'loss' && love) rain('petals', 34);
  setTimeout(() => { box.classList.add('bye'); setTimeout(() => { box.remove(); if (now === box) now = null; }, 500); }, 4800);
}
