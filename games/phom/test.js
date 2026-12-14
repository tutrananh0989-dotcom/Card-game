import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../../core/deck.js';
import { getBotMove, getHint } from './bot.js';
import { applyMove, createInitialState, findOptimalPhoms, getPhomKind, getValidMoves, phomPoints } from './engine.js';

const deck = createDeck();
const cards = new Map(deck.map((card) => [card.id, card]));
const hand = (...ids) => ids.map((id) => cards.get(id));

function fixture(hands, { index = 0, phase = 'discard', stock = [], discards = [], dealer = 0 } = {}) {
  return {
    players: hands.map((hand, index) => ({ name: `Ghế ${index}`, hand, eaten: [], phoms: [], turns: 0, sentCount: 0, laid: false })),
    currentPlayerIndex: index, phase, stock, discards, dealer, transfers: [], log: [],
  };
}

function play(state, id) {
  const move = getValidMoves(state).find((move) => move.id === id);
  assert.ok(move, `Phải có nước đi ${id}`);
  return applyMove(state, move);
}

test('phỏm ngang has 3–4 cards, phỏm dọc is same-suit and Át is low only', () => {
  assert.equal(getPhomKind(hand('7-clubs', '7-spades', '7-diamonds')), 'horizontal');
  assert.equal(getPhomKind(hand('7-clubs', '7-spades', '7-diamonds', '7-hearts')), 'horizontal');
  assert.equal(getPhomKind(hand('A-clubs', '2-clubs', '3-clubs', '4-clubs')), 'vertical');
  assert.equal(getPhomKind(hand('Q-clubs', 'K-clubs', 'A-clubs')), null);
  assert.equal(getPhomKind(hand('A-clubs', '2-clubs', '3-hearts')), null);
  assert.equal(getPhomKind(hand('4-clubs', '4-clubs', '4-clubs')), null);
  assert.deepEqual(hand('A-clubs', '2-clubs', 'J-clubs', 'Q-clubs', 'K-clubs').map(phomPoints), [1, 2, 11, 12, 13]);
});

test('overlapping horizontal and vertical phỏms minimize points and obey locked cards', () => {
  const mixed = hand('7-hearts', '8-hearts', '9-hearts', '9-clubs', '9-diamonds');
  const best = findOptimalPhoms(mixed);
  assert.equal(best.points, 15);
  assert.deepEqual(best.deadwood.map(({ id }) => id), ['7-hearts', '8-hearts']);
  assert.equal(findOptimalPhoms(mixed, [mixed[0]]).points, 18);
  assert.equal(findOptimalPhoms(mixed, ['7-hearts', '9-clubs']), null);
  assert.equal(findOptimalPhoms(mixed, ['K-spades']), null);
  const longRun = [...mixed.slice(0, 3), ...hand('10-hearts', '10-clubs', '10-diamonds')];
  const split = findOptimalPhoms(longRun, new Set(['10-hearts', '9-hearts']));
  assert.equal(split.points, 0);
  assert.deepEqual(split.phoms.map((phom) => phom.length), [3, 3]);
});

test('backtracking agrees with a brute-force cover of every valid subset for multiple lock combinations', () => {
  const mixed = hand('6-hearts', '7-hearts', '8-hearts', '9-hearts', '9-clubs', '9-spades', '9-diamonds', '10-hearts', 'J-hearts');
  const masks = [];
  for (let mask = 1; mask < 2 ** mixed.length; mask += 1) {
    if (getPhomKind(mixed.filter((_, index) => mask & (1 << index)))) masks.push(mask);
  }
  const covers = new Set([0]);
  for (const mask of masks) {
    for (const occupied of [...covers]) if (!(occupied & mask)) covers.add(occupied | mask);
  }
  for (let lock = 0; lock < 2 ** mixed.length; lock += 1) {
    let expected = Infinity;
    for (const covered of covers) {
      if ((covered & lock) === lock) {
        expected = Math.min(expected, mixed.reduce((sum, card, index) => sum + ((covered & (1 << index)) ? 0 : phomPoints(card)), 0));
      }
    }
    const ids = mixed.filter((_, index) => lock & (1 << index)).map(({ id }) => id);
    const actual = findOptimalPhoms(mixed, ids);
    assert.equal(actual?.points ?? Infinity, expected);
    if (actual) {
      const used = actual.phoms.flat().map(({ id }) => id);
      assert.equal(used.length, new Set(used).size);
      assert.ok(ids.every((id) => used.includes(id)));
    }
  }
});

test('eating must preserve previously locked phỏms, and neither the eaten card nor a required support can be discarded', () => {
  const state = fixture([hand('7-hearts', '8-hearts', '9-hearts', '9-clubs', '2-clubs'), [], [], []], {
    phase: 'acquire', stock: hand('K-clubs'), discards: [{ card: cards.get('9-diamonds'), from: 3 }],
  });
  state.players[0].eaten = [{ card: cards.get('7-hearts'), from: 3 }];
  assert.deepEqual(getValidMoves(state).map(({ id }) => id), ['draw']);
  state.players[0].eaten = [];
  const ate = play(state, 'eat');
  assert.deepEqual(ate.discards, []);
  assert.deepEqual(ate.players[0].lockedCardIds, ['9-diamonds']);
  assert.throws(() => applyMove(ate, { id: 'discard:9-diamonds' }), RangeError);
  assert.throws(() => applyMove(ate, { id: 'discard:9-clubs' }), RangeError);
  assert.ok(getValidMoves(ate).some(({ id }) => id === 'discard:7-hearts'));
  assert.throws(() => applyMove(ate, { id: 'draw' }), RangeError);
  assert.deepEqual(getValidMoves({ ...state, discards: [{ card: cards.get('9-diamonds'), from: 2 }] }).map(({ id }) => id), ['draw']);
});

test('Ù settles immediately after a draw or discard, and the third eat triggers Ù đền with an ăn chốt charge', () => {
  const nine = hand('3-spades', '4-spades', '5-spades', '6-spades', '8-hearts', '8-diamonds', '8-clubs', 'J-clubs', 'Q-clubs');
  const draw = fixture([nine, [], [], []], { phase: 'acquire', stock: hand('K-clubs') });
  const immediate = play(draw, 'draw');
  assert.equal(immediate.result.reason, 'u');
  assert.deepEqual(immediate.result.scores, [15, -5, -5, -5]);
  const ten = fixture([[...nine.filter(({ id }) => id !== '6-spades'), ...hand('K-clubs', '2-hearts')], [], [], []]);
  assert.equal(play(ten, 'discard:2-hearts').result.reason, 'u');

  const eater = hand('3-clubs', '4-clubs', '5-clubs', '7-hearts', '8-hearts', '9-hearts', 'J-spades', 'Q-spades', '2-spades');
  const liable = fixture([[], eater, [], []], { phase: 'acquire', index: 1, discards: [{ card: cards.get('K-spades'), from: 0 }] });
  liable.players[1].turns = 3;
  liable.players[1].eaten = ['5-clubs', '9-hearts'].map((id) => ({ card: cards.get(id), from: 0 }));
  const den = play(liable, 'eat');
  assert.equal(den.result.reason, 'den');
  assert.equal(den.result.payerIndex, 0);
  assert.deepEqual(den.result.scores, [-19, 19, 0, 0]);
  assert.deepEqual(den.result.transfers.map(({ reason, points }) => [reason, points]), [['Ăn chốt', 4], ['Ù đền', 15]]);
  assert.equal(findOptimalPhoms(den.players[1].hand, den.players[1].lockedCardIds).points, 2);
});

test('turn four hạ phỏm, extends both kinds of earlier phỏms, sends repeatedly and reserves a discard', () => {
  const sender = hand('K-hearts', 'K-diamonds', 'K-clubs', '2-hearts', '3-hearts', '7-hearts', '8-hearts', 'A-spades', '10-diamonds', 'Q-clubs');
  const state = fixture([[], [], sender, []], { phase: 'lay', index: 2 });
  state.players[0].laid = true;
  state.players[0].turns = 4;
  state.players[0].phoms = [hand('4-hearts', '5-hearts', '6-hearts'), hand('8-clubs', '8-diamonds', '8-spades')];
  state.players[2].turns = 3;
  let next = play(state, 'lay');
  assert.equal(next.players[2].phoms.length, 1);
  assert.equal(next.players[2].hand.length, 7);
  assert.throws(() => applyMove(next, { id: 'send:0:0:2-hearts' }), RangeError);
  assert.ok(getBotMove(next).id.startsWith('send:'));
  for (const id of ['send:0:0:3-hearts', 'send:0:0:2-hearts', 'send:0:1:8-hearts', 'send:0:0:7-hearts']) next = play(next, id);
  assert.deepEqual(next.players[0].phoms.map((phom) => phom.length), [6, 4]);
  assert.equal(next.players[2].sentCount, 4);
  assert.deepEqual(next.players[2].hand.map(({ id }) => id), ['A-spades', '10-diamonds', 'Q-clubs']);
  assert.ok(next.players[0].phoms.every(getPhomKind));
  const advanced = play(next, 'discard:Q-clubs');
  assert.equal(advanced.currentPlayerIndex, 3);
  assert.equal(advanced.players[2].turns, 4);
  assert.deepEqual(advanced.discards.at(-1), { card: cards.get('Q-clubs'), from: 2, turn: 4 });
});

test('Móm loses to any hạ, ties use hạ order, and zero after gửi is not Ù', () => {
  const final = fixture([hand('A-hearts'), hand('Q-hearts'), hand('K-diamonds'), hand('8-hearts', '7-diamonds')], { phase: 'send', index: 3 });
  final.players.forEach((player, index) => { player.laid = true; player.turns = index === 3 ? 3 : 4; });
  final.players[1].phoms = [hand('8-clubs', '8-diamonds', '8-spades'), hand('4-diamonds', '5-diamonds', '6-diamonds')];
  final.players[2].phoms = [hand('9-spades', '9-diamonds', '9-hearts')];
  final.players[3].phoms = [hand('2-spades', '3-spades', '4-spades')];
  const sent = play(final, 'send:1:0:8-hearts');
  assert.deepEqual(getValidMoves(sent).map(({ id }) => id), ['discard:7-diamonds']);
  const results = play(sent, 'discard:7-diamonds').result;
  assert.equal(results.reason, 'points');
  assert.equal(results.winnerIndex, 3);
  assert.deepEqual(results.order, [3, 1, 2, 0]);
  assert.equal(results.points[0].mom, true);
  assert.equal(results.points[3].deadwood, 0);
  assert.deepEqual(results.scores, [-4, -1, -2, 7]);

  const tie = fixture([hand('A-hearts'), hand('Q-hearts'), hand('Q-spades'), hand('7-diamonds')], { phase: 'send', index: 3 });
  tie.players.forEach((player, index) => { player.laid = true; player.turns = index === 3 ? 3 : 4; });
  tie.players[1].phoms = [hand('8-clubs', '8-diamonds', '8-spades')];
  tie.players[2].phoms = [hand('9-spades', '9-diamonds', '9-hearts')];
  assert.equal(play(tie, 'discard:7-diamonds').result.winnerIndex, 1);
  tie.players[1].phoms = [];
  tie.players[2].phoms = [];
  assert.equal(play(tie, 'discard:7-diamonds').result.outcome, 'draw');
});

test('bot keeps a live cạ and avoids visibly related cards on the chốt', () => {
  const open = fixture([hand('K-clubs', 'K-spades', 'Q-hearts', '2-diamonds'), [], [], []]);
  assert.equal(getBotMove(open).id, 'discard:Q-hearts');
  const chot = fixture([hand('Q-hearts', 'J-spades', '2-diamonds'), [], [], []], { phase: 'send' });
  chot.players[0].turns = 3;
  chot.players[0].laid = true;
  chot.players[1].eaten = [{ card: cards.get('Q-clubs'), from: 0 }];
  assert.equal(getHint(chot).move.id, 'discard:J-spades');
});

test('500 bot games honor all four-turn limits, keep locks legal and conserve 52 cards and points', () => {
  let seed = 53819;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  let sent = 0;
  let ordinary = 0;
  for (let game = 0; game < 500; game += 1) {
    let state = createInitialState({ random, previousWinnerIndex: game % 4 });
    for (let step = 0; step < 90 && !state.result; step += 1) {
      const move = getBotMove(state);
      assert.ok(getValidMoves(state).some(({ id }) => id === move?.id), `Ván ${game + 1}, bước ${step + 1}`);
      if (move.id.startsWith('send:')) sent += 1;
      state = applyMove(state, move);
      for (const player of state.players) {
        assert.ok(player.turns <= 4);
        if (player.laid) {
          assert.ok(player.phoms.every(getPhomKind));
          assert.ok(player.eaten.every(({ card }) => player.phoms.some((phom) => phom.some(({ id }) => id === card.id))));
        } else if (player.eaten.length > 0) {
          assert.ok(findOptimalPhoms(player.hand, player.eaten.map(({ card }) => card)));
        }
      }
      const all = [...state.stock, ...state.discards.map(({ card }) => card),
        ...state.players.flatMap(({ hand, phoms }) => [...hand, ...phoms.flat()])];
      assert.equal(all.length, 52);
      assert.equal(new Set(all.map(({ id }) => id)).size, 52);
    }
    assert.ok(state.result, `Ván ${game + 1} phải kết thúc`);
    assert.deepEqual(getValidMoves(state), []);
    assert.equal(state.result.scores.reduce((sum, points) => sum + points, 0), 0);
    if (state.result.reason === 'points') {
      ordinary += 1;
      assert.ok(state.players.every(({ turns, laid }) => turns === 4 && laid));
    }
  }
  assert.ok(sent > 0 && ordinary > 0);
});
