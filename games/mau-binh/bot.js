import { evaluateVisibleHand } from '../../core/poker-eval.js';
import { chiPoints, frontTraits, getValidMoves, wholeHandSpecial } from './engine.js';

const fullMask = (1 << 13) - 1;
const counts = new Uint8Array(fullMask + 1);
const indexes = new Map();
const fronts = [];
const fives = [];
for (let mask = 1; mask <= fullMask; mask += 1) {
  counts[mask] = counts[mask >>> 1] + (mask & 1);
  if (counts[mask] !== 3 && counts[mask] !== 5) continue;
  indexes.set(mask, Array.from({ length: 13 }, (_, index) => index).filter((index) => mask & (1 << index)));
  (counts[mask] === 3 ? fronts : fives).push(mask);
}
const frontSplits = fronts.map((front) => {
  const remaining = fullMask ^ front;
  const splits = [];
  for (let five = remaining; five > 0; five = (five - 1) & remaining) {
    if (counts[five] === 5 && five < (remaining ^ five)) splits.push(five);
  }
  return splits;
});

export function arrangeHand(hand) {
  if (hand.length !== 13 || new Set(hand.map(({ id }) => id)).size !== 13) {
    throw new RangeError('Cần 13 lá khác nhau để xếp bài.');
  }
  const scores = new Uint32Array(fullMask + 1);
  const flags = new Uint8Array(fullMask + 1);
  const middleValue = new Float64Array(fullMask + 1);
  const backValue = new Float64Array(fullMask + 1);
  const strength = 15 ** 5;
  const wholeSpecial = wholeHandSpecial(hand);
  const take = (mask) => indexes.get(mask).map((index) => hand[index]);
  for (const mask of fives) {
    const result = evaluateVisibleHand(take(mask));
    scores[mask] = result.score;
    flags[mask] = result.category === 8 ? 3 : result.category === 5 ? 2 : result.category === 4 ? 1 : 0;
    middleValue[mask] = result.score / strength * 1.55 + (chiPoints(1, result) - 1) * 0.85;
    backValue[mask] = result.score / strength * 0.9 + (chiPoints(2, result) - 1) * 0.65;
  }
  let best = -Infinity;
  let arrangement;
  for (let i = 0; i < fronts.length; i += 1) {
    const front = fronts[i];
    const cards = take(front);
    const handScore = evaluateVisibleHand(cards);
    const traits = frontTraits(cards);
    const frontFlags = Number(traits.flush) * 2 + Number(traits.straight);
    const frontValue = handScore.score / strength * 1.45 + (chiPoints(0, handScore) - 1) * 0.85;
    const remaining = fullMask ^ front;
    for (const one of frontSplits[i]) {
      const other = remaining ^ one;
      const middle = scores[one] <= scores[other] ? one : other;
      const back = remaining ^ middle;
      if (scores[middle] < handScore.score) continue;
      const matches = frontFlags & flags[middle] & flags[back];
      const special = wholeSpecial ? 0 : matches & 2 ? 200 : matches & 1 ? 100 : 0;
      const value = frontValue + middleValue[middle] + backValue[back] + special;
      if (value > best) {
        best = value;
        arrangement = [front, middle, back];
      }
    }
  }
  if (!arrangement) throw new Error('Không tìm được cách xếp bài hợp lệ.');
  return arrangement.map(take);
}

export function getBotMove(state, index = state.currentPlayerIndex) {
  if (getValidMoves(state, index).length === 0) return null;
  return { id: 'arrange', layout: arrangeHand(state.players[index].hand).map((chi) => chi.map(({ id }) => id)) };
}

export function getHint(state, index = state.currentPlayerIndex) {
  const move = getBotMove(state, index);
  return move ? { move, explanation: 'Đã xếp ba chi theo đúng thứ tự, ưu tiên tới trắng và các chi mạnh có thưởng.' } : null;
}
