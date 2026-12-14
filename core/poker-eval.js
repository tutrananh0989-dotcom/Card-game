import { createDeck, getRankValue, SUITS } from './deck.js';

export const handNames = Object.freeze([
  'Mậu thầu', 'Một đôi', 'Hai đôi', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh',
]);

export function createPokerDeck(deckSize = 52) {
  if (deckSize !== 52 && deckSize !== 32) throw new RangeError('Bộ bài phải có 52 hoặc 32 lá.');
  const deck = createDeck();
  return deckSize === 52 ? deck : deck.filter(({ rank }) => getRankValue(rank) >= 7);
}

function straightHigh(ranks) {
  const distinct = [...new Set(ranks)];
  if (distinct[0] === 14) distinct.push(1);
  for (let i = 0; i + 4 < distinct.length; i += 1) {
    if (distinct[i] - distinct[i + 4] === 4) return distinct[i];
  }
  return 0;
}

function result(category, tiebreak) {
  let score = category;
  for (let i = 0; i < 5; i += 1) score = score * 15 + (tiebreak[i] ?? 0);
  return { score, category, name: handNames[category], tiebreak };
}

// Fewer than five cards describe only already-made pairs, trips or quads.
export function evaluateVisibleHand(cards) {
  const rankCounts = new Map();
  const suits = new Map();
  const ranks = cards.map(({ rank }) => getRankValue(rank)).sort((a, b) => b - a);
  for (const rank of ranks) rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1);
  for (const { rank, suit } of cards) {
    if (!suits.has(suit)) suits.set(suit, []);
    suits.get(suit).push(getRankValue(rank));
  }
  const flush = [...suits.values()].find((values) => values.length >= 5)?.sort((a, b) => b - a);
  const flushStraight = flush ? straightHigh(flush) : 0;
  if (flushStraight) return result(8, [flushStraight]);
  const distinct = [...rankCounts.keys()];
  const quad = distinct.find((rank) => rankCounts.get(rank) === 4);
  const trips = distinct.find((rank) => rankCounts.get(rank) === 3);
  const pairs = distinct.filter((rank) => rankCounts.get(rank) >= 2 && rank !== trips);
  const rest = (...excluded) => distinct.filter((rank) => !excluded.includes(rank));
  if (quad) return result(7, [quad, ...rest(quad).slice(0, 1)]);
  if (trips && pairs.length > 0) return result(6, [trips, pairs[0]]);
  if (flush) return result(5, flush.slice(0, 5));
  const straight = straightHigh(ranks);
  if (straight) return result(4, [straight]);
  if (trips) return result(3, [trips, ...rest(trips).slice(0, 2)]);
  if (pairs.length >= 2) return result(2, [...pairs.slice(0, 2), ...rest(...pairs.slice(0, 2)).slice(0, 1)]);
  if (pairs.length === 1) return result(1, [pairs[0], ...rest(pairs[0]).slice(0, 3)]);
  return result(0, ranks.slice(0, 5));
}

export function evaluatePokerHand(cards, { deckSize = 52 } = {}) {
  if (![52, 32].includes(deckSize) || cards.length < 5 || cards.length > 7) throw new RangeError('Cần từ 5 đến 7 lá thuộc bộ bài đã chọn.');
  const seen = new Set();
  for (const { rank, suit } of cards) {
    const key = `${rank}-${suit}`;
    const value = getRankValue(rank);
    if (!Object.hasOwn(SUITS, suit) || value === undefined || (deckSize === 32 && value < 7) || seen.has(key)) {
      throw new RangeError('Bài có lá trùng hoặc lá không thuộc bộ bài đã chọn.');
    }
    seen.add(key);
  }
  return evaluateVisibleHand(cards);
}
