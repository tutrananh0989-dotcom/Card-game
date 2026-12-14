import { createDeck, getCardLabel, getRankValue, shuffleDeck, SUITS } from '../../core/deck.js';

export const id = 'catte';
export const name = 'Cát Tê (Sắt Tê)';
export const category = 'Đánh chặn & Xả bài';
export const playerCount = [2, 3, 4, 5, 6];
export const defaultPlayerCount = 4;

export function beats(card, lead) {
  return card.suit === lead.suit && getRankValue(card.rank) > getRankValue(lead.rank);
}

export function detectInstantWin(hand) {
  if (hand.length !== 6) return null;
  const ranks = hand.map(({ rank }) => getRankValue(rank));
  const quad = ranks.find((rank) => ranks.filter((other) => other === rank).length === 4);
  if (quad) return { name: 'Tứ quý', priority: 3, high: quad };
  const high = Math.max(...ranks);
  if (hand.every(({ suit }) => suit === hand[0].suit)) return { name: '6 lá đồng chất', priority: 2, high };
  return high < 6 ? { name: '6 lá đều nhỏ hơn 6', priority: 1, high } : null;
}

function describe(state) {
  const stage = state.round <= 4 ? 'Tranh tùng' : state.round === 5 ? 'Chưng' : 'So bài';
  const suit = state.highest ? ` · Chất ${SUITS[state.highest.card.suit].label}` : '';
  return {
    ...state, tableNote: `Vòng ${state.round}/6 · ${stage}${suit}`,
    tableCards: state.plays.map(({ card, faceDown }) => faceDown ? null : card),
    players: state.players.map((player) => ({
      ...player, roleLabel: player.status === 'dead' ? 'Chết tùng' : player.status === 'folded' ? 'Đã úp vòng Chưng' :
        `${player.tung} tùng`,
    })),
  };
}

function finish(state, winnerIndex, instantWin = null) {
  const name = state.players[winnerIndex].name;
  const message = instantWin ? `${name} thắng trắng với ${instantWin}.` : `${name} thắng ván với lá ${getCardLabel(state.highest.card)} ở vòng so bài.`;
  const finished = describe(state);
  return {
    ...finished, currentPlayerIndex: null,
    players: finished.players.map((player, index) => index === winnerIndex ? {
      ...player, revealed: Boolean(instantWin), scoreLabel: instantWin ?? 'Thắng ván',
    } : player),
    log: [...state.log, message],
    result: { outcome: winnerIndex === 0 ? 'win' : 'loss', winnerIndex, instantWin, message },
  };
}

function seatsFrom(players, first) {
  return Array.from({ length: players.length }, (_, offset) => (first + offset) % players.length)
    .filter((index) => players[index].status === 'active');
}

export function createInitialState({ playerCount: count = defaultPlayerCount, previousWinnerIndex, random = Math.random } = {}) {
  if (!playerCount.includes(count)) throw new RangeError('Cát Tê cần từ 2 đến 6 người.');
  const deck = shuffleDeck(createDeck(), random);
  const dealt = deck.slice(0, count * 6);
  const players = Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: dealt.filter((_, position) => position % count === index),
    tung: 0, status: 'active',
  }));
  const first = Number.isInteger(previousWinnerIndex) && players[previousWinnerIndex] ? previousWinnerIndex : 0;
  const seats = seatsFrom(players, first);
  const state = {
    players, stock: deck.slice(dealt.length), round: 1, seats, currentPlayerIndex: first,
    highest: null, plays: [], history: [], log: [`${players[first].name} mở vòng đầu.`],
  };
  const specials = seats.flatMap((index) => {
    const special = detectInstantWin(players[index].hand);
    return special ? [{ ...special, index }] : [];
  }).sort((a, b) => b.priority - a.priority || b.high - a.high);
  return specials.length ? finish(state, specials[0].index, specials[0].name) : describe(state);
}

export function getValidMoves(state, index = state.currentPlayerIndex) {
  if (state.result || index !== state.currentPlayerIndex) return [];
  const { hand } = state.players[index];
  if (state.round === 6) return hand.map(({ id }) => ({ id: `show:${id}`, label: 'So bài', cardIds: [id] }));
  if (state.highest === null) return hand.map(({ id }) => ({
    id: `lead:${id}`, label: state.round === 5 ? 'Chưng' : 'Mở vòng', cardIds: [id],
  }));
  return [
    ...hand.filter((card) => beats(card, state.highest.card)).map(({ id }) => ({
      id: `beat:${id}`, label: state.round === 5 ? 'Đè bài Chưng' : 'Ăn tùng', cardIds: [id],
    })),
    ...hand.map(({ id }) => ({ id: `fold:${id}`, label: 'Úp bài', cardIds: [id] })),
  ];
}

export function applyMove(state, move) {
  const legal = getValidMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  const index = state.currentPlayerIndex;
  const player = state.players[index];
  const card = player.hand.find(({ id }) => id === legal.cardIds[0]);
  const faceDown = legal.id.startsWith('fold:');
  const entry = { index, card, faceDown };
  const plays = [...state.plays, entry];
  const highest = !faceDown && (!state.highest || beats(card, state.highest.card)) ? entry : state.highest;
  const players = [...state.players];
  players[index] = {
    ...player, hand: player.hand.filter(({ id }) => id !== card.id),
    status: faceDown && state.round === 5 ? 'folded' : player.status,
  };
  const action = faceDown ? 'úp bài' : `${legal.label.toLowerCase()} ${getCardLabel(card)}`;
  const log = [...state.log, `${player.name} ${action}.`];
  const next = { ...state, players, plays, highest, log };
  if (plays.length < state.seats.length) return describe({ ...next, currentPlayerIndex: state.seats[plays.length] });

  const winner = highest.index;
  const history = [...state.history, { round: state.round, plays, winnerIndex: winner }];
  if (state.round === 6) return finish({ ...next, history }, winner);
  if (state.round <= 4) {
    players[winner] = { ...players[winner], tung: players[winner].tung + 1 };
    log.push(`${players[winner].name} ăn tùng vòng ${state.round}.`);
  } else {
    log.push(`${players[winner].name} thắng vòng Chưng và mở vòng so bài.`);
  }
  if (state.round === 4) {
    players.forEach((seat, i) => {
      if (seat.tung === 0) {
        players[i] = { ...seat, status: 'dead' };
        log.push(`${seat.name} chết tùng.`);
      }
    });
  }
  return describe({
    ...next, history, round: state.round + 1, chungWinner: state.round === 5 ? winner : state.chungWinner,
    seats: seatsFrom(players, winner), currentPlayerIndex: winner, plays: [], highest: null,
  });
}
