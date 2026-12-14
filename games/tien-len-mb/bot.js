import { climbingRanks, compareCards, describeCombo } from '../../core/climbing-helpers.js';
import { getValidMoves } from './engine.js';

export function getBotMove(state, playerIndex = state.currentPlayerIndex) {
  const moves = getValidMoves(state, playerIndex);
  if (moves.length <= 1) return moves[0] ?? null;
  const hand = state.players[playerIndex].hand;
  function cost(move) {
    const left = hand.filter(({ id }) => !move.cardIds.includes(id));
    if (left.length === 0) return -100;
    const strandsHeo = left.every(({ rank }) => rank === '2');
    const spendsHeo = move.combo.top.rank === '2';
    return climbingRanks.indexOf(move.combo.top.rank) - 3 * move.cardIds.length + Number(strandsHeo) * 30 + Number(spendsHeo) * 3;
  }
  return moves.filter(({ combo }) => combo).sort((a, b) => cost(a) - cost(b) || compareCards(a.combo.top, b.combo.top))[0];
}

export function getHint(state, playerIndex = state.currentPlayerIndex) {
  const move = getBotMove(state, playerIndex);
  if (!move) return null;
  let explanation;
  if (move.id === 'pass') explanation = 'Bỏ lượt vì bạn không có bộ lớn hơn đúng chất hoặc đúng màu để chặn.';
  else if (move.id === 'thoi') explanation = 'Nhận thối 2 vì tay bài chỉ còn Heo và không thể về hợp lệ.';
  else if (move.isChop) explanation = `Dùng ${describeCombo(move.combo)} để chặt một Heo và giành lượt mở bài.`;
  else if (state.trick) explanation = `Đánh ${describeCombo(move.combo)} vì bộ này lớn hơn và khớp chất hoặc màu theo luật.`;
  else explanation = `Đánh ${describeCombo(move.combo)} để xả bài và tránh giữ lại toàn Heo ở cuối ván.`;
  return { move, explanation };
}
