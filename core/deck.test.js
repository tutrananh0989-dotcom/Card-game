import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck, getCardId, getCardLabel, getRankValue, shuffleDeck } from './deck.js';

test('the deck has every rank once per suit and 52 unique card IDs', () => {
  const deck = createDeck();
  const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((card) => card.id)).size, 52);
  for (const suit of ['spades', 'clubs', 'diamonds', 'hearts']) {
    const cards = deck.filter((card) => card.suit === suit);
    assert.deepEqual(cards.map((card) => card.rank), ranks);
    assert.deepEqual(cards.map((card) => card.id), ranks.map((rank) => `${rank}-${suit}`));
  }
});

test('each call creates independent cards', () => {
  const first = createDeck();
  first[0].rank = 'A';
  assert.equal(createDeck()[0].rank, '2');
});

test('card helpers use Vietnamese suit labels and the base 2-to-ace rank order', () => {
  assert.equal(getCardId('A', 'spades'), 'A-spades');
  assert.equal(getCardLabel({ rank: 'A', suit: 'spades' }), 'A Bích');
  assert.equal(getCardLabel({ rank: 'J', suit: 'clubs' }), 'J Chuồn');
  assert.equal(getCardLabel({ rank: 'Q', suit: 'diamonds' }), 'Q Rô');
  assert.equal(getCardLabel({ rank: 'K', suit: 'hearts' }), 'K Cơ');
  assert.deepEqual(['2', '10', 'J', 'Q', 'K', 'A'].map(getRankValue), [2, 10, 11, 12, 13, 14]);
  assert.equal(getRankValue('Joker'), undefined);
});

test('Fisher–Yates uses the full remaining range and preserves the input', () => {
  const deck = Object.freeze(['a', 'b', 'c', 'd']);
  assert.deepEqual(shuffleDeck(deck, () => 0), ['b', 'c', 'd', 'a']);
  const unchanged = shuffleDeck(deck, () => 0.999);
  assert.deepEqual(unchanged, deck);
  assert.notEqual(unchanged, deck);
  assert.deepEqual(deck, ['a', 'b', 'c', 'd']);
});

test('shuffling retains every card and handles decks shorter than two cards', () => {
  const deck = createDeck();
  const shuffled = shuffleDeck(deck, () => 0.42);
  assert.deepEqual(new Set(shuffled), new Set(deck));
  assert.notDeepEqual(shuffled, deck);
  const unexpectedRandom = () => assert.fail('The shuffle does not need randomness here.');
  assert.deepEqual(shuffleDeck([], unexpectedRandom), []);
  assert.deepEqual(shuffleDeck([deck[0]], unexpectedRandom), [deck[0]]);
});
