import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { flagCode, flagEmoji, flagHtml, flagList } from '../js/flags.js';
import { captures } from '../js/captures.js';
test('drapeaux : codes connus seulement', () => {
  assert.equal(flagEmoji('FR'), '🇫🇷');
  assert.equal(flagEmoji(flagCode('XE')), '🏴󠁧󠁢󠁥󠁮󠁧󠁿');
  for (const bad of ['<b>', 'ZZ', '', null, undefined, {}, '_lichess', 'constructor', 'toString']) assert.equal(flagHtml(bad), '');
  assert.ok(flagList().length > 240 && flagList().some(([c, n]) => c === 'FR' && n === 'France'));
});
test('pièces prises et avance', () => {
  const c = new Chess();
  for (const m of ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxg2', 'Bxg2']) c.move(m);
  assert.deepEqual(captures(c), { w: { taken: ['q', 'p'], lead: 8 }, b: { taken: ['p', 'p'], lead: 0 } });
  const p = new Chess();
  for (const m of ['a4', 'b5', 'axb5', 'a6', 'bxa6', 'Nc6', 'a7', 'Rb8', 'a8=Q']) p.move(m);
  assert.deepEqual(captures(p).w, { taken: ['p', 'p'], lead: 10 });
});
