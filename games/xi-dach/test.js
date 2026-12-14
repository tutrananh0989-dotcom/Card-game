import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { applyMove, createInitialState, getBotMove, getHint, getValidMoves } from './index.js';
import { compareHands, evaluateHand } from './engine.js';

const cards = new Map(createDeck().map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));
const score = (...ids) => evaluateHand(hand(...ids));

function scenario(hands, deck = [], currentPlayerIndex = 0, dealerIndex = 0) {
  return {
    players: hands.map((hand, index) => ({ name: index === 0 ? 'Bạn' : `Bot ${index}`, hand })),
    deck, dealerIndex, currentPlayerIndex, comparisons: [], log: [],
  };
}

test('Át values change with hand size and the total stays as high as possible without Quắc', () => {
  assert.equal(score('A-spades', '8-hearts').points, 19);
  assert.equal(score('A-spades', '2-hearts', '7-clubs').points, 19);
  assert.equal(score('A-spades', '8-hearts', '6-clubs').points, 15);
  assert.equal(score('A-spades', '2-hearts', '3-clubs', '4-clubs').points, 10);
  assert.deepEqual(score('A-spades', 'A-diamonds', 'Q-clubs'), { kind: 'normal', points: 21 });
  assert.deepEqual(score('Q-spades', 'K-hearts', 'A-clubs', '2-hearts'), { kind: 'bust', points: 23 });
});

test('hand precedence, lower Ngũ Linh totals, ordinary ties and double Quắc', () => {
  const doubleAce = score('A-spades', 'A-hearts');
  const natural = score('A-clubs', 'J-hearts');
  const fiveLow = score('A-diamonds', '2-clubs', '3-clubs', '4-clubs', '5-clubs');
  const fiveHigh = score('2-spades', '3-spades', '4-spades', '5-spades', '6-spades');
  const normal = score('Q-hearts', '5-hearts', '6-hearts');
  const bust = score('10-clubs', '9-hearts', '6-diamonds');
  assert.equal(compareHands(doubleAce, natural), 1);
  assert.equal(compareHands(natural, fiveLow), 1);
  assert.equal(compareHands(fiveLow, fiveHigh), 1);
  assert.equal(compareHands(fiveHigh, normal), 1);
  assert.equal(compareHands(normal, bust), 1);
  assert.equal(compareHands(normal, normal), 0);
  assert.equal(compareHands(bust, bust), -1);
});

test('Nhà con needs 16 to Dằn and Nhà cái needs 15 to Xét bài', () => {
  const hands = [hand('10-spades', '5-hearts'), hand('Q-clubs', '6-hearts'),
    hand('9-clubs', '5-clubs'), hand('K-hearts', '5-diamonds')];
  const deck = hand('6-spades');
  assert.deepEqual(getValidMoves(scenario(hands, deck, 3)).map(({ id }) => id), ['draw']);
  assert.ok(getValidMoves(scenario(hands, deck, 1)).some(({ id }) => id === 'stand'));
  assert.deepEqual(getValidMoves(scenario(hands, deck, 2, 2)).map(({ id }) => id), ['draw']);
  const dealer = scenario(hands, deck);
  assert.deepEqual(getValidMoves(dealer).map(({ id }) => id), ['draw', 'inspect-all', 'inspect-1', 'inspect-2', 'inspect-3']);
});

test('individual examination reveals one player and locks their result before another draw', () => {
  const initial = scenario([
    hand('10-spades', '5-hearts'), hand('Q-clubs', '6-hearts'),
    hand('9-clubs', '8-clubs'), hand('K-hearts', '9-diamonds'),
  ], hand('6-spades'));
  const inspected = applyMove(initial, { id: 'inspect-1', target: 3 });
  assert.equal(inspected.comparisons[0].index, 1);
  assert.equal(inspected.comparisons[0].outcome, 1);
  assert.ok(inspected.players[1].revealed);
  assert.equal(inspected.players[2].revealed, undefined);
  assert.throws(() => applyMove(inspected, { id: 'inspect-1' }), RangeError);
  const drawn = applyMove(inspected, { id: 'draw' });
  const final = applyMove(drawn, { id: 'inspect-all' });
  assert.deepEqual(final.comparisons.map(({ outcome }) => outcome), [1, -1, -1]);
  assert.deepEqual(final.comparisons.map(({ dealerScore }) => dealerScore.points), [15, 21, 21]);
  assert.equal(final.result.outcome, 'win');
  assert.ok(final.players.every(({ revealed }) => revealed));
});

test('Nhà cái automatically examines the remaining hands on Quắc or Ngũ Linh', () => {
  const children = [hand('A-spades', '9-hearts'), hand('8-clubs', '8-spades'), hand('K-hearts', '9-diamonds')];
  const bust = scenario([hand('10-spades', '8-diamonds'), ...children], hand('6-spades'));
  const five = scenario([hand('2-spades', '3-clubs', '4-hearts', '5-spades'), ...children], hand('6-spades'));
  for (const [state, kind] of [[bust, 'bust'], [five, 'five']]) {
    const final = applyMove(state, { id: 'draw' });
    assert.ok(final.result);
    assert.equal(final.comparisons.length, 3);
    assert.ok(final.comparisons.every(({ dealerScore }) => dealerScore.kind === kind));
  }
});

test('hints use unseen card probabilities without looking at the order of hidden cards', () => {
  const state = scenario([
    hand('10-spades', '6-hearts'), hand('A-diamonds', '2-spades'),
    hand('9-clubs', '8-clubs'), hand('K-hearts', '9-diamonds'),
  ], hand('A-clubs', 'Q-spades'), 0, 1);
  const hint = getHint(state);
  assert.equal(hint.move.id, 'stand');
  assert.match(hint.explanation, /40\s*%/);
  assert.match(hint.explanation, /60\s*%/);
  assert.deepEqual(hint, getHint({ ...state, deck: [...state.deck].reverse() }));
  const shortHand = { ...state, players: [{ ...state.players[0], hand: hand('2-clubs', '3-spades') }, ...state.players.slice(1)] };
  assert.equal(getHint(shortHand).move.id, 'draw');
});

test('200 headless matches finish with unique cards and one result per Nhà con', () => {
  let seed = 213;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  let openingNaturals = 0;
  for (let round = 0; round < 200; round += 1) {
    let state = createInitialState({ dealer: round % 2 === 0 ? 'human' : 'bot', random });
    assert.equal(state.dealerIndex, round % 2);
    assert.ok(state.players.every(({ hand }) => hand.length === 2));
    if (state.comparisons.length > 0) openingNaturals += 1;

    for (let turn = 0; !state.result && turn < 24; turn += 1) {
      const moves = getValidMoves(state);
      const move = getBotMove(state);
      assert.ok(moves.some(({ id }) => id === move?.id));
      assert.ok(moves.some(({ id }) => id === getHint(state).move.id));
      state = applyMove(state, move);
    }

    assert.ok(state.result, `Ván ${round + 1} phải kết thúc`);
    assert.equal(state.comparisons.length, 3);
    assert.equal(new Set(state.comparisons.map(({ index }) => index)).size, 3);
    assert.ok(state.players.every(({ hand }) => hand.length >= 2 && hand.length <= 5));
    const all = [...state.deck, ...state.players.flatMap(({ hand }) => hand)];
    assert.equal(all.length, 52);
    assert.equal(new Set(all.map(({ id }) => id)).size, 52);
    assert.deepEqual(getValidMoves(state), []);
  }
  assert.ok(openingNaturals > 0);
});
