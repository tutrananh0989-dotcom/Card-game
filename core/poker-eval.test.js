import assert from 'node:assert/strict';
import test from 'node:test';
import { createPokerDeck, evaluatePokerHand } from './poker-eval.js';

const deck = createPokerDeck();
const cards = new Map(deck.map((card) => [card.id, card]));
const hand = (ids) => ids.split(' ').map((id) => cards.get(id));
const evalHand = (ids) => evaluatePokerHand(hand(ids));

test('all kicker slots, category ordering, split hands and wheel rules', () => {
  const checks = [
    ['A-spades K-clubs J-hearts 9-diamonds 7-spades', 'A-clubs K-hearts J-diamonds 9-spades 6-clubs'],
    ['A-spades A-hearts K-spades J-clubs 8-clubs', 'A-diamonds A-clubs K-hearts J-hearts 7-clubs'],
    ['K-spades K-hearts Q-clubs 8-clubs 7-spades', 'K-clubs K-diamonds J-hearts 10-clubs 9-spades'],
    ['A-spades A-hearts K-spades K-hearts 8-clubs', 'A-diamonds A-clubs K-clubs K-diamonds 7-clubs'],
    ['K-spades K-hearts 9-spades 9-hearts A-clubs', 'K-clubs K-diamonds 8-clubs 8-diamonds A-hearts'],
    ['A-spades A-hearts A-diamonds K-hearts 8-clubs', 'A-spades A-hearts A-clubs K-clubs 7-clubs'],
    ['2-spades 3-hearts 4-diamonds 5-hearts 6-clubs', 'A-spades 2-hearts 3-clubs 4-clubs 5-clubs'],
    ['A-spades K-spades Q-spades 8-spades 7-spades', 'A-hearts K-hearts Q-hearts 8-hearts 6-hearts'],
    ['A-spades A-hearts A-diamonds 9-hearts 9-clubs', 'A-spades A-hearts A-clubs 8-clubs 8-hearts'],
    ['Q-spades Q-hearts Q-diamonds Q-clubs A-spades', 'Q-spades Q-hearts Q-diamonds Q-clubs K-hearts'],
    ['2-hearts 3-hearts 4-hearts 5-hearts 6-hearts', 'A-spades 2-spades 3-spades 4-spades 5-spades'],
  ];
  for (const [higher, lower] of checks) assert.ok(evalHand(higher).score > evalHand(lower).score);
  for (const ids of [...checks.map(([higher]) => higher), 'A-clubs K-clubs Q-clubs J-clubs 10-clubs']) {
    const original = hand(ids);
    const swap = { clubs: 'spades', spades: 'clubs', hearts: 'diamonds', diamonds: 'hearts' };
    assert.equal(evaluatePokerHand(original.map((card) => ({ ...card, suit: swap[card.suit] })).reverse()).score,
      evaluatePokerHand(original).score);
  }
  assert.equal(evalHand('A-spades 2-hearts 3-clubs 4-clubs 5-clubs').tiebreak[0], 5);
  assert.equal(evalHand('A-clubs K-clubs Q-clubs J-clubs 10-clubs').name, 'Thùng phá sảnh');
  assert.equal(evaluatePokerHand(hand('A-hearts 7-hearts 8-hearts 9-hearts 10-hearts'), { deckSize: 32 }).name, 'Thùng');
  assert.throws(() => evaluatePokerHand(hand('A-hearts 2-hearts 8-hearts 9-hearts 10-hearts'), { deckSize: 32 }), RangeError);
  assert.throws(() => evalHand('A-spades A-spades 3-clubs 4-clubs 5-clubs'), RangeError);
});

test('seven cards match independent best-five enumeration across seeded hands and shared boards', () => {
  let seed = 9872;
  for (let trial = 0; trial < 2000; trial += 1) {
    const sample = new Set();
    while (sample.size < 7) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      sample.add(deck[Math.floor(seed / 2 ** 32 * 52)]);
    }
    const seven = [...sample];
    let best = 0;
    for (let a = 0; a < 7; a += 1) {
      for (let b = a + 1; b < 7; b += 1) {
        best = Math.max(best, evaluatePokerHand(seven.filter((_, i) => i !== a && i !== b)).score);
      }
    }
    assert.equal(evaluatePokerHand(seven).score, best);
  }
  const board = '10-spades J-spades Q-spades K-spades A-spades';
  assert.equal(evalHand(board + ' 2-hearts 2-clubs').score, evalHand(board + ' A-clubs A-hearts').score);
  assert.deepEqual(evalHand('A-spades A-hearts A-clubs K-spades K-hearts K-clubs Q-hearts').tiebreak, [14, 13]);
  assert.deepEqual(evalHand('A-spades A-hearts K-clubs K-spades Q-hearts Q-clubs J-diamonds').tiebreak, [14, 13, 12]);
});

function frequencies(deckSize) {
  const cards = createPokerDeck(deckSize);
  const counts = Array(9).fill(0);
  for (let a = 0; a < deckSize - 4; a += 1) for (let b = a + 1; b < deckSize - 3; b += 1) {
    for (let c = b + 1; c < deckSize - 2; c += 1) for (let d = c + 1; d < deckSize - 1; d += 1) {
      for (let e = d + 1; e < deckSize; e += 1) {
        counts[evaluatePokerHand([cards[a], cards[b], cards[c], cards[d], cards[e]], { deckSize }).category] += 1;
      }
    }
  }
  return counts;
}

test('enumerates every five-card hand in both decks with exact category frequencies', () => {
  assert.deepEqual(frequencies(32), [53040, 107520, 24192, 10752, 4080, 208, 1344, 224, 16]);
  assert.deepEqual(frequencies(52), [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
});
