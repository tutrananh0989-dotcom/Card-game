import { createDeck, getCardId, getCardLabel, RANKS, shuffleDeck, SUITS } from './deck.js';

export const climbingRanks = Object.freeze([...RANKS.slice(1), '2']);
export const ordinaryStraightRanks = Object.freeze(climbingRanks.slice(0, -1));
export const suitOrder = Object.freeze({ spades: 0, clubs: 1, diamonds: 2, hearts: 3 });
const matchingKinds = ['single', 'pair', 'triple', 'quad'];
const comboNames = { pair: 'đôi', triple: 'sám cô', quad: 'tứ quý' };

export function compareRanks(first, second) {
  return climbingRanks.indexOf(first.rank) - climbingRanks.indexOf(second.rank);
}

export function compareCards(first, second) {
  return compareRanks(first, second) || suitOrder[first.suit] - suitOrder[second.suit];
}

export function rankGroups(cards, ranks = climbingRanks) {
  const groups = new Map(climbingRanks.map((rank) => [rank, []]));
  for (const card of cards) groups.get(card.rank).push(card);
  return ranks.map((rank) => groups.get(rank));
}

export function areDistinctCards(cards) {
  return Array.isArray(cards) && cards.length > 0 &&
    cards.every((card) => card && climbingRanks.includes(card.rank) && Object.hasOwn(suitOrder, card.suit)) &&
    new Set(cards.map(({ rank, suit }) => getCardId(rank, suit))).size === cards.length;
}

export function combo(kind, cards) {
  return { kind, cards, top: cards.at(-1) };
}

function subsets(cards, count, start = 0) {
  if (count === 0) return [[]];
  const choices = [];
  for (let index = start; index <= cards.length - count; index += 1) {
    for (const rest of subsets(cards, count - 1, index + 1)) choices.push([cards[index], ...rest]);
  }
  return choices;
}

export function consecutiveCombos(groups, width, kind, minimum = 3, maximum = Infinity) {
  const choices = groups.map((group) => subsets(group, width));
  const results = [];
  for (let start = 0; start <= choices.length - minimum; start += 1) {
    let sequences = [[]];
    for (let end = start; end < choices.length && end - start < maximum && choices[end].length > 0; end += 1) {
      sequences = sequences.flatMap((sequence) => choices[end].map((choice) => [...sequence, ...choice]));
      if (end - start + 1 >= minimum) {
        for (const sequence of sequences) results.push(combo(kind, sequence));
      }
    }
  }
  return results;
}

export function matchingCombos(groups) {
  return groups.flatMap((group) => matchingKinds.flatMap((kind, index) =>
    subsets(group, index + 1).map((cards) => combo(kind, cards)),
  ));
}

export function detectMatching(cards) {
  if (!cards.every(({ rank }) => rank === cards[0].rank)) return null;
  return combo(matchingKinds[cards.length - 1], [...cards].sort(compareCards));
}

export function straightWindows(ranks, size) {
  return ranks.slice(0, Math.max(0, ranks.length - size + 1)).map((_, start) => ranks.slice(start, start + size));
}

export function detectStraight(cards, ranks = ordinaryStraightRanks, maxLength = ranks.length) {
  if (cards.length < 3 || cards.length > maxLength) return null;
  const byRank = new Map(cards.map((card) => [card.rank, card]));
  if (byRank.size !== cards.length) return null;
  const sequence = straightWindows(ranks, cards.length).find((ranks) => ranks.every((rank) => byRank.has(rank)));
  return sequence ? combo('straight', sequence.map((rank) => byRank.get(rank))) : null;
}

export function describeCombo(play) {
  if (play.kind === 'single') return getCardLabel(play.top).replace(/^2 /, 'Heo ');
  if (play.kind === 'straight') return `sảnh ${play.cards.map(({ rank }) => rank).join('-')}`;
  if (play.kind === 'pairRun') return `${play.cards.length / 2} đôi thông ${play.cards[0].rank}–${play.top.rank}`;
  return `${comboNames[play.kind]} ${play.top.rank === '2' ? 'Heo' : play.top.rank}`;
}

export function playMove(play, isChop = false) {
  const cardIds = play.cards.map(({ id }) => id);
  return { id: `play:${cardIds.join(',')}`, label: isChop ? 'Chặt' : 'Đánh bài', cardIds, combo: play, isChop };
}

export function isHeoChop(play, target) {
  return play.kind === 'quad' && target?.kind === 'single' && target.top.rank === '2';
}

export function canFinishWithoutHeo(play, handSize) {
  return play.cards.length !== handSize || !play.cards.some(({ rank }) => rank === '2');
}

export function dealClimbing(count, handSize, random) {
  const deck = shuffleDeck(createDeck(), random);
  const dealt = deck.slice(0, count * handSize);
  const players = Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: dealt.filter((_, position) => position % count === index).sort(compareCards),
  }));
  return { players, stock: deck.slice(dealt.length), trick: null, tableCards: [], playedCards: [], passed: [], forfeited: [], log: [] };
}

export function nextActiveSeat(state, from) {
  const count = state.players.length;
  for (let offset = 1; offset <= count; offset += 1) {
    const index = (from + offset) % count;
    if (!state.forfeited.includes(index) && state.players[index].hand.length > 0) return index;
  }
  return null;
}

export function advanceClimbingTurn(state) {
  const count = state.players.length;
  const leader = state.trick.playerIndex;
  for (let index = (state.currentPlayerIndex + 1) % count; index !== leader; index = (index + 1) % count) {
    if (!state.forfeited.includes(index) && !state.passed.includes(index)) return { ...state, currentPlayerIndex: index };
  }
  return {
    ...state, currentPlayerIndex: leader, trick: null, tableCards: [], passed: [],
    log: state.players[leader].hand.length === 0 ? state.log : [...state.log, `${state.players[leader].name} giữ lượt và mở vòng mới.`],
  };
}

export function passClimbingTurn(state) {
  const index = state.currentPlayerIndex;
  return advanceClimbingTurn({ ...state, passed: [...state.passed, index], log: [...state.log, `${state.players[index].name} bỏ lượt.`] });
}

export function playClimbingCards(state, move) {
  const index = state.currentPlayerIndex;
  const player = state.players[index];
  const hand = player.hand.filter(({ id }) => !move.cardIds.includes(id));
  const players = state.players.map((seat, seatIndex) => seatIndex === index ? { ...player, hand } : seat);
  const action = move.isChop ? 'chặt bằng' : 'đánh';
  return {
    ...state, players, trick: { playerIndex: index, combo: move.combo }, tableCards: move.combo.cards,
    playedCards: [...state.playedCards, ...move.combo.cards],
    log: [...state.log, `${player.name} ${action} ${describeCombo(move.combo)}.`],
  };
}

export function forfeitHeo(state) {
  const index = state.currentPlayerIndex;
  const player = state.players[index];
  const next = {
    ...state, forfeited: [...state.forfeited, index],
    players: state.players.map((seat, i) => i === index ? { ...player, revealed: true, roleLabel: undefined, scoreLabel: 'Thối 2' } : seat),
    log: [...state.log, `${player.name} thối 2 và dừng ván.`],
  };
  return { ...next, currentPlayerIndex: nextActiveSeat(next, index) };
}

export function colorCount(cards) {
  return cards.filter(({ suit }) => SUITS[suit].color === 'red').length;
}
