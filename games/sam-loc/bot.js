import { createDeck } from '../../core/deck.js';
import { climbingRanks, compareRanks, describeCombo, straightWindows } from '../../core/climbing-helpers.js';
import { getValidMoves, hasAlertNeighbor, listCombos, straightRanks } from './engine.js';

const deck = createDeck();

function unblockedPlan(state, playerIndex) {
  const { hand } = state.players[playerIndex];
  const known = new Set([...hand, ...state.playedCards].map(({ id }) => id));
  // Including undealt cards in the unseen pool makes the claim conservative.
  const counts = new Map(climbingRanks.map((rank) => [rank, 0]));
  for (const card of deck) {
    if (!known.has(card.id)) counts.set(card.rank, counts.get(card.rank) + 1);
  }
  const rankIndex = (rank) => climbingRanks.indexOf(rank);
  function canBlock(play) {
    const high = rankIndex(play.top.rank);
    if (play.kind === 'straight') {
      return straightWindows(straightRanks, play.cards.length).some((sequence) =>
        rankIndex(sequence.at(-1)) > high && sequence.every((rank) => counts.get(rank) > 0));
    }
    return climbingRanks.slice(high + 1).some((rank) => counts.get(rank) >= play.cards.length) ||
      (play.kind === 'single' && play.top.rank === '2' && [...counts.values()].includes(4));
  }

  const bits = new Map(hand.map(({ id }, index) => [id, 1 << index]));
  const safe = listCombos(hand).filter((play) => !canBlock(play)).map((play) => ({
    play, mask: play.cards.reduce((mask, { id }) => mask | bits.get(id), 0),
  }));
  const failed = new Set();
  function cover(remaining) {
    if (failed.has(remaining)) return null;
    for (const { play, mask } of safe) {
      if ((mask & remaining) !== mask) continue;
      if (mask === remaining) {
        if (play.cards.every(({ rank }) => rank !== '2')) return play;
      } else if (cover(remaining ^ mask)) {
        return play;
      }
    }
    failed.add(remaining);
    return null;
  }
  return cover((1 << hand.length) - 1);
}

export function getBotMove(state, playerIndex = state.currentPlayerIndex) {
  const moves = getValidMoves(state, playerIndex);
  if (moves.length <= 1) return moves[0] ?? null;
  if (state.phase === 'declare') {
    return moves.find(({ id }) => id === (unblockedPlan(state, playerIndex) ? 'declare' : 'decline'));
  }
  if (state.claimant === playerIndex) {
    const planned = unblockedPlan(state, playerIndex);
    const move = planned && moves.find(({ cardIds }) => cardIds?.length === planned.cards.length &&
      planned.cards.every(({ id }) => cardIds.includes(id)));
    if (move) return move;
  }

  const { hand } = state.players[playerIndex];
  function cost(move) {
    const left = hand.filter(({ id }) => !move.cardIds.includes(id));
    if (left.length === 0) return -100;
    const strandsHeo = left.every(({ rank }) => rank === '2');
    const spendsHeo = move.combo.cards.some(({ rank }) => rank === '2');
    return climbingRanks.indexOf(move.combo.top.rank) - 3 * move.cardIds.length + Number(strandsHeo) * 30 + Number(spendsHeo) * 2;
  }
  return moves.filter(({ combo }) => combo).sort((a, b) => cost(a) - cost(b) || compareRanks(a.combo.top, b.combo.top))[0];
}

export function getHint(state, playerIndex = state.currentPlayerIndex) {
  const move = getBotMove(state, playerIndex);
  if (!move) return null;
  let explanation;
  if (move.id === 'declare') explanation = 'Báo Sâm vì có thể chia tay bài thành các bộ không thể bị chặn và kết thúc không cần Heo.';
  else if (move.id === 'decline') explanation = 'Không báo Sâm vì chưa chắc đánh hết tay bài mà không bị chặn.';
  else if (move.id === 'pass') explanation = 'Bỏ lượt vì không có bộ hợp lệ để chặn bài trên bàn.';
  else if (move.id === 'thoi') explanation = 'Nhận thối 2 vì tay bài chỉ còn Heo và không thể về hợp lệ.';
  else if (move.combo.kind === 'single' && hasAlertNeighbor(state, playerIndex)) {
    explanation = `Đánh ${describeCombo(move.combo)} vì người kế tiếp đã báo 1 và đây là lá lẻ lớn nhất có thể đánh.`;
  } else if (move.isChop) explanation = `Dùng ${describeCombo(move.combo)} để chặt Heo trên bàn.`;
  else explanation = `Đánh ${describeCombo(move.combo)} để xả bài mà tránh giữ lại toàn Heo ở cuối ván.`;
  return { move, explanation };
}
