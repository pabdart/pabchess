// Drapeaux affichés à côté des pseudos.
const ISO = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
// Nations du Royaume-Uni (chez chess.com : XE, XS, XW) et drapeaux sans pays de Lichess.
const MORE = { 'GB-ENG': 'Angleterre', 'GB-SCT': 'Écosse', 'GB-WLS': 'Pays de Galles', _earth: 'Terre', _pirate: 'Pirate', _rainbow: 'Arc-en-ciel' };
const SAME = { XE: 'GB-ENG', XS: 'GB-SCT', XW: 'GB-WLS' };
const SIGN = { _earth: '🌍', _pirate: '🏴‍☠️', _rainbow: '🏳️‍🌈' };
const names = new Intl.DisplayNames(['fr'], { type: 'region' });

// Code connu, ou '' : ce qui vient d'un autre joueur passe toujours par ici.
export function flagCode(raw) {
  const c = SAME[raw] ?? raw;
  return typeof c === 'string' && (ISO.includes(c) || Object.hasOwn(MORE, c)) ? c : '';
}
export const flagName = code => MORE[code] ?? names.of(code);
export function flagEmoji(code) {
  if (SIGN[code]) return SIGN[code];
  if (code.length > 2) return '🏴' + [...code.replace('-', '').toLowerCase()].map(x => String.fromCodePoint(0xE0000 + x.charCodeAt(0))).join('') + '\u{E007F}';
  return [...code].map(x => String.fromCodePoint(0x1F1A5 + x.charCodeAt(0))).join('');
}
export const flagHtml = raw => { const c = flagCode(raw); return c ? `<span class="flag" role="img" aria-label="${flagName(c)}" title="${flagName(c)}">${flagEmoji(c)}</span>` : ''; };
export const flagList = () => [...ISO, 'GB-ENG', 'GB-SCT', 'GB-WLS'].map(c => [c, flagName(c)]).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
