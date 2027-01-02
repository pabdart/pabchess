import test from 'node:test';
import assert from 'node:assert/strict';
import { placePhoto } from '../js/photo.js';
test('la photo couvre la fenêtre, puis se déplace et se réduit', () => {
  assert.deepEqual(placePhoto(1000, 500, 1000, 800), { w: 1600, h: 800, left: -300, top: 0, edges: [false, false, false, false] });
  const right = placePhoto(1000, 800, 1000, 800, { x: 1 });
  assert.equal(right.left, 350); assert.deepEqual(right.edges, [false, false, false, true]);
  const small = placePhoto(1000, 800, 1000, 800, { zoom: .5, x: -1 });
  assert.equal(small.left, -100 + 0); assert.ok(small.edges[1]);
});
