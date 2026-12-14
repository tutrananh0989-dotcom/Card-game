import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { getBotMove, getHint } from './bot.js';
import { applyMove, beats, createInitialState, detectInstantWin, getValidMoves } from './engine.js';

const deck = createDeck();
const cards = new Map(deck.map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));

function fixture(round, hands, tung) {
  return {
    round, players: hands.map((hand, index) => ({ name: `Ghế ${index}`, hand, tung: tung[index], status: 'active' })),
    currentPlayerIndex: 0, seats: hands.map((_, index) => index), highest: null, plays: [], history: [], log: [],
  };
}

function play(state, id) {
  assert.ok(getValidMoves(state).some((move) => move.id === id), id);
  return applyMove(state, { id });
}

test('the leader opens freely; only a strictly higher card of the current suit can beat', () => {
  const start = fixture(1, [hand('3-clubs'), hand('8-clubs'), hand('6-clubs', 'A-hearts'), hand('K-clubs')], [0, 0, 0, 0]);
  assert.deepEqual(getValidMoves(start).map(({ id }) => id), ['lead:3-clubs']);
  const raised = play(play(start, 'lead:3-clubs'), 'beat:8-clubs');
  assert.throws(() => applyMove(raised, { id: 'beat:6-clubs' }), RangeError);
  assert.throws(() => applyMove(raised, { id: 'beat:A-hearts' }), RangeError);
  const folded = play(raised, 'fold:A-hearts');
  assert.equal(folded.tableCards.at(-1), null);
  assert.ok(!folded.log.at(-1).includes('A Cơ'));
  const next = play(folded, 'beat:K-clubs');
  assert.equal(next.currentPlayerIndex, 3);
  assert.equal(next.players[3].tung, 1);
  assert.equal(next.players[2].status, 'active');
});

test('round four removes only players without a trick and its winner Chưng first', () => {
  const start = fixture(4, [hand('3-clubs', 'A-spades', '2-diamonds'), hand('6-clubs', '3-spades', '4-spades'),
    hand('8-clubs', 'K-spades', 'Q-spades'), hand('5-clubs', 'K-hearts', 'Q-hearts')], [1, 0, 0, 1]);
  const next = ['lead:3-clubs', 'fold:6-clubs', 'beat:8-clubs', 'fold:5-clubs'].reduce(play, start);
  assert.equal(next.round, 5);
  assert.equal(next.currentPlayerIndex, 2);
  assert.deepEqual(next.seats, [2, 3, 0]);
  assert.equal(next.players[1].status, 'dead');
  assert.ok(getValidMoves(next).every(({ label }) => label === 'Chưng'));
});

test('only face-up participants go to So bài; the Chưng winner can lose to a higher final card', () => {
  const start = fixture(5, [hand('5-clubs', 'K-spades'), hand('7-clubs', '8-spades'), hand('A-spades', 'Q-diamonds')], [1, 1, 1]);
  const fifth = ['lead:5-clubs', 'beat:7-clubs', 'fold:Q-diamonds'].reduce(play, start);
  assert.equal(fifth.chungWinner, 1);
  assert.deepEqual(fifth.seats, [1, 0]);
  assert.equal(fifth.players[2].status, 'folded');
  assert.ok(getValidMoves(fifth).every(({ label }) => label === 'So bài'));
  const final = play(play(fifth, 'show:8-spades'), 'show:K-spades');
  assert.equal(final.result.winnerIndex, 0);

  const contrary = fixture(5, [hand('5-clubs', 'A-diamonds'), hand('7-clubs', '2-spades')], [1, 1]);
  const different = ['lead:5-clubs', 'beat:7-clubs', 'show:2-spades', 'show:A-diamonds'].reduce(play, contrary);
  assert.equal(different.result.winnerIndex, 1);
});

test('a sole survivor still plays Chưng and then So bài', () => {
  const start = fixture(4, [hand('3-clubs', '8-clubs', '9-clubs'), hand('A-hearts', 'K-spades', 'J-spades')], [3, 0]);
  const fifth = ['lead:3-clubs', 'fold:A-hearts'].reduce(play, start);
  assert.deepEqual(fifth.seats, [0]);
  const sixth = play(fifth, 'lead:8-clubs');
  assert.equal(sixth.round, 6);
  assert.equal(play(sixth, 'show:9-clubs').result.winnerIndex, 0);
});

test('instant wins include all three patterns, with strict ranks below six and Tứ quý priority', () => {
  assert.equal(detectInstantWin(hand('2-clubs', '2-hearts', '2-spades', '2-diamonds', '3-hearts', '4-spades')).name, 'Tứ quý');
  assert.equal(detectInstantWin(hand('2-clubs', '3-clubs', '4-clubs', '5-clubs', '6-clubs', '7-clubs')).name, '6 lá đồng chất');
  assert.equal(detectInstantWin(hand('2-clubs', '2-hearts', '3-clubs', '3-hearts', '4-clubs', '5-hearts')).name, '6 lá đều nhỏ hơn 6');
  assert.equal(detectInstantWin(hand('2-clubs', '2-hearts', '3-clubs', '3-hearts', '4-clubs', '6-hearts')), null);

  const flush = hand('3-clubs', '4-clubs', '5-clubs', '6-clubs', '7-clubs', '8-clubs');
  const quad = hand('2-clubs', '2-hearts', '2-spades', '2-diamonds', '9-hearts', '10-spades');
  const deal = flush.flatMap((card, index) => [card, quad[index]]);
  const desired = [...deal, ...deck.filter((card) => !deal.includes(card))];
  const working = [...deck];
  let tail = working.length - 1;
  const random = () => {
    const index = working.indexOf(desired[tail]);
    [working[index], working[tail]] = [working[tail], working[index]];
    const value = (index + 0.5) / (tail + 1);
    tail -= 1;
    return value;
  };
  const initial = createInitialState({ playerCount: 2, random });
  assert.equal(initial.result.winnerIndex, 1);
  assert.equal(initial.result.instantWin, 'Tứ quý');
  assert.deepEqual(initial.history, []);
});

test('300 seeded headless games finish with legal winners and all cards accounted for', () => {
  let seed = 62814;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  let normal = 0;
  for (let game = 0; game < 300; game += 1) {
    const count = 2 + game % 5;
    let state = createInitialState({ playerCount: count, previousWinnerIndex: game % count, random });
    assert.ok(state.players.every(({ hand }) => hand.length === 6));
    for (let step = 0; !state.result && step < count * 6; step += 1) {
      const moves = getValidMoves(state);
      const move = getBotMove(state);
      assert.ok(moves.some(({ id }) => id === move?.id));
      if (step === 0) assert.equal(getHint(state).move.id, move.id);
      state = applyMove(state, move);
    }
    assert.ok(state.result);
    const winner = state.result.winnerIndex;
    if (state.result.instantWin) {
      assert.equal(detectInstantWin(state.players[winner].hand).name, state.result.instantWin);
    } else {
      normal += 1;
      assert.equal(state.history.length, 6);
      const final = state.history.at(-1);
      const suit = final.plays[0].card.suit;
      const highest = final.plays.filter(({ card }) => card.suit === suit).reduce((a, b) => beats(b.card, a.card) ? b : a);
      assert.equal(winner, highest.index);
      assert.equal(final.plays[0].index, state.history[4].winnerIndex);
      assert.ok(state.history.slice(0, 4).some(({ winnerIndex }) => winnerIndex === winner));
      assert.ok(final.plays.every(({ faceDown }) => !faceDown));
    }
    const all = [...state.stock, ...state.players.flatMap(({ hand }) => hand), ...state.history.flatMap(({ plays }) => plays.map(({ card }) => card))];
    assert.equal(all.length, 52);
    assert.equal(new Set(all.map(({ id }) => id)).size, 52);
    assert.deepEqual(getValidMoves(state), []);
  }
  assert.ok(normal > 0);
});
