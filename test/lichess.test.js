import test from 'node:test';
import assert from 'node:assert/strict';
import { challengeOf, ending, plainMove, readLines } from '../js/lichess.js';
import { Chess } from '../vendor/chess.js';
test('le roque « roi vers tour » est remis en roque normal', () => {
  const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), at = s => c.get(s);
  assert.equal(plainMove('e1h1', at), 'e1g1'); assert.equal(plainMove('e1a1', at), 'e1c1'); assert.equal(plainMove('e1g1', at), 'e1g1');
  assert.equal(plainMove('h1h8', at), 'h1h8'); assert.equal(plainMove('a7a8q', at), 'a7a8q');
});
test('fins de partie', () => {
  assert.equal(ending({ status: 'started' }), null); assert.deepEqual(ending({ status: 'aborted' }), { aborted: true });
  assert.deepEqual(ending({ status: 'mate', winner: 'white' }), { r: 'w', reason: 'mate' });
  assert.deepEqual(ending({ status: 'outoftime' }), { r: 'd', reason: 'time' }); assert.deepEqual(ending({ status: 'draw' }), { r: 'd', reason: 'agreed' });
});
test('flux découpé au milieu des lignes et des accents', async () => {
  const bytes = new TextEncoder().encode('{"a":"é"}\n\n{"b":2}'), got = [];
  await readLines(new ReadableStream({ start(c) { for (const b of bytes) c.enqueue(Uint8Array.of(b)); c.close(); } }), x => got.push(x));
  assert.deepEqual(got, [{ a: 'é' }, { b: 2 }]);
});
test('preuve PKCE (exemple de la RFC 7636)', async () => assert.equal(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'));
