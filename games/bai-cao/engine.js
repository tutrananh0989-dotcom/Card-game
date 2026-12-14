import { createDeck, getRankValue, shuffleDeck } from '../../core/deck.js';

export const id = 'bai-cao';
export const name = 'Bài Cào 3 Cây';
export const category = 'So điểm trực tiếp';
export const playerCount = [2, 3, 4, 5, 6];
export const tableOptions = [{
  key: 'mode', label: 'Chế độ', initial: 'bai-cao', choices: [
    { value: 'bai-cao', label: 'Bài Cào 52 lá' },
    { value: 'ba-cay', label: 'Ba Cây miền Bắc 36 lá' },
  ],
}];

const chipsFormat = new Intl.NumberFormat('vi-VN');
const suitStrength = { spades: 0, clubs: 1, hearts: 2, diamonds: 3 };
const faceRanks = ['J', 'Q', 'K'];
const pointValue = (rank) => rank === 'A' ? 1 : faceRanks.includes(rank) ? 10 : Number(rank);
const cardStrength = ({ rank, suit }) => suitStrength[suit] * 15 + getRankValue(rank);

export function scoreHand(hand, mode = 'bai-cao') {
  const units = hand.reduce((total, card) => total + pointValue(card.rank), 0) % 10;
  if (mode === 'ba-cay') {
    return { tier: 0, points: units || 10, highCard: Math.max(...hand.map(cardStrength)) };
  }
  const baTay = hand.length === 3 && hand.every(({ rank }) => faceRanks.includes(rank));
  return { tier: Number(baTay), points: units, highCard: 0 };
}

function compareScores(first, second) {
  return first.tier - second.tier || first.points - second.points || first.highCard - second.highCard;
}

function describeScore({ tier, points }) {
  return tier === 1 ? 'Ba Tây' : `${points} nút`;
}

export function createInitialState({ playerCount: count = 4, mode = 'bai-cao', chips = 1000, random = Math.random } = {}) {
  if (!playerCount.includes(count)) throw new RangeError('Bài Cào cần từ 2 đến 6 người chơi.');
  if (!tableOptions[0].choices.some(({ value }) => value === mode)) throw new RangeError('Chế độ không hợp lệ.');
  if (!Number.isSafeInteger(chips) || chips < 0) throw new RangeError('Số Xu không hợp lệ.');

  const fullDeck = createDeck();
  const deck = shuffleDeck(mode === 'ba-cay' ? fullDeck.filter(({ rank }) => pointValue(rank) < 10) : fullDeck, random);
  const players = Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: [deck[index], deck[index + count], deck[index + 2 * count]],
    faceDown: true,
  }));
  return {
    players, mode, chips, currentPlayerIndex: 0, phase: 'bet', stake: 0,
    tableNote: 'Bài đang úp. Chọn mức cược để bắt đầu.',
    log: ['Đã chia ba lá úp cho mỗi người. Chọn mức cược để bắt đầu.'],
  };
}

export function getValidMoves(state) {
  if (state.result) return [];
  if (state.phase === 'reveal') return [{ id: 'reveal', label: 'Lật bài' }];
  if (state.currentPlayerIndex !== 0) return [{ id: 'match', label: 'Theo cược' }];

  const stakes = [10, 25, 50].filter((stake) => stake <= state.chips);
  if (stakes.length === 0) stakes.push(state.chips);
  return stakes.map((stake) => ({
    id: `bet-${stake}`, stake,
    label: stake === 0 ? 'Chơi thử' : `Cược ${chipsFormat.format(stake)} Xu`,
  }));
}

function reveal(state) {
  const scores = state.players.map(({ hand }) => scoreHand(hand, state.mode));
  const best = scores.reduce((highest, score) => compareScores(score, highest) > 0 ? score : highest);
  const winners = scores.flatMap((score, index) => compareScores(score, best) === 0 ? [index] : []);
  const pot = state.stake * state.players.length;
  const share = Math.floor(pot / winners.length);
  const payouts = state.players.map((_, index) => {
    const place = winners.indexOf(index);
    return place === -1 ? 0 : share + Number(place < pot % winners.length);
  });
  const players = state.players.map((player, index) => ({
    ...player, faceDown: false, revealed: true, scoreLabel: describeScore(scores[index]),
  }));
  const chipsDelta = payouts[0] - state.stake;
  const outcome = !winners.includes(0) ? 'loss' : winners.length > 1 ? 'draw' : 'win';
  const rightSide = winners.map((index) => players[index].name).join(', ');
  const summary = winners.length === 1 ? `${rightSide} thắng với ${describeScore(best)}.` :
    `${rightSide} đồng hạng nhất với ${describeScore(best)} và chia hũ.`;
  const deltaLabel = chipsDelta === 0 ? 'Bạn giữ nguyên số Xu.' :
    `Bạn ${chipsDelta > 0 ? 'nhận' : 'mất'} ${chipsFormat.format(Math.abs(chipsDelta))} Xu.`;

  return {
    ...state, players, phase: 'finished', currentPlayerIndex: null, payouts,
    result: { outcome, chipsDelta, message: `${summary} ${deltaLabel}`, reveal: true },
    log: [...state.log, `${summary} ${deltaLabel}`],
  };
}

export function applyMove(state, move) {
  const legal = getValidMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  if (legal.id === 'reveal') return reveal(state);
  if (state.currentPlayerIndex === 0) {
    const message = legal.stake === 0 ? 'Bạn bắt đầu ván chơi thử.' : `Bạn cược ${chipsFormat.format(legal.stake)} Xu.`;
    const tableNote = legal.stake === 0 ? 'Bàn chơi thử' : `Mức cược mỗi ghế: ${chipsFormat.format(legal.stake)} Xu`;
    return { ...state, stake: legal.stake, currentPlayerIndex: 1, tableNote, log: [...state.log, message] };
  }

  const lastBot = state.currentPlayerIndex === state.players.length - 1;
  const name = state.players[state.currentPlayerIndex].name;
  const message = state.stake === 0 ? `${name} đã sẵn sàng.` : `${name} theo cược ${chipsFormat.format(state.stake)} Xu.`;
  return {
    ...state, currentPlayerIndex: lastBot ? 0 : state.currentPlayerIndex + 1,
    phase: lastBot ? 'reveal' : 'bet', log: [...state.log, message],
  };
}
