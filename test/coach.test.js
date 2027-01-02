import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { follow, plan, tactic, winOn } from '../js/ideas.js';
import { coach, lessons } from '../js/coach.js';

const key = (fen, ...pv) => tactic(fen, pv)?.key ?? null;

test('idées tactiques', () => {
  assert.equal(key('4k3/8/2n5/8/8/8/4B3/4K3 w - - 0 1', 'e2b5'), 'clouage');
  assert.equal(key('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7', 'e8d7', 'c7a8'), 'fourchette');
  assert.equal(key('4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4f6'), 'double');
  assert.equal(key('4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4c5'), 'decouverteEchec');
  assert.equal(key('6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', 'e1e8'), 'corridor');
  assert.equal(key('4k3/8/8/3n4/8/8/8/K2R4 w - - 0 1', 'd1d5'), 'prise');
  assert.equal(key('4k3/8/8/8/8/8/8/K2R4 w - - 0 1', 'd1d5'), null);
});
test('pas de fausse annonce', () => {
  // Cavalier qui « fourche » mais se fait prendre ; clouage déjà en place.
  assert.equal(key('r3k3/1b1q4/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7', 'd7c7'), null);
  assert.equal(key('4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1', 'b5a4'), null);
});
test('échanges et suites', () => {
  assert.equal(winOn(new Chess('4k3/8/4p3/3n4/8/8/8/K2R4 w - - 0 1'), 'd5', 'w'), 0);
  assert.equal(follow('4k3/8/4p3/3n4/8/8/8/K2R4 w - - 0 1', ['d1d5', 'e6d5']).gain, -2);
});
test('plans', () => {
  assert.equal(plan('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', 'e1g1').key, 'roque');
  assert.equal(plan(new Chess().fen(), 'g1f3').key, 'developper');
  assert.equal(plan(new Chess().fen(), 'a2a3'), null);
});
const miss = (over = {}) => {
  const before = '4k3/8/2n5/8/8/8/P3B3/4K3 w - - 0 1', m = new Chess(before).move('a3');
  return { ...m, uci: m.lan, cls: 'mistake', isBest: false, score: { cp: 0 }, best: { pv: ['e2b5'], score: { cp: 200 } }, reply: ['e8d8'], ...over };
};
test('explications', () => {
  const t = coach(miss(), { me: 'w' });
  assert.equal(t.text, 'Vous avez oublié un clouage, avec Fb5, qui cloue le cavalier c6 devant le roi.');
  assert.ok(t.tip && t.loud);
  assert.match(coach(miss(), { me: 'b' }).text, /^L’adversaire a oublié/);
  assert.match(coach(miss()).text, /^Les Blancs ont oublié/);
  const [l] = lessons([miss(), miss()], 'w');
  assert.deepEqual([l.work, l.missed, l.theme], ['les clouages', 2, 'pin']);
  assert.equal(lessons([miss()], 'b').length, 0);
});
