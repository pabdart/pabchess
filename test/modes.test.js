import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { MODES, draw, goodSeed, hasMode, modeWin, startFen } from '../js/modes.js';
import { inviteLink, readInvite } from '../js/invite.js';
import { parseGame } from '../js/analysis.js';

test('les 960 placements sont corrects et différents', () => {
  const all = new Set();
  for (let n = 0; n < 960; n++) {
    const row = startFen('hasard', n).split('/')[0], b = [row.indexOf('b'), row.lastIndexOf('b')];
    assert.equal([...row].sort().join(''), 'bbknnqrr');
    assert.equal((b[0] + b[1]) % 2, 1);
    assert.ok(row.indexOf('r') < row.indexOf('k') && row.indexOf('k') < row.lastIndexOf('r'));
    all.add(row);
  }
  assert.equal(all.size, 960);
  assert.equal(startFen('hasard', 518).split('/')[0], 'rnbqkbnr');
});
test('chaque position de départ est jouable et se relit depuis le PGN', () => {
  for (const mode of Object.keys(MODES)) for (const seed of [0, draw(mode), (MODES[mode].seeds ?? 1) - 1]) {
    const fen = startFen(mode, seed), c = new Chess(fen);
    assert.ok(!c.moves().some(m => m.includes('x')), 'prise au premier coup : ' + fen);
    assert.ok(goodSeed(mode, seed) && !c.isCheck() && c.moves().length >= 14, mode);
    c.move('e4');
    const g = parseGame(c.pgn());
    assert.equal(g.fens[0], fen); assert.equal(g.moves.length, 1);
  }
  for (const s of [-1, 960, 1.5, '3', null, undefined]) assert.equal(goodSeed('hasard', s), false);
  assert.ok(!hasMode('constructor', 'ai') && !hasMode('colline', 'ai') && hasMode('colline', 'solo') && !hasMode('avantage', 'friend'));
});
// Au-delà, Stockfish refuse la position et s'arrête.
test('aucune armée ne dépasse ce que Stockfish accepte', () => {
  for (const mode of Object.keys(MODES)) for (let n = 0; n < (MODES[mode].seeds ?? 1); n += mode === 'surprise' ? 37 : 1) {
    const fen = startFen(mode, n).split(' ')[0];
    for (const side of [fen.replace(/[^a-z]/g, ''), fen.replace(/[^A-Z]/g, '').toLowerCase()]) {
      const c = p => side.split(p).length - 1;
      assert.ok(Math.max(0, c('q') - 1) + Math.max(0, c('r') - 2) + Math.max(0, c('b') - 2) + Math.max(0, c('n') - 2) + c('p') <= 8, `${mode} ${fen}`);
    }
  }
});
test('roi de la colline et trois échecs', () => {
  const play = (...m) => { const c = new Chess(); for (const x of m) c.move(x); return c; };
  const hill = play('e4', 'a6', 'Ke2', 'a5', 'Ke3', 'a4', 'Kd4');
  assert.deepEqual(modeWin('colline', hill), { r: 'w', reason: 'hill' });
  assert.equal(modeWin('classique', hill), null);
  assert.equal(modeWin('colline', play('e4')), null);
  const three = play('e4', 'f5', 'Qh5+', 'g6', 'Qxg6+', 'hxg6', 'Bb5', 'a6');
  assert.equal(modeWin('echecs3', three), null);
  three.move('Bxd7+');
  assert.deepEqual(modeWin('echecs3', three), { r: 'w', reason: 'checks' });
});
test('le mode voyage dans le lien d’invitation', () => {
  const t = { '600+0': '' }, place = { protocol: 'https:', origin: 'https://x.y', pathname: '/' }, i = { code: 'ABCDEFGH', name: 'A', time: '600+0', color: 'w' };
  const read = m => readInvite(new URL(inviteLink({ ...i, mode: m }, place)).hash, t).mode;
  assert.equal(read('colline'), 'colline'); assert.equal(read('classique'), undefined); assert.equal(read('avantage'), undefined); assert.equal(read('toString'), undefined);
});
