import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { applyMove, canDefend, createInitialState, getValidMoves } from './engine.js';
import { getBotMove, getHint } from './bot.js';

const allCards = createDeck();
const cards = new Map(allCards.map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));
const pair = (attack, defense) => ({ attack: cards.get(attack), defense: defense ? cards.get(defense) : null });

function fixture(hands, {
  mode = 'free', deck = [], phase = 'attack', current = 0, attacker = 0, defender = 1,
  firstBoutLimit = 8, limit = 8, pairs = [], reinforceQueue = [0, 2, 3],
} = {}) {
  return {
    players: hands.map((hand, index) => ({ name: `Ghế ${index}`, hand })),
    phase, currentPlayerIndex: current, mode, deck, trumpSuit: 'hearts', firstBoutLimit,
    boutNumber: 1, bout: { attacker, defender, limit, pairs, reinforceQueue }, discard: [], log: [],
  };
}

function play(state, id) {
  const move = getValidMoves(state).find((move) => move.id === id);
  assert.ok(move, `Nước đi phải hợp lệ: ${id}`);
  return applyMove(state, move);
}

test('four seats get 8 cards and the last of 20 cards in the nọc sets trump', () => {
  const state = createInitialState({ firstBoutLimit: '5', mode: 'teams', random: () => 0.38 });
  assert.ok(state.players.every(({ hand }) => hand.length === 8));
  assert.equal(state.deck.length, 20);
  assert.equal(state.trumpSuit, state.deck.at(-1).suit);
  assert.equal(state.bout.limit, 5);
  assert.equal(state.bout.attacker, 0);
  assert.equal(state.bout.defender, 1);
  assert.equal(new Set([...state.deck, ...state.players.flatMap(({ hand }) => hand)].map(({ id }) => id)).size, 52);
  assert.throws(() => createInitialState({ playerCount: 3 }), RangeError);
});

test('same-suit defense requires a higher rank, and any trump beats a non-trump', () => {
  const defense = (first, second) => canDefend(cards.get(first), cards.get(second), 'hearts');
  assert.ok(defense('2-hearts', 'A-spades'));
  assert.ok(defense('A-spades', 'K-spades'));
  assert.ok(defense('3-hearts', '2-hearts'));
  assert.ok(!defense('K-spades', 'A-spades'));
  assert.ok(!defense('A-clubs', '3-spades'));
  assert.ok(!defense('A-clubs', '2-hearts'));
  assert.ok(!defense('2-hearts', '3-hearts'));
});

test('Đổi 2 chủ exchanges the only face-up card and preserves the turn', () => {
  const initial = fixture([hand('2-hearts', 'Q-clubs'), hand('3-spades'), hand('9-spades'), hand('10-spades')],
    { deck: hand('4-clubs', 'A-hearts') });
  assert.deepEqual(getValidMoves(initial, 1), []);
  const swapped = play(initial, 'swap');
  assert.deepEqual(swapped.deck.map(({ id }) => id), ['4-clubs', '2-hearts']);
  assert.deepEqual(swapped.players[0].hand.map(({ id }) => id), ['Q-clubs', 'A-hearts']);
  assert.equal(swapped.currentPlayerIndex, 0);
  assert.equal(swapped.phase, 'attack');
  assert.equal(swapped.trumpSuit, initial.trumpSuit);
  assert.equal(initial.deck.at(-1).id, 'A-hearts');
  assert.throws(() => applyMove(swapped, { id: 'swap' }), RangeError);
  assert.ok(!getValidMoves({ ...initial, deck: [] }).some(({ id }) => id === 'swap'));

  const defending = fixture([hand('3-spades'), hand('2-hearts', '7-clubs'), hand('9-spades'), hand('10-spades')],
    { current: 1, phase: 'defend', pairs: [pair('5-spades')], deck: hand('K-hearts') });
  const exchanged = play(defending, 'swap');
  assert.equal(exchanged.deck[0].id, '2-hearts');
  assert.ok(getValidMoves(exchanged).some(({ id }) => id === 'defend:5-spades:K-hearts'));
});

test('opening requires one rank and cannot exceed the number the defender can cover', () => {
  const state = fixture([hand('3-spades', '3-clubs', '4-spades'), hand('7-clubs'), hand('8-clubs'), hand('9-clubs')],
    { limit: 1 });
  assert.deepEqual(getValidMoves(state).map(({ cardIds }) => cardIds.length), [1, 1, 1]);
  const expanded = { ...state, bout: { ...state.bout, limit: 2 }, players: state.players.map((player, index) =>
    index === 1 ? { ...player, hand: hand('7-clubs', '8-spades') } : player) };
  assert.ok(getValidMoves(expanded).some(({ id }) => id === 'attack:3-spades,3-clubs'));
  assert.ok(!getValidMoves(expanded).some(({ id }) => id === 'attack:3-spades,4-spades'));
  const attacked = play(expanded, 'attack:3-spades,3-clubs');
  assert.equal(attacked.phase, 'defend');
  assert.equal(attacked.currentPlayerIndex, 1);
  assert.equal(attacked.bout.pairs.length, 2);
});

test('bồi matches either side of a pair but cannot exceed the remaining uncovered-card capacity', () => {
  const state = fixture([hand('7-diamonds', '5-diamonds', '9-clubs'), hand('J-hearts', 'Q-hearts'), hand('8-spades'), hand('10-spades')],
    { phase: 'reinforce', limit: 3, pairs: [pair('5-clubs', '7-clubs'), pair('5-spades')] });
  assert.deepEqual(getValidMoves(state).map(({ id }) => id), ['reinforce:7-diamonds', 'reinforce:5-diamonds', 'pass']);
  const reinforced = play(state, 'reinforce:7-diamonds');
  assert.equal(reinforced.currentPlayerIndex, 1);
  assert.equal(reinforced.bout.pairs.length, 3);
  assert.deepEqual(reinforced.bout.pairs.map(({ defense }) => defense?.id), ['7-clubs', undefined, undefined]);
  const covered = play(reinforced, 'defend:7-diamonds:J-hearts');
  assert.equal(covered.phase, 'defend');
  assert.ok(!getValidMoves(covered).some(({ id }) => id.startsWith('reinforce')));
  assert.throws(() => applyMove(covered, { id: 'defend:7-diamonds:Q-hearts' }), RangeError);

  const short = { ...state, players: state.players.map((player, index) => index === 1 ? { ...player, hand: hand('J-hearts') } : player) };
  assert.deepEqual(getValidMoves(short).map(({ id }) => id), ['pass']);
  assert.throws(() => applyMove(short, { id: 'reinforce:7-diamonds' }), RangeError);
});

test('first-bout five-card cap expires and drawing is attacker, bồi seats, then defender', () => {
  const pairs = [pair('3-clubs', '4-clubs'), pair('3-diamonds', '4-diamonds'), pair('3-hearts', '4-hearts'),
    pair('3-spades', '4-spades'), pair('6-clubs')];
  const stock = hand('A-clubs', 'A-spades', 'A-diamonds', 'A-hearts');
  const defense = cards.get('7-clubs');
  const used = new Set([...stock, defense, ...pairs.flatMap(({ attack, defense }) => [attack, defense])]);
  const fill = allCards.filter((card) => !used.has(card));
  const state = fixture([fill.slice(0, 7), [defense, ...fill.slice(7, 14)], fill.slice(14, 21), fill.slice(21, 28)],
    { phase: 'defend', current: 1, limit: 5, firstBoutLimit: 5, pairs, deck: stock });
  const next = play(state, 'defend:6-clubs:7-clubs');
  assert.equal(next.deck.length, 0);
  assert.equal(next.discard.length, 10);
  assert.equal(next.bout.attacker, 1);
  assert.equal(next.bout.limit, 8);
  assert.equal(next.boutNumber, 2);
  for (const [index, id] of ['A-clubs', 'A-hearts', 'A-spades', 'A-diamonds'].entries()) {
    assert.ok(next.players[index].hand.some((card) => card.id === id));
    assert.equal(next.players[index].hand.length, 8);
  }
  assert.ok(next.log.some((message) => message.includes('Hết nọc')));
});

test('ôm bài takes the full bout and passes the attack past the defender', () => {
  const state = fixture([hand('5-spades'), hand('2-clubs'), hand('Q-clubs'), hand('9-spades')],
    { current: 1, phase: 'defend', pairs: [pair('3-clubs', '4-clubs'), pair('3-spades')], limit: 3 });
  const next = play(state, 'take');
  assert.equal(next.bout.attacker, 2);
  assert.equal(next.bout.defender, 3);
  assert.deepEqual(new Set(next.players[1].hand.map(({ id }) => id)), new Set(['2-clubs', '3-clubs', '4-clubs', '3-spades']));
  assert.equal(next.discard.length, 0);
});

test('teams only let opposing seats attack and only the attacker’s teammate reinforce', () => {
  const state = fixture([hand('7-diamonds'), hand('7-clubs', '8-clubs', '9-clubs'), hand('7-spades'), hand('7-hearts')],
    { mode: 'teams', current: 1, phase: 'defend', pairs: [pair('6-clubs')], limit: 3 });
  const offered = play(state, 'defend:6-clubs:7-clubs');
  assert.deepEqual(offered.bout.reinforceQueue, [0, 2]);
  const other = play(offered, 'pass');
  assert.equal(other.currentPlayerIndex, 2);
  assert.deepEqual(getValidMoves(other, 3), []);
  const next = play(other, 'pass');
  assert.equal(next.bout.attacker, 1);
  assert.equal(next.bout.defender, 2);

  const ending = fixture([hand('3-clubs'), hand('2-clubs'), [], hand('9-hearts')], { mode: 'teams', limit: 1 });
  const result = play(play(ending, 'attack:3-clubs'), 'take').result;
  assert.deepEqual(result.winnerIndices, [0, 2]);
  assert.deepEqual(result.loserIndices, [1, 3]);
});

test('endgame waits until the bout is resolved and handles both a last loser and simultaneous exhaustion', () => {
  const ending = fixture([hand('3-clubs'), hand('2-clubs'), [], []], { limit: 1 });
  const attack = play(ending, 'attack:3-clubs');
  assert.equal(attack.result, undefined);
  const lose = play(attack, 'take').result;
  assert.deepEqual(lose.loserIndices, [1]);
  assert.deepEqual(lose.winnerIndices, [0, 2, 3]);
  const canCover = { ...ending, players: ending.players.map((player, index) => index === 1 ? { ...player, hand: hand('4-clubs') } : player) };
  const draw = play(play(canCover, 'attack:3-clubs'), 'defend:3-clubs:4-clubs');
  assert.equal(draw.result.outcome, 'draw');
  assert.deepEqual(draw.result.loserIndices, []);
});

test('bot leads a low pair, allocates defenses across targets, and saves a high trump early', () => {
  const start = fixture([hand('3-clubs', '3-diamonds', '4-hearts', '9-clubs', '9-diamonds'), hand('A-clubs'), hand('8-clubs'), hand('6-clubs')]);
  assert.deepEqual(getBotMove(start).cardIds, ['3-clubs', '3-diamonds']);
  const choices = fixture([hand('3-spades'), hand('Q-hearts', '7-clubs'), hand('8-spades'), hand('10-spades')],
    { current: 1, phase: 'defend', pairs: [pair('5-clubs'), pair('3-diamonds')] });
  assert.equal(getHint(choices).move.id, 'defend:5-clubs:7-clubs');
  const early = fixture([hand('3-spades'), hand('A-hearts', '7-clubs'), hand('8-spades'), hand('10-spades')],
    { current: 1, phase: 'defend', pairs: [pair('5-spades')], deck: hand('3-clubs', '4-clubs', '5-clubs', '6-clubs', '7-spades', 'J-hearts') });
  assert.equal(getBotMove(early).id, 'take');
  assert.equal(getBotMove({ ...early, deck: [] }).id, 'defend:5-spades:A-hearts');
});

test('500 bot games finish with legal plays and all 52 cards accounted for', () => {
  let seed = 1726;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let round = 0; round < 500; round += 1) {
    const mode = round % 2 === 0 ? 'free' : 'teams';
    const firstBoutLimit = round % 4 < 2 ? 5 : 8;
    let state = createInitialState({ mode, firstBoutLimit, random });
    for (let turn = 0; turn < 800 && !state.result; turn += 1) {
      const { bout } = state;
      const player = state.players[state.currentPlayerIndex];
      assert.ok(player.hand.length > 0);
      assert.ok(bout.limit <= (state.boutNumber === 1 ? firstBoutLimit : 8));
      assert.ok(bout.pairs.length <= bout.limit);
      assert.ok(bout.pairs.filter(({ defense }) => !defense).length <= state.players[bout.defender].hand.length);
      if (mode === 'teams') assert.notEqual(bout.attacker % 2, bout.defender % 2);
      if (state.phase === 'defend') assert.equal(state.currentPlayerIndex, bout.defender);
      if (state.phase === 'reinforce' && mode === 'teams') assert.notEqual(state.currentPlayerIndex % 2, bout.defender % 2);

      const legal = getValidMoves(state);
      const move = getBotMove(state);
      assert.ok(legal.some(({ id }) => id === move?.id), `Ván ${round + 1}, lượt ${turn + 1}`);
      if (move.targetId) {
        const target = bout.pairs.find(({ attack }) => attack.id === move.targetId);
        assert.equal(target.defense, null);
        assert.ok(canDefend(cards.get(move.cardIds[0]), target.attack, state.trumpSuit));
      }
      state = applyMove(state, move);
      const onTable = (state.bout?.pairs ?? []).flatMap(({ attack, defense }) => defense ? [attack, defense] : [attack]);
      const all = [...state.deck, ...state.discard, ...onTable, ...state.players.flatMap(({ hand }) => hand)];
      assert.equal(all.length, 52);
      assert.equal(new Set(all.map(({ id }) => id)).size, 52);
    }

    assert.ok(state.result, `Ván ${round + 1} (${mode}) phải kết thúc`);
    assert.equal(state.deck.length, 0);
    const active = state.players.flatMap(({ hand }, index) => hand.length > 0 ? [index] : []);
    assert.deepEqual(state.result.loserIndices, active);
    if (mode === 'free') assert.ok(active.length <= 1);
    else assert.ok(active.every((index) => index % 2 === active[0] % 2));
    assert.deepEqual(getValidMoves(state), []);
  }
});
