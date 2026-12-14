import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck, shuffleDeck } from '../../core/deck.js';
import { evaluateVisibleHand } from '../../core/poker-eval.js';
import { arrangeHand, getBotMove, getHint } from './bot.js';
import { applyMove, chiPoints, compareLayouts, createInitialState, evaluateLayout, getValidMoves } from './engine.js';

const deck = createDeck();
const cards = new Map(deck.map((card) => [card.id, card]));
const hand = (ids) => ids.split(' ').map((id) => cards.get(id));
const evaluated = (...chis) => evaluateLayout(chis.map(hand));

test('three-card front allows only rank groups and equal middle/back strength is legal', () => {
  const layout = evaluated('3-clubs 4-clubs 5-clubs', '7-spades 8-spades 9-hearts 10-spades J-hearts',
    '7-hearts 8-hearts 9-spades 10-hearts J-spades');
  assert.equal(layout.hands[0].name, 'Mậu thầu');
  assert.equal(layout.hands[1].score, layout.hands[2].score);
  assert.equal(layout.foul, false);
  const weakMiddle = evaluated('K-clubs K-hearts K-spades', '4-spades 4-hearts 6-clubs 8-diamonds J-clubs',
    'A-spades A-hearts A-clubs Q-clubs Q-diamonds');
  assert.equal(weakMiddle.foul, true);
  const weakBack = evaluated('3-clubs 4-clubs 5-clubs', '7-clubs 8-clubs 9-clubs 10-clubs J-clubs',
    '7-hearts 8-hearts 9-spades 10-hearts J-spades');
  assert.equal(weakBack.foul, true);
  assert.equal(compareLayouts(layout, weakMiddle).points, 6);
  assert.equal(compareLayouts(weakMiddle, weakBack).points, 0);
});

test('detects sảnh rồng, six disjoint pairs, three flushes and three straights', () => {
  const dragon = deck.filter(({ suit }) => suit === 'hearts');
  assert.equal(evaluateLayout(arrangeHand(dragon)).special.name, 'Sảnh rồng');
  const six = hand('3-spades 3-clubs 4-spades 4-clubs 5-spades 5-clubs 6-spades 6-clubs 7-spades 7-clubs 8-spades 8-clubs A-hearts');
  assert.equal(evaluateLayout(arrangeHand(six)).special.name, '6 đôi');
  const flushes = [
    hand('3-clubs 8-clubs A-clubs'), hand('4-hearts 6-hearts 8-hearts 10-hearts A-hearts'),
    hand('3-spades 5-spades 9-spades K-spades A-spades'),
  ];
  assert.equal(evaluateLayout(flushes).special.name, '3 thùng');
  assert.equal(evaluateLayout(arrangeHand(flushes.flat())).special.name, '3 thùng');
  assert.equal(evaluateLayout([flushes[0], flushes[2], flushes[1]]).special, null);
  const straights = [
    hand('A-hearts 2-diamonds 3-clubs'), hand('3-spades 4-hearts 5-diamonds 6-clubs 7-spades'),
    hand('8-spades 9-clubs 10-hearts J-clubs Q-diamonds'),
  ];
  assert.equal(evaluateLayout(straights).special.name, '3 sảnh');
  assert.equal(evaluateLayout(arrangeHand(straights.flat())).special.name, '3 sảnh');
  assert.equal(compareLayouts(evaluateLayout(arrangeHand(dragon)), evaluateLayout(straights)).points, 13);
});

test('per-chi comparison handles ties, royalties and a sweep symmetrically', () => {
  const a = evaluated('3-spades 3-clubs 3-diamonds', '5-spades 5-clubs 5-diamonds 7-clubs 7-hearts',
    '9-spades 9-clubs 9-diamonds 9-hearts A-diamonds');
  const b = evaluated('2-spades 4-clubs 6-diamonds', '4-spades 4-hearts 8-diamonds 10-clubs J-spades',
    '6-clubs 7-diamonds 8-spades 9-hearts 10-diamonds');
  assert.deepEqual(compareLayouts(a, b), { chis: [3, 2, 4], sweep: true, points: 18, reason: 'Sập 3 chi' });
  assert.equal(compareLayouts(b, a).points, -18);
  assert.deepEqual(compareLayouts(a, a).chis, [0, 0, 0]);
  const quad = evaluateVisibleHand(hand('9-spades 9-clubs 9-diamonds 9-hearts A-diamonds'));
  const flush = evaluateVisibleHand(hand('9-spades 10-spades J-spades Q-spades K-spades'));
  assert.deepEqual([chiPoints(1, quad), chiPoints(2, quad), chiPoints(1, flush), chiPoints(2, flush)], [8, 4, 10, 5]);
});

test('the normal turn interface validates dealt IDs and settles all six comparisons', () => {
  let state = createInitialState({ random: () => 0.42 });
  const hint = getHint(state);
  assert.ok(getValidMoves(state).some(({ id }) => id === hint.move.id));
  const invalid = structuredClone(hint.move);
  invalid.layout[0][0] = invalid.layout[1][0];
  assert.throws(() => applyMove(state, invalid), RangeError);
  invalid.layout[0][0] = state.players[1].hand[0].id;
  assert.throws(() => applyMove(state, invalid), RangeError);
  for (let i = 0; i < 4; i += 1) state = applyMove(state, getBotMove(state));
  assert.equal(state.result.comparisons.length, 6);
  assert.equal(state.result.scores.reduce((a, b) => a + b, 0), 0);
  assert.ok(state.players.every(({ evaluation }) => !evaluation.foul));
});

test('500 seeded hands arrange without lủng or missing cards, with p99 below 50 ms', (context) => {
  let seed = 57783;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const timings = [];
  for (let i = 0; i < 500; i += 1) {
    const hand = shuffleDeck(deck, random).slice(0, 13);
    const start = performance.now();
    const arrangement = arrangeHand(hand);
    timings.push(performance.now() - start);
    assert.equal(evaluateLayout(arrangement).foul, false);
    assert.deepEqual(new Set(arrangement.flat()), new Set(hand));
  }
  timings.sort((a, b) => a - b);
  const p99 = timings[494];
  context.diagnostic(`p99 ${p99.toFixed(1)} ms; max ${timings.at(-1).toFixed(1)} ms`);
  assert.ok(p99 < 50, 'p99 should stay below 50 ms.');
});
