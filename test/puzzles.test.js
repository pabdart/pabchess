import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Chess } from '../vendor/chess.js';
import { LEVELS, THEMES, currentLevel, isOpen, levelInfo, newScore, parsePuzzles, pickPuzzle, starsFor, streak } from '../js/puzzles.js';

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
test('parcours : difficulté, ouverture des niveaux et étoiles', () => {
  const t = [...Array(LEVELS)].map((_, i) => levelInfo(i + 1));
  for (let k = 1; k < 6; k++) assert.ok(t[k * 10].target > t[k * 10 - 10].target);
  for (const l of t) {
    assert.ok(!l.theme || THEMES[l.theme]);
    const p = pickPuzzle(all, { target: l.target, theme: l.theme });
    assert.ok(Math.abs(p.rating - l.target) <= 150, `${l.n} ${l.theme} ${p.rating}`);
  }
  assert.ok(isOpen({}, 1) && isOpen({}, 10) && !isOpen({}, 2) && !isOpen({}, 11) && !isOpen({}, 20));
  assert.ok(isOpen({ 1: 2 }, 2) && isOpen({ 10: 1 }, 11) && isOpen({ 10: 1 }, 20) && !isOpen({ 10: 1 }, 12));
  assert.ok(!isOpen({ 60: 3 }, 61));
  assert.equal(currentLevel({}), 1); assert.equal(currentLevel({ 1: 3, 10: 1 }), 11); assert.equal(currentLevel({ 60: 1 }), 60);
  assert.deepEqual([3, 2, 1, 0].map(starsFor), [3, 2, 1, 0]);
});
