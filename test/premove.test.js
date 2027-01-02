import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { premoves, preview } from '../js/premove.js';
const to = (c, s) => premoves(c, s).map(m => m.to).sort().join(' ');
test('cases des coups prévus', () => {
  const c = new Chess();
  assert.equal(to(c, 'e2'), 'd3 e3 e4 f3');
  assert.equal(to(c, 'g1'), 'e2 f3 h3');
  assert.equal(to(c, 'e1'), 'c1 d1 d2 e2 f1 f2 g1');
  assert.equal(premoves(c, 'a1').length, 13);
  assert.ok(!to(c, 'd1').includes('e8') && premoves(c, 'd1').find(m => m.to === 'd7').captured === 'p' && premoves(c, 'd1').find(m => m.to === 'd2').own);
  assert.equal(premoves(new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'), 'a7')[0].lan, 'a7a8q');
});
test('position après plusieurs coups prévus', () => {
  const c = new Chess(); c.move('e4');
  const f = preview(c.fen(), ['e7e5', 'g8f6', 'f8c5', 'e8g8'], 'b');
  assert.equal(f, 'rnbq1rk1/pppp1ppp/5n2/2b1p3/4P3/8/PPPP1PPP/RNBQKBNR b KQ - 0 1');
  assert.equal(new Chess(f).get('g8').type, 'k');
  assert.match(preview('4k3/P7/8/8/8/8/8/4K3 b - - 0 1', ['a7a8q', 'a8a1'], 'w'), /^4k3\/8\/8\/8\/8\/8\/8\/Q3K3 w/);
  assert.match(preview(new Chess().fen(), ['h1h3'], 'w'), / Qkq /);
});
