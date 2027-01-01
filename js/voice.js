// Commentaire parlé, avec la synthèse vocale du navigateur.
const synth = globalThis.speechSynthesis;
export const canSpeak = Boolean(synth && globalThis.SpeechSynthesisUtterance);
let turn = 0, current = null;

// Voix françaises, les plus agréables d'abord : féminines, puis de meilleure qualité.
const FEMALE = /audrey|aur[ée]lie|am[ée]lie|marie|virginie|julie|hortense|denise|[ée]lo[ïi]se|vivienne|brigitte|c[ée]line|sylvie|chantal|charline|ariane|coralie|jacqueline|jos[ée]phine|yvette|google|female|femme/i;
const GOOD = /premium|enhanced|am[ée]lior|natural|online|siri/i;
const ODD = /eddy|flo\b|grand|reed|rocko|sandy|shelley|compact/i; // voix fantaisie de macOS
const score = v => (ODD.test(v.name + v.voiceURI) ? -10 : 0) + (FEMALE.test(v.name) ? 4 : 0)
  + (GOOD.test(v.name + v.voiceURI) ? 3 : 0) + (/google/i.test(v.name) ? 1 : 0) + (/^fr.FR/i.test(v.lang) ? 1 : 0);
const frenchVoices = () => synth.getVoices().filter(v => /^fr/i.test(v.lang)).sort((x, y) => score(y) - score(x));
let chosen = '';
const frenchVoice = () => { const all = frenchVoices(); return all.find(v => v.voiceURI === chosen) || all[0]; };
export const useVoice = uri => { chosen = uri; };
// La liste des voix arrive parfois après le chargement de la page.
export function onVoices(fn) {
  const send = () => fn(frenchVoices());
  synth.addEventListener?.('voiceschanged', send);
  send();
}

export function hush() { turn++; current = null; if (canSpeak) synth.cancel(); }

// Lit un texte, en coupant le précédent. onEnd n'est appelé que si rien d'autre n'a pris la parole.
export function say(text, onEnd, onError) {
  hush();
  const mine = turn;
  const u = current = new SpeechSynthesisUtterance(text); // gardé en mémoire : sinon Chrome peut perdre « end »
  u.lang = 'fr-FR';
  const v = frenchVoice();
  if (v) u.voice = v;
  // Certains navigateurs n'envoient jamais « end » : on reprend la main après un délai large.
  const timer = setTimeout(() => finish(), 5000 + text.length * 150);
  const finish = err => {
    clearTimeout(timer);
    if (mine !== turn) return;
    turn++;
    if (err) onError?.(err); else onEnd?.();
  };
  u.onend = () => finish();
  u.onerror = e => finish(e.error || 'erreur');
  synth.speak(u);
}
