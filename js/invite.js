// Lien d'invitation : tout est après le #, que le navigateur n'envoie pas au site.
import { isCode } from './net.js';
import { hasMode } from './modes.js';
const SITE = 'https://pabdart.github.io/pabchess/';

// place : l'adresse de la page. Depuis l'extension, le lien mène au site, que tout le monde peut ouvrir.
export function inviteLink({ code, name, time, color, mode = 'classique' }, place = location) {
  const base = /^https?:$/.test(place.protocol) ? place.origin + place.pathname : SITE;
  return `${base}#${new URLSearchParams({ ami: code, de: name, temps: time, couleur: color, ...(mode === 'classique' ? {} : { mode }) })}`;
}
// Invitation lue dans l'adresse, ou null. color : la couleur de celui qui invite.
export function readInvite(hash, times) {
  const q = new URLSearchParams(String(hash).replace(/^#/, '')), code = q.get('ami');
  if (!isCode(code)) return null;
  const time = Object.hasOwn(times, q.get('temps')) ? q.get('temps') : '600+0', color = ['w', 'b', 'r'].includes(q.get('couleur')) ? q.get('couleur') : 'r';
  const mode = q.get('mode');
  return { code, name: (q.get('de') || '').trim().slice(0, 25) || 'Un ami', time, color, ...(mode !== 'classique' && hasMode(mode, 'friend') ? { mode } : {}) };
}
