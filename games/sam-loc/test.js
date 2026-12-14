import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { applyMove, canBeat, createInitialState, detectCombo, getValidMoves, listCombos } from './engine.js';
import { getBotMove, getHint } from './bot.js';

const cards = new Map(createDeck().map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));
const detect = (...ids) => detectCombo(hand(...ids));
const pass = (state) => applyMove(state, { id: 'pass' });

function fixture(hands, { phase = 'play', lead = null, current = 0, leadIndex = hands.length - 1, passed = [] } = {}) {
  return {
    ...createInitialState({ playerCount: hands.length, previousWinnerIndex: 0 }),
    players: hands.map((hand, index) => ({ name: `Ghế ${index}`, hand })),
    phase, currentPlayerIndex: current, passed,
    trick: lead ? { playerIndex: leadIndex, combo: lead } : null,
    tableCards: lead?.cards ?? [], playedCards: lead?.cards ?? [],
  };
}

function play(state, ...ids) {
  const move = getValidMoves(state).find(({ cardIds }) => cardIds?.length === ids.length && ids.every((id) => cardIds.includes(id)));
  assert.ok(move, `Nước đi phải hợp lệ: ${ids.join(', ')}`);
  return applyMove(state, move);
}

test('Sâm compares ranks only and supports both Át positions without wrapping above Át', () => {
  const low = detect('3-clubs', 'A-spades', '2-hearts');
  assert.deepEqual(low.cards.map(({ rank }) => rank), ['A', '2', '3']);
  assert.ok(canBeat(detect('2-clubs', '3-spades', '4-hearts'), low));
  assert.ok(detect('A-clubs', '2-clubs', '3-hearts', '4-spades'));
  assert.ok(detect('Q-clubs', 'K-hearts', 'A-diamonds'));
  assert.equal(detect('K-clubs', 'A-hearts', '2-diamonds'), null);
  assert.equal(detect('A-clubs', 'A-hearts', '2-spades', '3-diamonds'), null);
  assert.ok(!canBeat(detect('6-hearts'), detect('6-spades')));
  assert.ok(canBeat(detect('7-spades'), detect('6-hearts')));
  assert.ok(canBeat(detect('5-spades', '5-clubs'), detect('4-hearts', '4-spades')));
  assert.ok(!canBeat(detect('5-spades', '5-clubs'), detect('5-hearts', '5-diamonds')));
});

test('the emitted low and high straight moves match subset classification', () => {
  const cards = hand('A-spades', 'A-hearts', '2-clubs', '3-hearts', '4-spades', '4-diamonds',
    '5-clubs', 'J-hearts', 'Q-clubs', 'K-spades');
  const expected = new Set();
  const key = ({ cards }) => cards.map(({ id }) => id).join(',');
  for (let mask = 1; mask < 2 ** cards.length; mask += 1) {
    const combo = detectCombo(cards.filter((_, index) => mask & 2 ** index));
    if (combo) expected.add(key(combo));
  }
  const moves = listCombos(cards).map(key);
  assert.equal(moves.length, expected.size);
  assert.deepEqual(new Set(moves), expected);
});

test('tứ quý beats one Heo but does not beat two, and no final play may contain Heo', () => {
  const quad = detect('7-clubs', '7-spades', '7-diamonds', '7-hearts');
  assert.ok(canBeat(quad, detect('2-hearts')));
  assert.ok(!canBeat(quad, detect('2-hearts', '2-spades')));
  const last = fixture([hand('2-clubs'), hand('A-spades', '3-spades')]);
  assert.deepEqual(getValidMoves(last).map(({ id }) => id), ['thoi']);
  const forfeited = applyMove(last, { id: 'thoi' });
  assert.equal(forfeited.currentPlayerIndex, 1);
  assert.ok(forfeited.players[0].revealed);
  const lowStraight = fixture([hand('A-clubs', '2-clubs', '3-clubs'), hand('A-spades', '3-spades')]);
  assert.ok(!getValidMoves(lowStraight).some(({ combo }) => combo.kind === 'straight'));
});

test('declaration runs once per deal in seat order and defaults to four players', () => {
  let state = createInitialState({ previousWinnerIndex: 2 });
  assert.equal(state.players.length, 4);
  assert.deepEqual(getValidMoves(state).map(({ id }) => id), ['declare', 'decline']);
  for (const index of [2, 3, 0, 1]) {
    assert.equal(state.currentPlayerIndex, index);
    state = applyMove(state, { id: 'decline' });
  }
  assert.equal(state.phase, 'play');
  assert.equal(state.currentPlayerIndex, 2);
  assert.throws(() => applyMove(state, { id: 'declare' }), RangeError);

  let claimed = createInitialState({ previousWinnerIndex: 2 });
  claimed = applyMove(claimed, { id: 'decline' });
  claimed = applyMove(claimed, { id: 'declare' });
  assert.equal(claimed.claimant, 3);
  assert.equal(claimed.currentPlayerIndex, 3);
  assert.equal(claimed.phase, 'play');
});

test('Báo Sâm is open through the last play, including a block from the final responding seat', () => {
  function lastClaim() {
    const state = fixture([hand('K-spades'), hand('3-diamonds', '4-clubs'), hand('Q-spades', '5-clubs'), hand('A-hearts', '4-hearts')],
      { phase: 'declare' });
    return play(applyMove(state, { id: 'declare' }), 'K-spades');
  }
  const pending = lastClaim();
  assert.equal(pending.result, undefined);
  assert.equal(pending.players[0].hand.length, 0);
  assert.equal(pending.currentPlayerIndex, 1);
  const lastReply = pass(pass(pending));
  assert.equal(lastReply.currentPlayerIndex, 3);
  const blocked = play(lastReply, 'A-hearts');
  assert.equal(blocked.result.winnerIndex, 3);
  assert.deepEqual(blocked.result.sam, { claimant: 0, status: 'blocked', blocker: 3 });
  assert.deepEqual(blocked.result.penalties.map(({ from, to, points }) => [from, to, points]), [[0, 1, 10], [0, 2, 10], [0, 3, 10]]);

  const success = pass(lastReply);
  assert.equal(success.result.winnerIndex, 0);
  assert.equal(success.result.sam.status, 'success');
  assert.deepEqual(success.result.penalties.map(({ from, to, points }) => [from, to, points]), [[1, 0, 10], [2, 0, 10], [3, 0, 10]]);
});

test('a bot reports a provably unblockable hand without reading opposing hands or stock', () => {
  const topStraight = ['5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].map((rank) => `${rank}-spades`);
  const state = fixture([hand(...topStraight), hand('2-clubs', '3-clubs')], { phase: 'declare' });
  assert.equal(getBotMove(state).id, 'declare');
  const samePublicInfo = { ...state, stock: [], players: [state.players[0], { ...state.players[1], hand: hand('A-hearts', 'K-hearts') }] };
  assert.equal(getBotMove(samePublicInfo).id, 'declare');
  const claimed = applyMove(state, { id: 'declare' });
  const move = getBotMove(claimed);
  assert.equal(move.cardIds.length, 10);
  assert.equal(pass(applyMove(claimed, move)).result.sam.status, 'success');
});

test('Báo 1 is automatic and the preceding player must use a highest legal single', () => {
  const hands = [hand('3-hearts', 'K-clubs', 'K-diamonds'), hand('A-spades'), hand('Q-spades', '8-clubs')];
  const open = fixture(hands);
  assert.deepEqual(getValidMoves(open).map(({ id }) => id), ['play:K-clubs', 'play:K-diamonds']);
  const response = fixture(hands, { lead: detect('9-spades') });
  assert.deepEqual(getValidMoves(response).map(({ id }) => id), ['play:K-clubs', 'play:K-diamonds']);
  assert.throws(() => pass(response), RangeError);
  assert.match(getHint(response).explanation, /báo 1/);
  const pairLead = fixture(hands, { lead: detect('9-spades', '9-clubs') });
  assert.deepEqual(getValidMoves(pairLead).map(({ id }) => id), ['play:K-clubs,K-diamonds', 'pass']);
  const passedNeighbor = fixture(hands, { lead: detect('9-spades'), passed: [1] });
  assert.ok(getValidMoves(passedNeighbor).some(({ id }) => id === 'pass'));

  const justPlayed = play(fixture([hand('3-spades', 'A-hearts'), hand('4-clubs', '5-clubs')]), '3-spades');
  assert.equal(justPlayed.players[0].roleLabel, 'Báo 1');
});

test('300 headless Sâm games finish across all table sizes with no skipped seats or missing cards', () => {
  let seed = 780;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let round = 0; round < 300; round += 1) {
    const count = 2 + (round % 4);
    let state = createInitialState({ playerCount: count, random });
    assert.ok(state.players.every(({ hand }) => hand.length === 10));
    assert.equal(state.stock.length, 52 - count * 10);

    for (let turn = 0; !state.result && turn < 260; turn += 1) {
      const index = state.currentPlayerIndex;
      const moves = getValidMoves(state, index);
      const move = getBotMove(state, index);
      assert.ok(moves.some(({ id }) => id === move?.id), `Ván ${round + 1}, lượt ${turn + 1}`);
      if (turn === 0) assert.ok(moves.some(({ id }) => id === getHint(state, index)?.move.id));
      if (move.combo) {
        const classified = detectCombo(move.combo.cards);
        assert.equal(classified.kind, move.combo.kind);
        if (state.trick) assert.ok(canBeat(classified, state.trick.combo));
        if (move.cardIds.length === state.players[index].hand.length) assert.ok(!classified.cards.some(({ rank }) => rank === '2'));
      }
      const next = applyMove(state, move);
      if (move.id === 'pass' && !next.result && next.trick) {
        const expected = Array.from({ length: count - 1 }, (_, offset) => (index + offset + 1) % count)
          .find((i) => !next.passed.includes(i) && !next.forfeited.includes(i));
        assert.equal(next.currentPlayerIndex, expected);
      }
      state = next;
    }

    assert.ok(state.result, `Ván ${round + 1} phải kết thúc`);
    if (state.result.winnerIndex !== null && state.result.sam?.status !== 'blocked') {
      assert.equal(state.players[state.result.winnerIndex].hand.length, 0);
    }
    const all = [...state.stock, ...state.playedCards, ...state.players.flatMap(({ hand }) => hand)];
    assert.equal(all.length, 52);
    assert.equal(new Set(all.map(({ id }) => id)).size, 52);
    assert.deepEqual(getValidMoves(state), []);
  }
});
