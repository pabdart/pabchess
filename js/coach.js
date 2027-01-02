// Le coach : dit ce qu'un coup a manqué, ce qu'il a laissé faire, ou le plan qu'il suit. Sert à l'écran et à la voix.
import { BAD, expandLine, negate, sanFr } from './analysis.js';
import { follow, plan, tactic } from './ideas.js';

const PIECE = { p: 'le pion', n: 'le cavalier', b: 'le fou', r: 'la tour', q: 'la dame', k: 'le roi' };
const nm = p => PIECE[p.type] + ('qk'.includes(p.type) ? '' : ' ' + p.square);
const of = p => nm(p).replace(/^le /, 'du ').replace(/^la /, 'de la ');
const fem = p => 'rq'.includes(p.type);
const cap = s => s[0].toUpperCase() + s.slice(1);

// name : nom de l'idée ; how : ce qu'elle fait ; tip : le réflexe à prendre ; theme : exercices correspondants.
export const IDEAS = {
  fourchette: { name: 'une fourchette', work: 'les fourchettes', theme: 'fork', how: t => `qui attaque ${nm(t.targets[0])} et ${nm(t.targets[1])} en même temps`, tip: 'Cherchez les coups qui attaquent deux pièces à la fois, surtout avec le cavalier.' },
  menaces: { name: 'une double attaque', work: 'les doubles attaques', theme: 'fork', how: t => `qui menace ${nm(t.targets[0])} et ${nm(t.targets[1])}`, tip: 'Avant de jouer, demandez-vous ce que l’adversaire menace avec son prochain coup.' },
  clouage: { name: 'un clouage', work: 'les clouages', theme: 'pin', how: t => `qui cloue ${nm(t.targets[0])} devant ${nm(t.targets[1])}`, tip: 'Quand deux pièces adverses sont alignées, pensez à placer un fou, une tour ou la dame sur cette ligne.' },
  enfilade: { name: 'une enfilade', work: 'les enfilades', theme: 'skewer', how: t => `qui attaque ${nm(t.targets[0])}, avec ${nm(t.targets[1])} juste derrière`, tip: 'Regardez toujours ce qui se cache derrière la pièce que vous attaquez.' },
  decouverte: { name: 'une attaque à la découverte', work: 'les attaques à la découverte', theme: 'discoveredAttack', how: t => `qui ouvre la ligne ${of(t.by)} contre ${nm(t.targets[0])}`, tip: 'Repérez vos pièces placées derrière une autre : la déplacer peut ouvrir une attaque.' },
  decouverteEchec: { name: 'un échec à la découverte', work: 'les échecs à la découverte', theme: 'discoveredAttack', how: t => `qui ouvre la ligne ${of(t.by)} contre le roi`, tip: 'Une pièce qui s’écarte avec échec peut aller presque où elle veut : l’adversaire doit d’abord sauver son roi.' },
  double: { name: 'un échec double', work: 'les échecs à la découverte', theme: 'discoveredAttack', how: () => 'où deux pièces donnent échec ensemble', tip: 'Face à un échec double, le roi est obligé de bouger.' },
  prise: { name: 'une pièce gratuite', work: 'les pièces sans défense', theme: 'hangingPiece', how: t => `car ${nm(t.targets[0])} n’est pas défendu${fem(t.targets[0]) ? 'e' : ''}`, tip: 'Avant chaque coup, cherchez les pièces que personne ne défend, chez vous comme en face.' },
  mal: { name: 'un gain de matériel', work: 'les pièces sans défense', theme: 'hangingPiece', how: t => `car ${nm(t.targets[0])} n’est pas assez défendu${fem(t.targets[0]) ? 'e' : ''}`, tip: 'Comptez les attaquants et les défenseurs avant d’échanger.' },
  defenseur: { name: 'la prise du défenseur', work: 'l’élimination du défenseur', theme: 'deflection', how: t => `et ${nm(t.targets[1])} n’a plus personne pour ${fem(t.targets[1]) ? 'la' : 'le'} protéger`, tip: 'Si une pièce est bien défendue, attaquez-vous à celle qui la défend.' },
  piege: { name: 'une pièce enfermée', work: 'les pièces enfermées', theme: 'trappedPiece', how: t => `et ${nm(t.targets[0])} n’a plus de bonne case pour fuir`, tip: 'Vérifiez que vos pièces avancées ont toujours une case de retraite.' },
  corridor: { name: 'un mat du couloir', work: 'les mats du couloir', theme: 'backRankMate', how: () => 'où le roi est bloqué derrière ses pions', tip: 'Avancez un pion devant votre roque pour donner de l’air au roi.' },
  mat: { name: 'un mat immédiat', work: 'les mats en un coup', theme: 'mateIn1', how: () => 'et la partie est finie', tip: 'Commencez toujours par regarder tous les échecs possibles.' },
  promotion: { name: 'une promotion', work: 'les promotions', theme: 'promotion', how: () => 'et le pion devient une nouvelle pièce', tip: 'Un pion proche du bout vaut presque une pièce : poussez-le ou arrêtez-le.' },
};
const PLANS = {
  roque: () => 'met le roi à l’abri et fait entrer une tour en jeu',
  developper: () => 'sort une pièce : au début, chaque coup doit en amener une nouvelle',
  centre: () => 'prend de la place au centre, là où les pièces sont les plus fortes',
  colonne: p => `installe la tour sur une colonne ${p.open ? 'ouverte' : 'à moitié ouverte'}, là où elle est la plus active`,
  passe: () => 'avance un pion passé : plus aucun pion adverse ne peut l’arrêter',
  roi: () => 'active le roi : en finale, c’est une pièce d’attaque',
  sauver: () => 'met en sécurité une pièce attaquée',
  defendre: p => `protège ${nm(p.target)}, alors en danger`,
  attaquer: p => `attaque ${nm(p.target)} et gagne du temps`,
};
const clean = san => san.replace(/[+#]/, '');
const good = m => ['best', 'excellent', 'great', 'brilliant', 'good'].includes(m.cls);
const retakes = (prev, to) => Boolean(prev?.captured) && prev.to === to;

// Ce qu'il y a à dire d'un coup jugé : { missed, allowed, played, better, aim }.
export function readMove(m) {
  const own = m.color === 'w' ? m.score : negate(m.score), had = m.color === 'w' ? m.best.score : negate(m.best.score);
  if (BAD.has(m.cls)) {
    return {
      own, had,
      missed: own.mate > 0 ? null : tactic(m.before, m.best.pv),
      allowed: tactic(m.after, m.reply),
      better: plan(m.before, m.best.pv[0]),
    };
  }
  const played = good(m) ? tactic(m.before, [m.uci, ...(m.reply ?? [])]) : null;
  return { own, had, played, aim: plan(m.before, m.uci) };
}

// prev : coup précédent. me : couleur du joueur suivi ('w', 'b' ou null). say : façon de nommer les coups.
// Renvoie { text, tip, ideas, key } ; key : idée principale, pour ne pas la répéter à voix haute.
export function coach(m, { me = null, say = sanFr, prev = null } = {}) {
  const r = readMove(m), mine = m.color === me, side = m.color === 'w' ? 'les Blancs' : 'les Noirs', rival = m.color === 'w' ? 'les Noirs' : 'les Blancs';
  const who = !me ? cap(side) : mine ? 'Vous' : 'L’adversaire', foe = !me ? rival : mine ? 'l’adversaire' : 'vous';
  const verb = (you, one, many) => !me ? many : mine ? you : one;
  const shot = t => `${IDEAS[t.key].name}, ${t.later ? 'un peu plus loin, ' : ''}avec ${say(clean(t.move.san))}, ${IDEAS[t.key].how(t)}`;
  const first = () => { const [x] = expandLine(m.before, m.best.pv.slice(0, 1)); return x ? say(clean(x.san)) : ''; };
  const text = []; let key = null, tip = '';
  if (BAD.has(m.cls)) {
    const { missed, allowed, better, own, had } = r;
    if (had.mate > 1 && !(own.mate > 0)) { text.push(`${who} ${verb('aviez', 'avait', 'avaient')} un mat en ${had.mate} coups, en commençant par ${first()}.`); key = 'mat'; }
    else if (missed && !missed.later && retakes(prev, missed.move.to)) text.push(`Il fallait reprendre avec ${first()}.`);
    else if (missed) {
      text.push(`${who} ${verb('avez', 'a', 'ont')} oublié ${shot(missed)}.` + (missed.later ? ` Il fallait commencer par ${first()}.` : ''));
      key = missed.key;
    }
    if (own.mate < 0) text.push(`Ce coup permet un mat en ${-own.mate === 1 ? 'un coup' : -own.mate + ' coups'}.`);
    else if (allowed) { text.push(`${text.length ? 'En plus, ce' : 'Ce'} coup laisse ${foe === 'vous' ? 'pour vous' : `à ${foe}`.replace('à les', 'aux')} ${shot(allowed)}.`); key ??= allowed.key; }
    else if (follow(m.after, m.reply ?? []).gain >= 2) text.push('Ce coup perd du matériel.');
    if (key) tip = IDEAS[key].tip;
    if (!missed && !(had.mate > 1 && !(own.mate > 0))) {
      const why = better && better.key !== plan(m.before, m.uci)?.key;
      text.push(why ? `Mieux valait ${first().replace(/^(Petit|Grand) roque/, x => 'le ' + x.toLowerCase())}, qui ${PLANS[better.key](better)}.` : `${first()} était plus fort.`);
      key ??= why ? 'plan-' + better.key : null;
    }
    return { text: text.join(' '), tip: mine || !me ? tip : '', key, ideas: r, loud: true };
  }
  if (m.cls === 'brilliant') return { text: 'Un sacrifice qui fonctionne : donner du matériel pour une attaque plus forte.', tip: '', key: 'sacrifice', ideas: r, loud: true };
  if (r.played && !r.played.later && !retakes(prev, m.to)) {
    const t = r.played, i = IDEAS[t.key];
    return { text: `${mine || !me ? 'Bien vu' : 'Bien joué par l’adversaire'} : ${i.name}, ${i.how(t)}.`, tip: '', key: t.key, ideas: r, loud: true };
  }
  if (m.cls === 'great') return { text: 'C’était le seul bon coup ici.', tip: '', key: 'seul', ideas: r, loud: true };
  if (r.aim) return { text: `Ce coup ${PLANS[r.aim.key](r.aim)}.`, tip: '', key: 'plan-' + r.aim.key, ideas: r, loud: false };
  return { text: '', tip: '', key: null, ideas: r, loud: false };
}

// Bilan d'un camp : les idées manquées ou laissées à l'adversaire, les plus fréquentes d'abord.
export function lessons(moves, color) {
  const sum = new Map();
  for (const m of moves) {
    if (m.color !== color || !BAD.has(m.cls)) continue;
    const { missed, allowed } = readMove(m);
    for (const [t, k] of [[missed, 'missed'], [allowed, 'allowed']]) {
      if (!t) continue;
      const i = IDEAS[t.key], x = sum.get(i.work) ?? { work: i.work, theme: i.theme, tip: i.tip, missed: 0, allowed: 0, ply: moves.indexOf(m) + 1 };
      x[k]++; sum.set(i.work, x);
    }
  }
  return [...sum.values()].sort((a, b) => b.missed + b.allowed - a.missed - a.allowed).slice(0, 3);
}
