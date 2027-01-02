import test from 'node:test';
import assert from 'node:assert/strict';
import { spring } from '../js/floats.js';
test('un objet lancé revient à sa place', () => {
  const s = { x: 300, y: -200, vx: 900, vy: -900, a: 0, va: 1900 };
  for (let i = 0; i < 400; i++) spring(s, 1 / 60);
  for (const k in s) assert.ok(Math.abs(s[k]) < .5, k + s[k]);
});
