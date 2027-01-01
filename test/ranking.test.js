import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeResults, ranking, validResult, versus } from '../js/ranking.js';

const g = (id, w, b, r, at = 1000) => ({ id, at, w: { p: w, n: w.toUpperCase() }, b: { p: b, n: b.toUpperCase() }, r });

test('le classement récompense les victoires et conserve le total de points', () => {
  const t = ranking([g('1', 'a', 'b', 'w', 1), g('2', 'c', 'a', 'b', 2), g('3', 'b', 'c', 'd', 3)]);
  assert.equal(t[0].p, 'a');
  assert.deepEqual([t[0].games, t[0].wins, t[0].losses], [2, 2, 0]);
  assert.equal(Math.round(t.reduce((s, p) => s + p.elo, 0)), 3600);
});
test('le classement ne dépend pas de l’ordre de réception', () => {
  const l = [g('1', 'a', 'b', 'w', 1), g('2', 'b', 'a', 'w', 2), g('3', 'a', 'c', 'd', 3)];
  assert.deepEqual(ranking(l), ranking([...l].reverse()));
});
test('face-à-face vu depuis ma couleur', () => {
  const v = versus([g('1', 'a', 'b', 'w'), g('2', 'b', 'a', 'w'), g('3', 'b', 'a', 'd'), g('4', 'b', 'c', 'w')], 'a');
  assert.deepEqual(v, [{ p: 'b', n: 'B', wins: 1, draws: 1, losses: 1 }]);
});
test('les résultats reçus sont filtrés', () => {
  const mine = [g('1', 'a', 'b', 'w')];
  const r = mergeResults(mine, [g('1', 'b', 'c', 'w'), g('2', 'a', 'b', 'b'), g('3', 'b', 'c', 'w'), { id: 'x' }, null, g('5', 'b', 'b', 'w'), g('6', 'b', 'c', 'z')], 'a');
  assert.deepEqual(r.map(x => x.id), ['1', '3']);
  assert.deepEqual(mergeResults(mine, 'n’importe quoi', 'a'), mine);
  assert.equal(validResult(g('7', 'a', 'b', 'w', Date.now() + 1e9)), false);
});
