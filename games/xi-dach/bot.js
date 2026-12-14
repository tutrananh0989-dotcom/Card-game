import { createDeck } from '../../core/deck.js';
import { evaluateHand, getValidMoves } from './engine.js';

const fullDeck = createDeck();
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });

function chooseMove(state) {
  const moves = getValidMoves(state);
  if (moves.length === 0) return null;
  const draw = moves.find(({ id }) => id === 'draw');
  const stop = moves.find(({ id }) => id === 'stand' || id === 'inspect-all');
  const index = state.currentPlayerIndex;
  const { hand } = state.players[index];
  const score = evaluateHand(hand);
  const visible = new Set(state.players.flatMap((player, seat) =>
    seat === index || player.revealed ? player.hand.map(({ id }) => id) : []));
  const unseen = fullDeck.filter(({ id }) => !visible.has(id));
  const nextHands = unseen.map((card) => evaluateHand([...hand, card]));
  const bustOdds = nextHands.filter(({ kind }) => kind === 'bust').length / unseen.length;
  const gainOdds = nextHands.filter(({ kind, points }) => kind === 'five' || (kind === 'normal' && points > score.points)).length / unseen.length;
  const risk = percent.format(bustOdds);
  const improve = percent.format(gainOdds);

  if (!stop) {
    const age = index === state.dealerIndex ? '15' : '16';
    return { move: draw, explanation: `Rút thêm vì bạn chưa đủ ${age} điểm để dừng và xác suất Quắc ước tính là ${risk}.` };
  }

  // Only the current hand and face-up cards inform the estimate, never the order of the deck.
  const takeRisk = gainOdds > 0 && (bustOdds === 0 ||
    (score.points <= 17 && gainOdds >= bustOdds && bustOdds <= 0.42));
  if (draw && takeRisk) {
    const benefit = hand.length === 4 ? 'đạt Ngũ Linh' : 'tăng điểm';
    return { move: draw, explanation: `Rút thêm vì cơ hội ${benefit} khoảng ${improve}, còn nguy cơ Quắc khoảng ${risk}.` };
  }

  const action = stop.id === 'stand' ? 'Dằn' : 'Xét tất cả';
  return { move: stop, explanation: `${action} với ${score.points} điểm vì rút thêm chỉ có khoảng ${improve} cơ hội cải thiện và ${risk} nguy cơ Quắc.` };
}

export function getBotMove(state) {
  return chooseMove(state)?.move ?? null;
}

export function getHint(state) {
  return chooseMove(state);
}
