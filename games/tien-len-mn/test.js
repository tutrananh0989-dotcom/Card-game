import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { applyMove, createInitialState, getBotMove, getHint, getValidMoves } from './index.js';
import { calculatePenalties, canBeat, compareCards, detectCombo, detectInstantWin, listCombos } from './engine.js';
import { getRemainingTwos } from './bot.js';

const deck = createDeck();
const cards = new Map(deck.map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));
const ofRanks = (ranks, suits) => ranks.flatMap((rank) => suits.map((suit) => cards.get(`${rank}-${suit}`)));
const pairRun = (ranks, suits = ['spades', 'clubs']) => detectCombo(ofRanks(ranks, suits));
const quad = (rank) => detectCombo(ofRanks([rank], ['spades', 'clubs', 'diamonds', 'hearts']));
const detect = (...ids) => detectCombo(hand(...ids));

function seededRandom(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

function activeState(hands, { current = 1, leadIndex = 0, lead, passed = [], finished = [] } = {}) {
  return {
    players: hands.map((hand, index) => ({ name: index === 0 ? 'Bạn' : `Bot ${index}`, hand })),
    currentPlayerIndex: current, requiresThreeOfSpades: false, passed, finished,
    trick: lead ? { playerIndex: leadIndex, combo: lead } : null,
    tableCards: lead?.cards ?? [], playedCards: lead?.cards ?? [], log: [],
  };
}

function playCards(state, ids) {
  const move = getValidMoves(state).find(({ cardIds }) => cardIds?.length === ids.length && ids.every((id) => cardIds.includes(id)));
  assert.ok(move, `Nước đi phải hợp lệ: ${ids.join(', ')}`);
  return applyMove(state, move);
}

test('recognizes every combination, orders 3 through 2 and rejects malformed groups', () => {
  for (const [kind, cards] of [
    ['single', hand('2-hearts')],
    ['pair', hand('2-clubs', '2-spades')],
    ['triple', hand('5-hearts', '5-clubs', '5-spades')],
    ['straight', hand('Q-hearts', 'A-clubs', 'K-spades')],
    ['pairRun', ofRanks(['4', '5', '6', '7', '8'], ['clubs', 'hearts'])],
    ['quad', quad('3').cards],
  ]) assert.equal(detectCombo(cards).kind, kind);

  for (const cards of [[], hand('3-spades', '3-spades'), hand('3-clubs', '4-hearts'),
    hand('Q-hearts', 'K-clubs', '2-spades'), hand('K-hearts', 'A-clubs', '2-spades'),
    ofRanks(['K', 'A', '2'], ['clubs', 'hearts']), ofRanks(['4', '6', '7'], ['clubs', 'hearts']),
    hand('3-spades', '3-clubs', '4-spades', '5-spades'), hand('2-spades', '3-clubs', '4-spades'),
  ]) assert.equal(detectCombo(cards), null);

  assert.ok(compareCards(cards.get('2-spades'), cards.get('A-hearts')) > 0);
  assert.ok(compareCards(cards.get('3-spades'), cards.get('3-clubs')) < 0);
  assert.ok(compareCards(cards.get('3-clubs'), cards.get('3-diamonds')) < 0);
  assert.ok(compareCards(cards.get('3-diamonds'), cards.get('3-hearts')) < 0);
  assert.ok(canBeat(detect('3-hearts', '4-clubs', '5-diamonds'), detect('3-spades', '4-hearts', '5-clubs')));
  assert.ok(!canBeat(detect('3-hearts', '4-clubs', '5-diamonds', '6-hearts'), detect('3-spades', '4-hearts', '5-clubs')));
  assert.ok(!canBeat(detect('4-spades', '4-hearts'), detect('4-spades', '4-hearts')));
});

test('combo generation matches independent subset classification for all selections in a 13-card hand', () => {
  const cards = [...ofRanks(['3', '4', '5', '6'], ['spades', 'clubs']), ...hand('4-hearts', '4-diamonds', '5-hearts', '7-clubs', '2-hearts')];
  const key = ({ cards }) => cards.map(({ id }) => id).join(',');
  const expected = new Set();
  for (let mask = 1; mask < 2 ** cards.length; mask += 1) {
    const classified = detectCombo(cards.filter((_, index) => mask & 2 ** index));
    if (classified) expected.add(key(classified));
  }
  const moves = listCombos(cards).map(key);
  assert.equal(moves.length, expected.size);
  assert.deepEqual(new Set(moves), expected);
});

test('all chopping matchups, including double chops, size boundaries and after-pass restrictions', () => {
  const singleBlack = detect('2-spades');
  const singleRed = detect('2-hearts');
  const twoTwos = detect('2-spades', '2-hearts');
  const threeTwos = detect('2-spades', '2-hearts', '2-clubs');
  const threeLow = pairRun(['3', '4', '5']);
  const threeHigh = pairRun(['4', '5', '6']);
  const fourLow = pairRun(['3', '4', '5', '6']);
  const fourHigh = pairRun(['4', '5', '6', '7']);
  const five = pairRun(['3', '4', '5', '6', '7']);
  const targets = [singleBlack, singleRed, twoTwos, threeTwos, threeLow, quad('A'), fourLow, fourHigh, five,
    detect('A-hearts'), detect('A-hearts', 'A-spades'), detect('3-spades', '4-clubs', '5-hearts')];
  for (const [play, wins, winsAfterPass] of [
    [threeHigh, [0, 1, 4], []],
    [quad('3'), [0, 1, 2, 4], []],
    [fourHigh, [0, 1, 2, 4, 5, 6], [0, 1, 2, 4, 5, 6]],
    [five, [], []],
  ]) {
    targets.forEach((target, index) => {
      assert.equal(canBeat(play, target), wins.includes(index), `${play.kind} → ${target.kind} #${index}`);
      assert.equal(canBeat(play, target, { afterPass: true }), winsAfterPass.includes(index), `Sau bỏ lượt #${index}`);
    });
  }
  assert.ok(canBeat(quad('K'), quad('J')));
  assert.ok(!canBeat(quad('J'), quad('K')));
  assert.ok(!canBeat(threeLow, threeHigh));
  assert.ok(canBeat(fourHigh, fourLow, { afterPass: true }));
  assert.ok(canBeat(detect('2-hearts'), singleBlack));
});

test('actual turn flow lets a passed 4 đôi thông return exactly once against a new target', () => {
  const four = pairRun(['3', '4', '5', '6']);
  const setup = activeState([hand('A-spades'), [...four.cards, ...hand('9-clubs')], hand('2-hearts', '8-diamonds'), hand('J-clubs')],
    { lead: detect('K-spades') });
  const passed = applyMove(setup, { id: 'pass' });
  assert.equal(passed.currentPlayerIndex, 2);
  const heo = playCards(passed, ['2-hearts']);
  assert.equal(heo.currentPlayerIndex, 3);
  const afterOthers = applyMove(applyMove(heo, { id: 'pass' }), { id: 'pass' });
  assert.equal(afterOthers.currentPlayerIndex, 1);
  assert.deepEqual(getValidMoves(afterOthers).map(({ label }) => label), ['Chặt', 'Bỏ lượt']);
  const chopped = playCards(afterOthers, four.cards.map(({ id }) => id));
  assert.ok(chopped.passed.includes(1));
  assert.equal(chopped.trick.combo.cards.length, 8);

  const declined = applyMove(afterOthers, { id: 'pass' });
  assert.equal(declined.currentPlayerIndex, 2);
  assert.equal(declined.trick, null);
  assert.deepEqual(declined.passed, []);
  const three = pairRun(['3', '4', '5']);
  const locked = activeState([hand('A-spades'), three.cards, hand('8-diamonds'), hand('J-clubs')],
    { leadIndex: 2, lead: detect('2-hearts'), passed: [1] });
  assert.deepEqual(getValidMoves(locked).map(({ id }) => id), ['pass']);
});

test('a finished trick leader cedes the new round to the next player with cards', () => {
  const start = activeState([hand('3-hearts'), hand('4-hearts'), [], hand('8-hearts')], { current: 0, finished: [2] });
  let state = playCards(start, ['3-hearts']);
  assert.deepEqual(state.finished, [2, 0]);
  assert.equal(state.currentPlayerIndex, 1);
  state = applyMove(applyMove(state, { id: 'pass' }), { id: 'pass' });
  assert.equal(state.currentPlayerIndex, 1);
  assert.equal(state.trick, null);
  assert.match(state.log.at(-1), /hưởng sái/);
  assert.ok(!getValidMoves(state).some(({ id }) => id === 'pass'));
});

test('first opening requires 3 Bích in the played set and subsequent games let the winner open any set', () => {
  const initial = createInitialState({ random: seededRandom(39024) });
  assert.equal(initial.result, undefined);
  assert.equal(initial.requiresThreeOfSpades, true);
  assert.ok(initial.players[initial.currentPlayerIndex].hand.some(({ id }) => id === '3-spades'));
  const moves = getValidMoves(initial, initial.currentPlayerIndex);
  assert.ok(moves.length && moves.every(({ cardIds }) => cardIds.includes('3-spades')));
  assert.throws(() => applyMove(initial, { id: 'pass' }), RangeError);
  assert.deepEqual(getValidMoves(initial, (initial.currentPlayerIndex + 1) % 4), []);
  const next = createInitialState({ previousWinnerIndex: 2, random: seededRandom(39024) });
  assert.equal(next.currentPlayerIndex, 2);
  assert.ok(getValidMoves(next, 2).some(({ cardIds }) => !cardIds.includes('3-spades')));
});

test('the four instant-win patterns and their edge cases', () => {
  const ordinary = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  assert.equal(detectInstantWin([...ofRanks(ordinary, ['clubs']), ...hand('2-hearts')]), 'Sảnh rồng');
  assert.equal(detectInstantWin([...ofRanks(ordinary.slice(0, 5), ['clubs', 'hearts']), ...hand('Q-spades', 'K-spades', '2-hearts')]), '5 đôi thông');
  assert.equal(detectInstantWin([...quad('2').cards, ...ofRanks(ordinary.slice(2, 11), ['clubs'])]), 'Tứ quý 2');
  const paired = ['3', '5', '7', '9', 'J', 'K'];
  assert.equal(detectInstantWin([...ofRanks(paired, ['clubs', 'hearts']), ...hand('2-hearts')]), '6 đôi');
  assert.equal(detectInstantWin([...ofRanks(paired.slice(1), ['clubs', 'hearts']), ...hand('3-spades', '4-hearts', 'A-hearts')]), null);
  assert.equal(detectInstantWin([...quad('3').cards, ...ofRanks(['5', '7', '9', 'J'], ['clubs', 'hearts']), ...hand('2-hearts')]), '6 đôi');
});

test('the deal awards an instant win before play, even when a weaker instant hand would open first', () => {
  const sixPairs = [...ofRanks(['3', '5', '7', '9', 'J', 'K'], ['clubs', 'spades']), ...hand('2-clubs')];
  const dragon = [...ofRanks(['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'], ['diamonds']), ...hand('2-hearts')];
  const used = new Set([...sixPairs, ...dragon]);
  const rest = deck.filter((card) => !used.has(card));
  const desired = sixPairs.flatMap((card, index) => [card, dragon[index], rest[index], rest[index + 13]]);
  const shuffled = [...deck];
  let tail = shuffled.length - 1;
  const random = () => {
    const index = shuffled.indexOf(desired[tail]);
    [shuffled[tail], shuffled[index]] = [shuffled[index], shuffled[tail]];
    const value = (index + 0.5) / (tail + 1);
    tail -= 1;
    return value;
  };
  const state = createInitialState({ random });
  assert.equal(state.result.winnerIndex, 1);
  assert.equal(state.result.instantWin, 'Sảnh rồng');
  assert.equal(state.currentPlayerIndex, null);
  assert.equal(state.result.penalty, undefined);
  assert.deepEqual(state.playedCards, []);
});

test('thối values are disjoint and applied between the bottom two seats after the third player goes out', () => {
  const mixed = [...quad('5').cards, ...ofRanks(['6', '7', '8'], ['clubs', 'hearts']), ...hand('2-clubs', '2-hearts')];
  assert.deepEqual(calculatePenalties(mixed), { points: 10, details: [
    { label: 'Heo Chuồn', points: 1 }, { label: 'Heo Cơ', points: 2 },
    { label: 'tứ quý 5', points: 4 }, { label: '3 đôi thông', points: 3 },
  ] });
  assert.equal(calculatePenalties(ofRanks(['3', '4', '5', '6', '7'], ['clubs', 'hearts'])).points, 4);
  assert.equal(calculatePenalties(ofRanks(['3', '4', '5', '6', '7', '8'], ['clubs', 'hearts'])).points, 6);
  assert.equal(calculatePenalties(quad('2').cards).points, 6);
  const start = activeState([[], hand('3-spades'), [], mixed], { finished: [0, 2] });
  const final = playCards(start, ['3-spades']);
  assert.deepEqual(final.result.order, [0, 2, 1, 3]);
  assert.equal(final.result.penalty.from, 3);
  assert.equal(final.result.penalty.to, 1);
  assert.equal(final.result.penalty.points, 10);
  assert.match(final.result.message, /thối/);
});

test('bot conserves Heo early, tracks public Heo and provides a legal Vietnamese hint', () => {
  const start = activeState([hand('3-hearts', '4-hearts', '5-hearts'), hand('2-hearts', '3-clubs', '4-clubs', '5-clubs', '6-diamonds', '9-spades'),
    hand('3-spades', '4-spades', '5-spades'), hand('8-hearts', '9-hearts', '10-hearts')], { lead: detect('A-hearts') });
  start.playedCards = [...start.playedCards, ...hand('2-diamonds', '2-spades')];
  assert.deepEqual(getRemainingTwos(start, 1).map(({ id }) => id), ['2-clubs']);
  assert.equal(getBotMove(start, 1).id, 'pass');
  assert.match(getHint(start, 1).explanation, /giữ Heo/);
  const opening = { ...start, trick: null };
  const hint = getHint(opening, 1);
  assert.match(hint.explanation, /giữ lại Heo Cơ/);
  assert.ok(getValidMoves(opening, 1).some(({ id }) => id === hint.move.id));
});

test('500 played four-bot games plus instant wins finish with legal winners and all 52 cards accounted for', () => {
  const random = seededRandom(39024);
  let previousWinnerIndex;
  let instantWins = 0;
  let playedGames = 0;
  for (let game = 0; playedGames < 500 && game < 1000; game += 1) {
    const previous = game % 2 === 0 ? undefined : previousWinnerIndex;
    let state = createInitialState({ random, previousWinnerIndex: previous });
    if (state.result) {
      instantWins += 1;
      assert.equal(detectInstantWin(state.players[state.result.winnerIndex].hand), state.result.instantWin);
      assert.equal(state.playedCards.length, 0);
    } else {
      playedGames += 1;
      if (previous !== undefined) assert.equal(state.currentPlayerIndex, previous);
      let firstFinish;
      for (let turn = 0; turn < 220 && !state.result; turn += 1) {
        const index = state.currentPlayerIndex;
        const moves = getValidMoves(state, index);
        const move = getBotMove(state, index);
        assert.ok(moves.some(({ id }) => id === move?.id), `Ván ${game + 1}, lượt ${turn + 1}`);
        const next = applyMove(state, move);
        if (move.combo) {
          const classified = detectCombo(move.combo.cards);
          assert.equal(classified.kind, move.combo.kind);
          if (state.trick) assert.ok(canBeat(classified, state.trick.combo, { afterPass: state.passed.includes(index) }));
          if (state.requiresThreeOfSpades) assert.ok(move.cardIds.includes('3-spades'));
          if (next.players[index].hand.length === 0 && firstFinish === undefined) firstFinish = index;
        }
        state = next;
      }
      assert.ok(state.result, `Ván ${game + 1} không được kẹt lượt`);
      assert.equal(state.result.winnerIndex, firstFinish);
      assert.equal(new Set(state.result.order).size, 4);
      assert.equal(state.players.filter(({ hand }) => hand.length > 0).length, 1);
    }
    previousWinnerIndex = state.result.winnerIndex;
    assert.ok(Number.isInteger(previousWinnerIndex) && previousWinnerIndex >= 0 && previousWinnerIndex < 4);
    const accounted = [...state.playedCards, ...state.players.flatMap(({ hand }) => hand)];
    assert.equal(accounted.length, 52);
    assert.equal(new Set(accounted.map(({ id }) => id)).size, 52);
    assert.deepEqual(getValidMoves(state), []);
  }
  assert.equal(playedGames, 500);
  assert.ok(instantWins > 0);
});
