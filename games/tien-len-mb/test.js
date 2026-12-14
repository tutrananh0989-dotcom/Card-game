import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { applyMove, canBeat, createInitialState, detectCombo, getValidMoves, listCombos } from './engine.js';
import { getBotMove, getHint } from './bot.js';

const cards = new Map(createDeck().map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));
const detect = (...ids) => detectCombo(hand(...ids));

function fixture(hands, lead = null) {
  return {
    ...createInitialState({ previousWinnerIndex: 0 }),
    players: hands.map((hand, index) => ({ name: `Ghế ${index}`, hand })),
    trick: lead ? { playerIndex: hands.length - 1, combo: lead } : null,
    tableCards: lead?.cards ?? [], playedCards: lead?.cards ?? [],
  };
}

test('singles and equal-length straights require the exact same suit', () => {
  assert.ok(canBeat(detect('A-hearts'), detect('K-hearts')));
  assert.ok(!canBeat(detect('A-diamonds'), detect('K-hearts')));
  assert.ok(!canBeat(detect('2-clubs'), detect('K-spades')));
  assert.ok(canBeat(detect('2-spades'), detect('K-spades')));
  const low = detect('3-spades', '4-spades', '5-spades');
  assert.ok(canBeat(detect('4-spades', '5-spades', '6-spades'), low));
  assert.ok(!canBeat(detect('4-clubs', '5-clubs', '6-clubs'), low));
  assert.ok(!canBeat(detect('4-spades', '5-spades', '6-spades', '7-spades'), low));
  assert.equal(detect('3-spades', '4-clubs', '5-spades'), null);
  assert.equal(detect('K-spades', 'A-spades', '2-spades'), null);
});

test('pairs are monochrome and triples match the red-black composition', () => {
  const pair = detect('3-hearts', '3-diamonds');
  assert.ok(canBeat(detect('4-diamonds', '4-hearts'), pair));
  assert.ok(!canBeat(detect('4-spades', '4-clubs'), pair));
  assert.equal(detect('4-spades', '4-diamonds'), null);
  assert.ok(canBeat(detect('4-clubs', '4-hearts', '4-diamonds'), detect('3-spades', '3-hearts', '3-diamonds')));
  assert.ok(!canBeat(detect('4-spades', '4-clubs', '4-diamonds'), detect('3-spades', '3-hearts', '3-diamonds')));
  assert.equal(detect('3-spades', '3-clubs', '4-spades', '4-clubs', '5-spades', '5-clubs'), null);
});

test('tứ quý chops any single Heo, never a pair of Heo', () => {
  const quad = detect('6-spades', '6-clubs', '6-diamonds', '6-hearts');
  for (const suit of ['spades', 'clubs', 'diamonds', 'hearts']) assert.ok(canBeat(quad, detect(`2-${suit}`)));
  assert.ok(!canBeat(quad, detect('2-spades', '2-clubs')));
  assert.ok(!canBeat(quad, detect('K-spades')));
  const response = fixture([quad.cards, hand('A-clubs'), hand('4-clubs'), hand('5-spades')], detect('2-hearts'));
  const chop = getValidMoves(response).find(({ isChop }) => isChop);
  assert.equal(chop.label, 'Chặt');
  assert.equal(applyMove(response, chop).result.winnerIndex, 0);
});

test('the last Heo cannot be played, and the forfeit passes the opening to the next player', () => {
  const others = [hand('3-clubs'), hand('4-spades'), hand('5-spades')];
  const last = fixture([hand('2-hearts'), ...others]);
  assert.deepEqual(getValidMoves(last).map(({ id }) => id), ['thoi']);
  assert.throws(() => applyMove(last, { id: 'play:2-hearts' }), RangeError);
  const next = applyMove(last, { id: 'thoi' });
  assert.equal(next.currentPlayerIndex, 1);
  const finished = applyMove(next, { id: 'play:3-clubs' });
  assert.deepEqual(finished.result.penalties, [{ playerIndex: 0, points: 2 }]);

  const pair = fixture([hand('2-hearts', '2-diamonds'), ...others], detect('A-hearts', 'A-diamonds'));
  assert.deepEqual(getValidMoves(pair).map(({ id }) => id), ['pass']);
  const withEscape = fixture([hand('2-hearts', 'A-hearts'), ...others]);
  assert.equal(getBotMove(withEscape).id, 'play:2-hearts');
});

test('enumeration and classification agree on a 13-card hand', () => {
  const cards = hand('3-spades', '4-spades', '5-spades', '5-clubs', '5-hearts', '5-diamonds', '6-spades',
    '6-diamonds', '7-spades', '7-hearts', '8-diamonds', 'A-hearts', '2-hearts');
  const key = ({ cards }) => cards.map(({ id }) => id).join(',');
  const expected = new Set();
  for (let mask = 1; mask < 2 ** cards.length; mask += 1) {
    const combo = detectCombo(cards.filter((_, index) => mask & 2 ** index));
    if (combo) expected.add(key(combo));
  }
  const moves = listCombos(cards).map(key);
  assert.equal(moves.length, expected.size);
  assert.deepEqual(new Set(moves), expected);
});

test('300 headless northern games finish with legal moves and no missing cards', () => {
  let seed = 353;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  let previousWinnerIndex;
  for (let round = 0; round < 300; round += 1) {
    const previous = round % 2 === 0 ? undefined : previousWinnerIndex;
    let state = createInitialState({ random, previousWinnerIndex: previous });
    assert.ok(state.players.every(({ hand }) => hand.length === 13));
    if (previous === undefined) assert.ok(state.players[state.currentPlayerIndex].hand.some(({ id }) => id === '3-spades'));
    else assert.equal(state.currentPlayerIndex, previous);

    for (let turn = 0; !state.result && turn < 220; turn += 1) {
      const index = state.currentPlayerIndex;
      const moves = getValidMoves(state, index);
      const move = getBotMove(state, index);
      assert.ok(moves.some(({ id }) => id === move?.id), `Ván ${round + 1}, lượt ${turn + 1}`);
      if (turn < 2) assert.ok(moves.some(({ id }) => id === getHint(state, index)?.move.id));
      if (move.combo) {
        const classified = detectCombo(move.combo.cards);
        assert.equal(classified.kind, move.combo.kind);
        if (state.trick) assert.ok(canBeat(classified, state.trick.combo));
        if (state.requiresThreeOfSpades) assert.ok(move.cardIds.includes('3-spades'));
        if (move.cardIds.length === state.players[index].hand.length) assert.ok(!classified.cards.some(({ rank }) => rank === '2'));
      }
      state = applyMove(state, move);
    }

    assert.ok(state.result, `Ván ${round + 1} phải kết thúc`);
    previousWinnerIndex = state.result.winnerIndex ?? undefined;
    if (previousWinnerIndex !== undefined) assert.equal(state.players[previousWinnerIndex].hand.length, 0);
    else assert.equal(state.forfeited.length, 4);
    const all = [...state.playedCards, ...state.players.flatMap(({ hand }) => hand)];
    assert.equal(all.length, 52);
    assert.equal(new Set(all.map(({ id }) => id)).size, 52);
    assert.deepEqual(getValidMoves(state), []);
  }
});
