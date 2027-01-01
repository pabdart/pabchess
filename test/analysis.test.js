import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { classify, explain, formatScore, gameAccuracy, estimateElo, expandLine, isSacrifice, judgeMove, lineToText, moveAccuracy, negate, parseGame, ratingOf, sanFr, sanSpoken, skillIndex, terminalScore, winProb } from '../js/analysis.js';

const play = (fen, san) => { const m = new Chess(fen).move(san); return { ...m, uci: m.lan }; };
const base = { move: { to: 'e4' }, legalCount: 30, isBook: false, isBest: false, loss: 0, before: 0.5, after: 0.5, second: 0.5, prev: null, sacrifice: false, winsMaterial: false };

test('probabilité de gain', () => {
  assert.equal(winProb({ cp: 0 }), 0.5);
  assert.ok(Math.abs(winProb({ cp: 100 }) - 0.591) < 0.001);
  assert.equal(winProb({ mate: 3 }), 1);
  assert.equal(winProb({ mate: 0 }), 0);
  assert.equal(winProb(negate({ mate: 0 })), 1);
});

test('seuils du classement', () => {
  for (const [loss, cls] of [[0.01, 'excellent'], [0.03, 'good'], [0.07, 'inaccuracy'], [0.15, 'mistake'], [0.3, 'blunder']]) {
    assert.equal(classify({ ...base, loss, after: 0.5 - loss }), cls);
  }
  assert.equal(classify({ ...base, isBest: true }), 'best');
  assert.equal(classify({ ...base, legalCount: 1, loss: 0 }), 'forced');
  assert.equal(classify({ ...base, isBook: true, loss: 0.3 }), 'book');
});

test('brillant, très bon, occasion manquée', () => {
  assert.equal(classify({ ...base, isBest: true, sacrifice: true, after: 0.8, second: 0.6 }), 'brilliant');
  assert.equal(classify({ ...base, isBest: true, sacrifice: true, after: 1, second: 0.99 }), 'best');
  assert.equal(classify({ ...base, isBest: true, second: 0.3 }), 'great');
  assert.equal(classify({ ...base, isBest: true, second: 0.3, prev: { captured: 'n', to: 'e4' } }), 'best');
  assert.equal(classify({ ...base, loss: 0.3, before: 0.85, after: 0.55, prev: { loss: 0.3, to: 'a1' } }), 'miss');
  assert.equal(classify({ ...base, loss: 0.7, before: 0.85, after: 0.15, prev: { loss: 0.3, to: 'a1' } }), 'blunder');
});

test('détection des sacrifices', () => {
  // Partie de l'Opéra, 16. Qb8+!!
  assert.equal(isSacrifice(play('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16', 'Qb8+')), true);
  assert.equal(isSacrifice(play('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'Nf3')), false);
  // Échange équilibré : fou contre cavalier défendu
  assert.equal(isSacrifice(play('r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4', 'Bxc6')), false);
});

test('précision', () => {
  assert.equal(moveAccuracy(0), 100);
  assert.ok(moveAccuracy(0.3) < 30);
  const m = (color, loss, w0, w1) => ({ color, accuracy: moveAccuracy(loss), winWhiteBefore: w0, winWhiteAfter: w1 });
  const moves = [m('w', 0, .5, .5), m('b', .4, .5, .9), m('w', 0, .9, .9), m('b', 0, .9, .9)];
  assert.equal(gameAccuracy(moves, 'w'), 100);
  assert.ok(gameAccuracy(moves, 'b') < 60);
  assert.equal(gameAccuracy([moves[0]], 'b'), null);
});

test('PGN de chess.com avec pendules, et PGN illisible', () => {
  const g = parseGame('[Event "Live Chess"]\n[White "a"]\n[Black "b"]\n\n1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:55]} 2. Nf3 {[%clk 0:09:50]} 1-0\n');
  assert.equal(g.moves.length, 3);
  assert.equal(g.fens.length, 4);
  assert.equal(g.moves[0].clock, 598.1);
  assert.equal(g.headers.White, 'a');
  assert.throws(() => parseGame('1. e4 e9'));
  assert.throws(() => parseGame('[White "a"]\n\n*'));
});

test('mat final : coup noir, score et commentaire', () => {
  const g = parseGame('1. f3 e5 2. g4 Qh4#');
  assert.deepEqual(terminalScore(g.fens[4]), { mate: 0 });
  const m = judgeMove({ move: g.moves[3],
    evalBefore: { lines: [{ score: { mate: 1 }, pv: ['d8h4'] }, { score: { cp: 200 }, pv: ['d7d5'] }] },
    evalAfter: { lines: [{ score: { mate: 0 }, pv: [] }] } });
  assert.equal(m.cls, 'best');
  assert.equal(m.loss, 0);
  assert.equal(m.winWhiteAfter, 0);
  assert.deepEqual(m.choices.map(c => c.score), [{ mate: -1 }, { cp: -200 }]);
  assert.equal(formatScore(m.score), 'mat');
  assert.equal(explain(m).text, 'Échec et mat.');
});

test('coups lus à voix haute', () => {
  const cases = { Nf3: 'Cavalier f3', 'Nbxd7+': 'Cavalier b prend d7, échec', e4: 'Pion e4', exd5: 'Pion e prend d5', 'O-O-O': 'Grand roque',
    'Qh4#': 'Dame h4, échec et mat', 'e8=Q+': 'Pion e8, promotion en dame, échec', R1a3: 'Tour 1 a3', Qh4e1: 'Dame h4 e1' };
  for (const [san, text] of Object.entries(cases)) assert.equal(sanSpoken(san), text);
});

test('niveau Elo', () => {
  const game = loss => Array.from({ length: 30 }, () => ({ color: 'w', cls: 'good', loss, winWhiteBefore: 0.5 }));
  const strong = skillIndex(game(0.005), 'w'), weak = skillIndex(game(0.08), 'w');
  assert.equal(skillIndex(game(0).slice(0, 5), 'w'), null);
  assert.equal(estimateElo([]), null);
  assert.ok(estimateElo([strong]).elo > estimateElo([weak]).elo + 200);
  const one = estimateElo([weak]), ten = estimateElo(Array(10).fill(weak));
  assert.ok(ten.high - ten.low < one.high - one.low);
  assert.ok(ten.elo < one.elo);
});

test('niveau Elo à partir du classement', () => {
  const h = { Site: 'Chess.com', WhiteElo: '1000', BlackElo: '?' };
  assert.deepEqual(ratingOf(h, 'w'), { value: 1000, site: 'chess.com' });
  assert.equal(ratingOf(h, 'b'), null);
  assert.equal(ratingOf({ WhiteElo: '1000' }, 'w'), null);
  // Une partie typique de ce niveau (1000 chess.com, environ 1300 Lichess) ne change rien.
  const typical = 977 + 0.412 * 1300;
  assert.equal(estimateElo([typical], ratingOf(h, 'w')).elo, 1000);
  assert.ok(estimateElo([typical + 300], ratingOf(h, 'w')).elo > 1000);
  assert.ok(estimateElo([typical - 300], ratingOf(h, 'w')).elo < 1000);
  assert.equal(estimateElo([typical], ratingOf(h, 'w')).scale, 'chess.com');
});

test('variante du moteur : s’arrête au premier coup illégal', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert.deepEqual(expandLine(start, ['e2e4', 'e7e5', 'e4e5']).map(m => m.san), ['e4', 'e5']);
});

test('notation française', () => {
  assert.equal(sanFr('Nbxd7+'), 'Cbxd7+');
  assert.equal(sanFr('O-O'), 'O-O');
  assert.equal(sanFr('e8=Q'), 'e8=D');
  assert.equal(lineToText('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'e7e5', 'g1f3']), '1. e4 e5 2. Cf3');
  assert.equal(formatScore({ cp: -130 }), '−1.3');
});
