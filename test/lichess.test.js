import test from 'node:test';
import assert from 'node:assert/strict';
import { challengeOf, cleanName, ending, plainMove, readChallenge, readLines } from '../js/lichess.js';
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
test('nom de joueur et défi reçu', () => {
  assert.equal(cleanName(' @Zoe_12 '), 'zoe_12'); assert.equal(cleanName('a b'), null); assert.equal(cleanName('<b>'), null); assert.equal(cleanName('x'), null);
  const e = over => ({ type: 'challenge', compat: { board: true }, challenge: { id: 'abc', challenger: { id: 'zoe', name: 'Zoe', rating: 1500 }, variant: { key: 'standard' }, rated: true, color: 'white', timeControl: { type: 'clock', limit: 600, increment: 5 }, ...over } });
  assert.deepEqual(readChallenge(e(), 'moi'), { id: 'abc', from: 'zoe', name: 'Zoe', elo: 1500, color: 'w', rated: true, time: '10 min + 5 s' });
  assert.equal(readChallenge(e(), 'zoe'), null); assert.equal(readChallenge(e({ variant: { key: 'atomic' } }), 'moi'), null);
  assert.equal(readChallenge(e({ timeControl: { type: 'unlimited' } }), 'moi'), null); assert.equal(readChallenge({ ...e(), compat: { board: false } }, 'moi'), null);
});
