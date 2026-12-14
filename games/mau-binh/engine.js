import { createDeck, getRankValue, shuffleDeck } from '../../core/deck.js';
import { evaluateVisibleHand } from '../../core/poker-eval.js';

export const id = 'mau-binh';
export const name = 'Mậu Binh';
export const category = 'Ăn bài & Xếp bộ';
export const playerCount = 4;
export const chiSizes = [3, 5, 5];
export const chiNames = ['Chi đầu', 'Chi giữa', 'Chi cuối'];

const specials = [
  { name: 'Sảnh rồng', points: 13, priority: 4 },
  { name: '6 đôi', points: 6, priority: 3 },
  { name: '3 thùng', points: 4, priority: 2 },
  { name: '3 sảnh', points: 4, priority: 1 },
];

export function wholeHandSpecial(hand) {
  const counts = new Map();
  for (const { rank } of hand) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  if (counts.size === 13) return specials[0];
  return [...counts.values()].reduce((total, count) => total + Math.floor(count / 2), 0) >= 6 ? specials[1] : null;
}

export function frontTraits(cards) {
  const [low, middle, high] = cards.map(({ rank }) => getRankValue(rank)).sort((a, b) => a - b);
  return {
    flush: cards.every(({ suit }) => suit === cards[0].suit),
    straight: (middle === low + 1 && high === middle + 1) || (low === 2 && middle === 3 && high === 14),
  };
}

export function arrangementSpecial(front, middle, back) {
  if (front.flush && [middle, back].every(({ category }) => category === 5 || category === 8)) return specials[2];
  if (front.straight && [middle, back].every(({ category }) => category === 4 || category === 8)) return specials[3];
  return null;
}

export function evaluateLayout(layout) {
  if (!Array.isArray(layout) || layout.length !== 3 || !layout.every((chi, index) => Array.isArray(chi) && chi.length === chiSizes[index]) ||
      new Set(layout.flat().map((card) => card?.id)).size !== 13 || layout.flat().some((card) => !card?.id)) {
    throw new RangeError('Cần xếp đủ 13 lá khác nhau vào ba chi.');
  }
  const hands = layout.map(evaluateVisibleHand);
  const foul = hands[2].score < hands[1].score || hands[1].score < hands[0].score;
  const special = foul ? null : wholeHandSpecial(layout.flat()) ?? arrangementSpecial(frontTraits(layout[0]), hands[1], hands[2]);
  return { hands, foul, special };
}

export function chiPoints(index, { category }) {
  if (index === 0 && category === 3) return 3;
  if (index === 1 && category === 6) return 2;
  if (category === 7) return index === 1 ? 8 : 4;
  if (category === 8) return index === 1 ? 10 : 5;
  return 1;
}

export function compareLayouts(first, second) {
  if (first.foul || second.foul) {
    return { points: first.foul === second.foul ? 0 : first.foul ? -6 : 6, reason: 'Binh lủng' };
  }
  if (first.special || second.special) {
    const order = (first.special?.priority ?? 0) - (second.special?.priority ?? 0);
    return { points: order === 0 ? 0 : order > 0 ? first.special.points : -second.special.points, reason: 'Tới trắng' };
  }
  const chis = first.hands.map((hand, index) => {
    const opposing = second.hands[index];
    return hand.score === opposing.score ? 0 : hand.score > opposing.score ? chiPoints(index, hand) : -chiPoints(index, opposing);
  });
  const sweep = chis.every((value) => value > 0) || chis.every((value) => value < 0);
  return { chis, sweep, points: chis.reduce((total, value) => total + value, 0) * (sweep ? 2 : 1),
    reason: sweep ? 'Sập 3 chi' : 'So từng chi' };
}

export function createInitialState({ playerCount: count = 4, random = Math.random } = {}) {
  if (count !== playerCount) throw new RangeError('Mậu Binh cần đúng 4 người.');
  const deck = shuffleDeck(createDeck(), random);
  const players = Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: deck.filter((_, position) => position % count === index),
  }));
  return { players, currentPlayerIndex: 0, log: ['Mỗi người nhận 13 lá để xếp ba chi.'] };
}

export function getValidMoves(state, index = state.currentPlayerIndex) {
  return !state.result && index === state.currentPlayerIndex ? [{ id: 'arrange', label: 'Chốt bài' }] : [];
}

export function applyMove(state, move) {
  if (!getValidMoves(state).some(({ id }) => id === move?.id)) throw new RangeError('Nước đi không hợp lệ.');
  const index = state.currentPlayerIndex;
  const player = state.players[index];
  if (!Array.isArray(move.layout) || move.layout.length !== 3 ||
      !move.layout.every((chi, i) => Array.isArray(chi) && chi.length === chiSizes[i])) {
    throw new RangeError('Ba chi phải lần lượt có 3, 5 và 5 lá.');
  }
  const dealt = new Map(player.hand.map((card) => [card.id, card]));
  const layout = move.layout.map((chi) => chi.map((id) => dealt.get(id)));
  const evaluation = evaluateLayout(layout);
  const players = state.players.map((seat, i) => i === index ? { ...seat, layout, evaluation } : seat);
  const log = [...state.log, `${player.name} đã chốt bài.`];
  if (index < playerCount - 1) return { ...state, players, currentPlayerIndex: index + 1, log };

  const scores = Array(playerCount).fill(0);
  const comparisons = [];
  for (let first = 0; first < playerCount; first += 1) {
    for (let second = first + 1; second < playerCount; second += 1) {
      const comparison = compareLayouts(players[first].evaluation, players[second].evaluation);
      scores[first] += comparison.points;
      scores[second] -= comparison.points;
      comparisons.push({ first, second, ...comparison });
    }
  }
  const verdict = scores[0] > 0 ? 'thắng' : scores[0] < 0 ? 'thua' : 'hòa';
  const message = `Bạn ${verdict}${scores[0] === 0 ? '' : ` ${Math.abs(scores[0])} chi`}.`;
  return {
    ...state, players, currentPlayerIndex: null, log: [...log, message],
    result: { scores, comparisons, message, outcome: scores[0] > 0 ? 'win' : scores[0] < 0 ? 'loss' : 'draw' },
  };
}
