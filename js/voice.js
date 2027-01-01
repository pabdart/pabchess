// Commentaire parlé, avec la synthèse vocale du navigateur.
const synth = globalThis.speechSynthesis;
export const canSpeak = Boolean(synth && globalThis.SpeechSynthesisUtterance);
let turn = 0, current = null;

function frenchVoice() {
  const fr = synth.getVoices().filter(v => /^fr/i.test(v.lang));
  return fr.find(v => /natural|google|premium|enhanced|amélioré/i.test(v.name)) || fr.find(v => /^fr.FR/i.test(v.lang)) || fr[0];
}
if (canSpeak) synth.getVoices(); // déclenche le chargement de la liste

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
