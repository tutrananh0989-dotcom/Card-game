import { getCardId, getCardLabel, SUITS } from '../../core/deck.js';
import { findOptimalPhoms, getValidMoves, phomPoints, playerCount } from './engine.js';

const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function completions(first, second) {
  if (first.rank === second.rank) {
    return Object.keys(SUITS).filter((suit) => suit !== first.suit && suit !== second.suit).map((suit) => getCardId(first.rank, suit));
  }
  if (first.suit !== second.suit) return [];
  const a = phomPoints(first);
  const b = phomPoints(second);
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  const values = high - low === 1 ? [low - 1, high + 1] : high - low === 2 ? [low + 1] : [];
  return values.filter((value) => value >= 1 && value <= 13).map((value) => getCardId(ranks[value - 1], first.suit));
}

function countMeldOuts(cards, unavailable) {
  const outs = new Set();
  for (let first = 0; first < cards.length; first += 1) {
    for (let second = first + 1; second < cards.length; second += 1) {
      for (const id of completions(cards[first], cards[second])) {
        if (!unavailable.has(id)) outs.add(id);
      }
    }
  }
  return outs.size;
}

function discardRisk(card, opponent) {
  return opponent.eaten.reduce((risk, { card: eaten }) => {
    if (eaten.rank === card.rank) return risk + 4;
    if (eaten.suit === card.suit) {
      const distance = Math.abs(phomPoints(eaten) - phomPoints(card));
      if (distance <= 2) return risk + 3 - distance;
    }
    return risk;
  }, 0);
}

function chooseMove(state, index) {
  const moves = getValidMoves(state, index);
  if (moves.length === 0) return null;
  const eat = moves.find(({ id }) => id === 'eat');
  if (eat) return { move: eat, explanation: 'Ăn lá vừa đánh vì nó ghép được phỏm mà vẫn giữ được các lá đã ăn trước đó.' };
  if (state.phase === 'acquire') return { move: moves[0], explanation: 'Bốc nọc vì lá vừa đánh chưa ghép được phỏm hợp lệ.' };
  if (state.phase === 'lay') return { move: moves[0], explanation: 'Hạ cách xếp hợp lệ để phần bài rác còn lại có tổng điểm thấp nhất.' };

  const player = state.players[index];
  const lookup = new Map(player.hand.map((card) => [card.id, card]));
  const sends = moves.filter(({ recipient }) => recipient !== undefined);
  if (sends.length > 0) {
    const move = sends.sort((a, b) => phomPoints(lookup.get(b.cardIds[0])) - phomPoints(lookup.get(a.cardIds[0])))[0];
    const card = lookup.get(move.cardIds[0]);
    return { move, explanation: `Gửi ${getCardLabel(card)} vào phỏm đã hạ để bỏ lá này khỏi phần bài rác.` };
  }

  const unavailable = new Set([
    ...player.hand, ...state.discards.map(({ card }) => card),
    ...state.players.flatMap((seat) => [...seat.eaten.map(({ card }) => card), ...seat.phoms.flat()]),
  ].map(({ id }) => id));
  const next = state.players[(index + 1) % playerCount];
  const chot = next.turns < 4 && (player.turns === 3 || next.turns === 3);
  const riskWeight = chot ? 5 : next.eaten.filter(({ from }) => from === index).length >= 2 ? 4 : 0;
  const locked = player.eaten.map(({ card }) => card.id);
  let best;
  for (const move of moves) {
    const card = lookup.get(move.cardIds[0]);
    const remainder = player.hand.filter(({ id }) => id !== card.id);
    const split = player.laid ? { deadwood: remainder, points: remainder.reduce((total, card) => total + phomPoints(card), 0) } :
      findOptimalPhoms(remainder, locked);
    const risk = discardRisk(card, next);
    const wins = split.points === 0 && (!player.laid || player.sentCount === 0);
    if (wins) return { move, explanation: `Đánh ${getCardLabel(card)} để ù vì tất cả lá còn lại đều thuộc phỏm.` };
    const value = split.points - (player.laid ? 0 : 2 * countMeldOuts(split.deadwood, unavailable)) + risk * riskWeight;
    if (!best || value < best.value || (value === best.value && phomPoints(card) > phomPoints(best.card))) {
      best = { move, card, value, risk };
    }
  }
  const reason = chot && best.risk === 0 && next.eaten.length ? 'vì lá này ít giống những lá người kế tiếp đã ăn' :
    player.laid ? 'để bớt điểm rác khi chốt ván' : 'để giảm điểm rác và giữ lại các cạ còn cơ hội ghép phỏm';
  return { move: best.move, explanation: `Đánh ${getCardLabel(best.card)} ${reason}.` };
}

export function getBotMove(state, index = state.currentPlayerIndex) {
  return chooseMove(state, index)?.move ?? null;
}

export function getHint(state, index = state.currentPlayerIndex) {
  return chooseMove(state, index);
}
