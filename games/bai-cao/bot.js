import { getValidMoves } from './engine.js';

export function getBotMove(state) {
  return getValidMoves(state)[0] ?? null;
}

export function getHint(state) {
  const move = getBotMove(state);
  if (!move) return null;
  const explanation = move.id === 'reveal' ? 'Mọi người đã sẵn sàng, nên bạn có thể lật bài để so nút.' :
    move.id === 'match' ? 'Theo mức đã chọn để cả bàn cùng so bài với một mức cược.' :
      move.stake === 0 ? 'Chơi thử để làm quen với cách tính nút khi số dư đã hết.' :
        'Mức cược thấp nhất giới hạn số Xu có thể mất khi bài còn úp.';
  return { move, explanation };
}
