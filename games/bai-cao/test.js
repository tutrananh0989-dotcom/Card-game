import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { applyMove, createInitialState, getBotMove, getHint, getValidMoves } from './index.js';
import { scoreHand } from './engine.js';

const cards = new Map(createDeck().map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));

function revealHands(mode, hands, stake = 10) {
  const state = createInitialState({ mode, playerCount: hands.length });
  const players = state.players.map((player, index) => ({ ...player, hand: hands[index] }));
  return applyMove({ ...state, players, phase: 'reveal', stake }, { id: 'reveal' });
}

test('Bài Cào scores modulo ten and Ba Tây beats nine', () => {
  const faces = hand('J-clubs', 'Q-diamonds', 'K-spades');
  const nine = hand('2-spades', '3-hearts', '4-clubs');
  assert.equal(scoreHand(nine).points, 9);
  assert.equal(scoreHand(hand('10-hearts', 'A-spades', 'J-spades')).points, 1);
  const result = revealHands('bai-cao', [faces, nine]);
  assert.equal(result.result.outcome, 'win');
  assert.equal(result.result.chipsDelta, 10);
  assert.match(result.result.message, /Ba Tây/);
  assert.ok(result.players.every(({ revealed, faceDown }) => revealed && !faceDown));
});

test('Ba Cây pays ten nút on a multiple of ten and breaks ties by suit then rank', () => {
  assert.equal(scoreHand(hand('A-spades', '4-clubs', '5-hearts'), 'ba-cay').points, 10);
  const lowerRankDiamond = hand('2-diamonds', '3-spades', '4-clubs');
  const highHeart = hand('A-hearts', '2-spades', '6-hearts');
  assert.equal(revealHands('ba-cay', [lowerRankDiamond, highHeart]).result.outcome, 'win');
  const aceDiamond = hand('A-diamonds', '2-hearts', '6-spades');
  assert.equal(revealHands('ba-cay', [lowerRankDiamond, aceDiamond]).result.outcome, 'loss');
  assert.equal(revealHands('bai-cao', [lowerRankDiamond, aceDiamond]).result.outcome, 'draw');
});

test('tied winners split the full pot in whole Xu and maintain an equal ranking', () => {
  const result = revealHands('bai-cao', [
    hand('A-spades', '2-spades', '6-spades'),
    hand('A-hearts', '2-hearts', '6-hearts'),
    hand('A-clubs', '2-clubs', '3-clubs'),
  ], 25);
  assert.deepEqual(result.payouts, [38, 37, 0]);
  assert.equal(result.result.chipsDelta, 13);
  assert.equal(result.result.outcome, 'draw');
});

test('betting stays within the balance and reveal waits for all bots', () => {
  const state = createInitialState({ playerCount: 2, chips: 7 });
  assert.deepEqual(getValidMoves(state).map(({ id }) => id), ['bet-7']);
  assert.throws(() => applyMove(state, { id: 'bet-10' }), RangeError);
  assert.throws(() => applyMove(state, { id: 'reveal' }), RangeError);
  const committed = applyMove(state, { id: 'bet-7', stake: 900 });
  assert.equal(committed.stake, 7);
  assert.equal(getBotMove(committed).id, 'match');
  assert.ok(committed.players.every(({ faceDown }) => faceDown));
  const ready = applyMove(committed, getBotMove(committed));
  assert.equal(getHint(ready).move.id, 'reveal');
  assert.equal(getValidMoves(createInitialState({ chips: 0 }))[0].id, 'bet-0');
});

test('200 headless rounds settle across both modes and all table sizes', () => {
  let seed = 641;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let round = 0; round < 200; round += 1) {
    const playerCount = 2 + round % 5;
    const mode = round % 2 === 0 ? 'bai-cao' : 'ba-cay';
    const chips = round % 60;
    let state = createInitialState({ playerCount, mode, chips, random });
    const dealt = state.players.flatMap(({ hand }) => hand);
    assert.equal(dealt.length, playerCount * 3);
    assert.equal(new Set(dealt.map(({ id }) => id)).size, dealt.length);
    if (mode === 'ba-cay') assert.ok(dealt.every(({ rank }) => rank === 'A' || /^[2-9]$/.test(rank)));

    for (let turn = 0; !state.result && turn <= playerCount; turn += 1) {
      const moves = getValidMoves(state);
      const hint = getHint(state);
      const next = getBotMove(state);
      assert.ok(moves.some(({ id }) => id === hint.move.id));
      assert.ok(moves.some(({ id }) => id === next.id));
      state = applyMove(state, next);
    }

    assert.ok(state.result, `Ván ${round + 1} phải kết thúc`);
    assert.equal(state.payouts.reduce((total, value) => total + value, 0), state.stake * playerCount);
    assert.ok(state.result.chipsDelta >= -chips);
    assert.deepEqual(getValidMoves(state), []);
  }
});
