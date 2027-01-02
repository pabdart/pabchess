import test from 'node:test';
import assert from 'node:assert/strict';
import { lensMap } from '../js/glass.js';
test('la lentille dévie vers l’intérieur sur les bords et laisse le centre intact', () => {
  const w = 100, h = 32, m = lensMap(w, h, 16, 10), at = (x, y) => [...m.slice((y * w + x) * 4, (y * w + x) * 4 + 2)];
  assert.deepEqual(at(50, 16), [128, 128]);
  assert.ok(at(0, 16)[0] > 180 && at(99, 16)[0] < 76);
  assert.ok(at(50, 0)[1] > 180 && at(50, 31)[1] < 76);
});
