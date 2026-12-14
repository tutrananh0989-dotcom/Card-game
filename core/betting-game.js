import { applyBettingMove, commitChips, createBettingPlayers, getBettingMoves, settlePots, startBettingRound } from './betting.js';
import { getRankValue, shuffleDeck } from './deck.js';
import { createPokerDeck, evaluateVisibleHand } from './poker-eval.js';

export const bettingPlayerCounts = [2, 3, 4, 5, 6];
const streets = {
  lieng: ['Vòng cược'], stud: ['2 lá', '3 lá', '4 lá', '5 lá'], holdem: ['Pre-flop', 'Flop', 'Turn', 'River'],
};

export function evaluateLieng(hand) {
  const ranks = hand.map(({ rank }) => getRankValue(rank)).sort((a, b) => a - b);
  const [low, middle, high] = ranks;
  if (low === high) return { category: 3, score: 300 + high, name: 'Sáp' };
  if (low === 2 && middle === 3 && high === 14) return { category: 2, score: 203, name: 'Liêng' };
  if (middle === low + 1 && high === middle + 1) return { category: 2, score: 200 + high, name: 'Liêng' };
  if (ranks.every((rank) => rank >= 11 && rank <= 13)) return { category: 1, score: 100, name: 'Ảnh (Đĩ)' };
  const points = hand.reduce((sum, { rank }) => sum + (rank === 'A' ? 1 : Math.min(getRankValue(rank), 10)), 0) % 10;
  return { category: 0, score: points, name: `${points} điểm` };
}

export function describeBettingHand(state, index) {
  const hand = state.players[index].hand;
  return state.variant === 'lieng' ? evaluateLieng(hand) : evaluateVisibleHand([...hand, ...state.tableCards]);
}

function summary(state) {
  const { players, currentPlayerIndex } = state.betting;
  return {
    ...state, currentPlayerIndex,
    tableNote: `${streets[state.variant][state.street]} · Hũ ${players.reduce((sum, seat) => sum + seat.committed, 0)} Xu${state.practice ? ' · Ván tập' : ''}`,
    players: state.players.map((player, index) => ({
      ...player, publicCards: state.variant === 'stud' ? player.hand.slice(1) : undefined,
      roleLabel: players[index].folded ? 'Đã úp bỏ' : `${players[index].stack} Xu${players[index].stack === 0 ? ' · Tất tay' : ''} · Đã cược ${players[index].streetBet} Xu`,
      scoreLabel: index === 0 ? describeBettingHand(state, index).name : undefined,
    })),
  };
}

function dealStreet(state) {
  const street = state.street + 1;
  let { deck, tableCards, players, burned } = state;
  if (state.variant === 'holdem') {
    const count = street === 1 ? 3 : 1;
    burned = [...burned, deck[0]];
    tableCards = [...tableCards, ...deck.slice(1, count + 1)];
    deck = deck.slice(count + 1);
  } else {
    let dealt = 0;
    players = players.map((player, index) => state.betting.players[index].folded ? player :
      { ...player, hand: [...player.hand, deck[dealt++]] });
    deck = deck.slice(dealt);
  }
  return startStreet({ ...state, street, deck, tableCards, players, burned,
    log: [...state.log, `Đã chia ${streets[state.variant][street]}.`] });
}

function startStreet(state) {
  const { variant, button, players, street } = state;
  const count = players.length;
  let options = { first: (button + 1) % count };
  if (variant === 'holdem' && street === 0) {
    const small = count === 2 ? button : (button + 1) % count;
    const big = (small + 1) % count;
    const blinds = Array(count).fill(0);
    blinds[small] = 5;
    blinds[big] = 10;
    options = { first: (big + 1) % count, blinds };
  } else if (variant === 'stud') {
    const seated = Array.from({ length: count }, (_, i) => (button + i + 1) % count)
      .filter((index) => !state.betting.players[index].folded);
    options.first = seated.reduce((best, index) => evaluateVisibleHand(players[index].hand.slice(1)).score >
      evaluateVisibleHand(players[best].hand.slice(1)).score ? index : best);
  }
  return { ...state, betting: startBettingRound(state.betting.players, options) };
}

function finish(state, live) {
  const showdown = live.length > 1;
  const hands = state.players.map((_, index) => live.includes(index) && showdown ? describeBettingHand(state, index) : null);
  const { pots, payouts, refunds } = settlePots(state.betting.players, hands.map((hand) => hand?.score ?? 0),
    { first: (state.button + 1) % state.players.length });
  const net = payouts[0] + refunds[0] - state.betting.players[0].committed;
  const winners = [...new Set(pots.flatMap(({ winners }) => winners))];
  const description = pots.map(({ amount, winners }, index) => `${index === 0 ? 'Hũ chính' : `Hũ phụ ${index}`}: ${winners.map((seat) => {
    const name = state.players[seat].name;
    return hands[seat] ? `${name} (${hands[seat].name})` : name;
  }).join(', ')} nhận ${amount} Xu`).join(' · ');
  const balance = net === 0 ? 'Bạn hòa Xu.' : `Bạn ${net > 0 ? 'lãi' : 'mất'} ${Math.abs(net)} Xu${state.practice ? ' tập' : ''}.`;
  const message = `${description || `${state.players[live[0]].name} giữ lượt khi các đối thủ đã úp bài`}. ${balance}`;
  const finalState = summary(state);
  return {
    ...finalState, currentPlayerIndex: null,
    players: finalState.players.map((player, index) => ({
      ...player, revealed: showdown && live.includes(index), scoreLabel: hands[index]?.name ?? player.scoreLabel,
      roleLabel: `${state.betting.players[index].stack + payouts[index] + refunds[index]} Xu`,
    })),
    result: {
      outcome: net > 0 ? 'win' : net < 0 ? 'loss' : 'draw', chipsDelta: state.practice ? 0 : net, net,
      message, pots, payouts, refunds, winners, nextButtonIndex: (state.button + 1) % state.players.length,
    },
    log: [...state.log, message],
  };
}

function advance(state) {
  while (true) {
    const live = state.betting.players.flatMap(({ folded }, index) => folded ? [] : [index]);
    if (live.length === 1) return finish(state, live);
    if (state.betting.currentPlayerIndex !== null) return summary(state);
    if (state.street === streets[state.variant].length - 1) return finish(state, live);
    state = dealStreet(state);
  }
}

export function createBettingGame(variant, { playerCount = 4, chips = 1000, buttonIndex = 0, random = Math.random } = {}) {
  if (!bettingPlayerCounts.includes(playerCount) || !Number.isSafeInteger(chips) || chips < 0) throw new RangeError('Thiết lập bàn cược không hợp lệ.');
  const button = Number.isInteger(buttonIndex) && buttonIndex >= 0 && buttonIndex < playerCount ? buttonIndex : 0;
  const deck = shuffleDeck(createPokerDeck(variant === 'stud' ? 32 : 52), random);
  const handSize = variant === 'lieng' ? 3 : 2;
  const players = Array.from({ length: playerCount }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: Array.from({ length: handSize }, (_, card) => deck[card * playerCount + index]),
  }));
  const stacks = [chips === 0 ? 100 : Math.min(chips, 200), ...[85, 125, 175, 200, 95].slice(0, playerCount - 1)];
  const bettingPlayers = createBettingPlayers(stacks).map((player) => commitChips(player, variant === 'holdem' ? 0 : 5));
  return advance(startStreet({
    variant, button, players, street: 0, practice: chips === 0, deck: deck.slice(playerCount * handSize),
    tableCards: [], burned: [], betting: { players: bettingPlayers },
    log: [variant === 'holdem' ? 'Đã chia bài tẩy. Cược mù nhỏ 5 Xu, cược mù lớn 10 Xu.' : 'Đã chia bài. Mỗi ghế góp tối đa 5 Xu đầu ván.'],
  }));
}

export function getGameBettingMoves(state, index = state.currentPlayerIndex) {
  return state.result ? [] : getBettingMoves(state.betting, index);
}

export function applyGameBettingMove(state, move) {
  if (state.result) throw new RangeError('Ván bài đã kết thúc.');
  const legal = getGameBettingMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Hành động cược không hợp lệ.');
  const name = state.players[state.currentPlayerIndex].name;
  return advance({ ...state, betting: applyBettingMove(state.betting, legal), log: [...state.log, `${name}: ${legal.label}.`] });
}
