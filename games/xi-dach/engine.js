import { createDeck, shuffleDeck } from '../../core/deck.js';

export const id = 'xi-dach';
export const name = 'Xì Dách';
export const category = 'So điểm trực tiếp';
export const playerCount = 4;
export const tableOptions = [{
  key: 'dealer', label: 'Nhà cái', initial: 'bot', choices: [
    { value: 'bot', label: 'Bot làm Nhà cái' },
    { value: 'human', label: 'Bạn làm Nhà cái' },
  ],
}];

const tenRanks = ['10', 'J', 'Q', 'K'];
const strength = { bust: 0, normal: 1, five: 2, blackjack: 3, doubleAce: 4 };

export function evaluateHand(hand) {
  const aces = hand.filter(({ rank }) => rank === 'A').length;
  const base = hand.reduce((total, { rank }) => total + (rank === 'A' ? 0 : tenRanks.includes(rank) ? 10 : Number(rank)), 0);
  const aceValues = hand.length === 2 ? [1, 10, 11] : hand.length === 3 ? [1, 10] : [1];
  let totals = [base];
  for (let index = 0; index < aces; index += 1) {
    totals = totals.flatMap((total) => aceValues.map((value) => total + value));
  }
  const playable = totals.filter((total) => total <= 21);
  const points = playable.length ? Math.max(...playable) : Math.min(...totals);

  if (hand.length === 2 && aces === 2) return { kind: 'doubleAce', points };
  if (hand.length === 2 && aces === 1 && base === 10) return { kind: 'blackjack', points };
  if (points > 21) return { kind: 'bust', points };
  return { kind: hand.length === 5 ? 'five' : 'normal', points };
}

export function compareHands(child, dealer) {
  if (child.kind === 'bust' && dealer.kind === 'bust') return -1;
  const difference = strength[child.kind] - strength[dealer.kind];
  if (difference !== 0) return Math.sign(difference);
  if (child.kind === 'five') return Math.sign(dealer.points - child.points);
  if (child.kind === 'normal') return Math.sign(child.points - dealer.points);
  return 0;
}

function isNatural({ kind }) {
  return kind === 'doubleAce' || kind === 'blackjack';
}

function describe({ kind, points }) {
  if (kind === 'doubleAce') return 'Xì Bàn';
  if (kind === 'blackjack') return 'Xì Dách';
  if (kind === 'five') return `Ngũ Linh · ${points} điểm`;
  if (kind === 'bust') return `Quắc · ${points} điểm`;
  return `${points} điểm`;
}

function updateHand(player, hand, isDealer) {
  const score = evaluateHand(hand);
  const status = score.kind === 'normal' ?
    (score.points < (isDealer ? 15 : 16) ? ' · Chưa đủ tuổi' : isDealer ? ' · Đủ tuổi' : '') : '';
  return { ...player, hand, scoreLabel: describe(score) + status };
}

function settle(state, indices) {
  const dealer = state.players[state.dealerIndex];
  const dealerScore = evaluateHand(dealer.hand);
  const comparisons = indices.map((index) => {
    const childScore = evaluateHand(state.players[index].hand);
    return { index, outcome: compareHands(childScore, dealerScore), childScore, dealerScore };
  });
  const resolved = [...state.comparisons, ...comparisons];
  const complete = resolved.length === state.players.length - 1;
  const players = state.players.map((player, index) =>
    indices.includes(index) || (index === state.dealerIndex && complete) ? { ...player, revealed: true } : player);
  const log = [...state.log, ...comparisons.map(({ index, outcome, childScore }) => {
    const verdict = outcome > 0 ? 'thắng' : outcome < 0 ? 'thua' : 'hòa';
    return `${players[index].name} (${describe(childScore)}) ${verdict} khi so với Nhà cái.`;
  })];
  if (!complete) return { ...state, players, comparisons: resolved, log };

  const isHumanDealer = state.dealerIndex === 0;
  const wins = resolved.filter(({ outcome }) => outcome < 0).length;
  const losses = resolved.filter(({ outcome }) => outcome > 0).length;
  const net = isHumanDealer ? wins - losses : resolved.find(({ index }) => index === 0).outcome;
  const outcome = net > 0 ? 'win' : net < 0 ? 'loss' : 'draw';
  const resultText = net > 0 ? 'Bạn thắng' : net < 0 ? 'Bạn thua' : 'Bạn hòa';
  const humanComparison = resolved.find(({ index }) => index === 0);
  const message = isHumanDealer ? `${resultText}: ${wins} thắng, ${losses} thua, ${resolved.length - wins - losses} hòa.` :
    `${resultText}: ${describe(humanComparison.childScore)} so với ${describe(humanComparison.dealerScore)} của Nhà cái.`;

  return { ...state, players, comparisons: resolved, currentPlayerIndex: null, log, result: { outcome, message } };
}

function pendingChildren(state) {
  return state.players.flatMap((_, index) =>
    index !== state.dealerIndex && !state.comparisons.some((comparison) => comparison.index === index) ? [index] : []);
}

function nextTurn(state) {
  if (state.result) return state;
  const nextChild = pendingChildren(state).find((index) => !state.players[index].finished);
  const tableNote = nextChild === undefined ? 'Nhà cái có thể xét bài khi đủ 15 điểm.' : 'Các Nhà con rút bài trước.';
  return { ...state, currentPlayerIndex: nextChild ?? state.dealerIndex, tableNote };
}

export function createInitialState({ playerCount: count = 4, dealer = 'bot', random = Math.random } = {}) {
  if (count !== playerCount) throw new RangeError('Xì Dách cần 1 Nhà cái và 3 Nhà con.');
  if (dealer !== 'bot' && dealer !== 'human') throw new RangeError('Lựa chọn Nhà cái không hợp lệ.');

  const dealerIndex = dealer === 'human' ? 0 : 1;
  const deck = shuffleDeck(createDeck(), random);
  const players = Array.from({ length: count }, (_, index) => {
    const isDealer = index === dealerIndex;
    const name = index === 0 ? 'Bạn' : `Bot ${index}`;
    return updateHand({ name, roleLabel: isDealer ? 'Nhà cái' : 'Nhà con' }, [deck[index], deck[index + count]], isDealer);
  });
  const state = {
    players, deck: deck.slice(count * 2), dealerIndex, comparisons: [],
    log: [`${players[dealerIndex].name} làm Nhà cái. Mỗi người nhận hai lá bài.`],
  };
  const children = pendingChildren(state);
  if (isNatural(evaluateHand(players[dealerIndex].hand))) return settle(state, children);
  const naturals = children.filter((index) => isNatural(evaluateHand(players[index].hand)));
  return nextTurn(naturals.length > 0 ? settle(state, naturals) : state);
}

export function getValidMoves(state) {
  if (state.result) return [];
  const current = state.currentPlayerIndex;
  const hand = state.players[current].hand;
  const points = evaluateHand(hand).points;
  const moves = hand.length < 5 && state.deck.length > 0 ? [{ id: 'draw', label: 'Rút thêm' }] : [];
  if (current !== state.dealerIndex) {
    if (points >= 16) moves.push({ id: 'stand', label: 'Dằn' });
  } else if (points >= 15) {
    moves.push({ id: 'inspect-all', label: 'Xét tất cả' });
    for (const target of pendingChildren(state)) {
      moves.push({ id: `inspect-${target}`, label: `Xét bài ${state.players[target].name}`, target });
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const legal = getValidMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  if (legal.id === 'inspect-all') return settle(state, pendingChildren(state));
  if (legal.target !== undefined) return settle(state, [legal.target]);

  const index = state.currentPlayerIndex;
  const player = state.players[index];
  const players = [...state.players];
  if (legal.id === 'stand') {
    players[index] = { ...player, finished: true };
    return nextTurn({ ...state, players, log: [...state.log, `${player.name} dằn bài.`] });
  }

  const [card, ...deck] = state.deck;
  const hand = [...player.hand, card];
  const score = evaluateHand(hand);
  const isDealer = index === state.dealerIndex;
  players[index] = updateHand(player, hand, isDealer);
  const next = { ...state, players, deck, log: [...state.log, `${player.name} rút thêm một lá.`] };
  if (score.kind === 'bust' || score.kind === 'five') {
    if (isDealer) return settle(next, pendingChildren(next));
    players[index].finished = true;
    return nextTurn(next);
  }
  return next;
}
