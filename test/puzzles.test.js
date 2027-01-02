import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Chess } from '../vendor/chess.js';
import { THEMES, newScore, parsePuzzles, pickPuzzle, streak } from '../js/puzzles.js';

const all = parsePuzzles(JSON.parse(await readFile(new URL('../data/puzzles.json', import.meta.url))));

test('tous les problèmes sont jouables et se terminent par un coup du joueur', () => {
  assert.ok(all.length > 1000);
  assert.equal(new Set(all.map(p => p.id)).size, all.length);
  for (const p of all) {
    const c = new Chess(p.fen);
    for (const m of p.moves) c.move(m);
    assert.equal(p.moves.length % 2, 0);
    assert.ok(p.themes.length && p.themes.every(t => THEMES[t]));
    if (p.themes.some(t => t.startsWith('mateIn'))) assert.ok(c.isCheckmate());
  }
});
test('chaque thème couvre plusieurs niveaux', () => {
  for (const t of Object.keys(THEMES)) assert.ok(all.filter(p => p.themes.includes(t)).length >= 50, t);
});
test('le problème choisi suit le niveau et le thème, sans répétition', () => {
  for (const target of [600, 1200, 2000]) assert.ok(Math.abs(pickPuzzle(all, { target }).rating - target) <= 100);
  const seen = [];
  for (let i = 0; i < 60; i++) { const p = pickPuzzle(all, { target: 1200, theme: 'fork', seen }); assert.ok(p.themes.includes('fork') && !seen.includes(p.id)); seen.push(p.id); }
  const two = all.slice(0, 2);
  assert.ok(pickPuzzle(two, { target: 1000, seen: two.map(p => p.id) }));
  assert.equal(pickPuzzle([], { target: 1000 }), null);
});
test('le score monte et descend', () => {
  assert.equal(newScore(1000, 1000, true, 0), 1030);
  assert.equal(newScore(1000, 1000, false, 50), 988);
  assert.equal(newScore(100, 2000, false, 0), 100);
});
test('série de jours', () => {
  assert.equal(streak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01'), 3);
  assert.equal(streak(['2026-12-30', '2026-12-31'], '2027-01-01'), 2);
  assert.equal(streak(['2026-12-29'], '2027-01-01'), 0);
});
