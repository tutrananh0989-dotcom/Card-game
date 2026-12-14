import { getCardLabel, getRankValue } from '../../core/deck.js';
import { getValidMoves } from './engine.js';

function decide(state, index) {
  const moves = getValidMoves(state, index);
  if (moves.length === 0) return null;
  const player = state.players[index];
  const lookup = new Map(player.hand.map((card) => [card.id, card]));
  const rank = (move) => getRankValue(lookup.get(move.cardIds[0]).rank);
  const ordered = [...moves].sort((a, b) => rank(a) - rank(b));
  if (state.round === 6) return { move: ordered[0], reason: 'lật lá cuối để so theo chất người mở vòng chọn' };

  if (state.round === 5) {
    const visible = ordered.filter(({ id }) => !id.startsWith('fold:'));
    if (visible.length === 0) return { move: ordered[0], reason: 'không có lá cao hơn đúng chất để đè bài Chưng' };
    return { move: visible[0], reason: 'giữ lá còn lại cao nhất có thể cho vòng so bài' };
  }

  const winning = ordered.filter(({ id }) => !id.startsWith('fold:'));
  const urgent = player.tung === 0;
  if (winning.length === 0 || (!urgent && state.round < 4 && ordered[0].id.startsWith('fold:') && rank(winning[0]) >= 12)) {
    const move = ordered.find(({ id }) => id.startsWith('fold:'));
    return { move, reason: winning.length > 0 ? 'đã có tùng nên có thể giữ lá lớn cho cuối ván' : 'không có lá cao hơn đúng chất để tranh tùng' };
  }
  const move = urgent ? winning.at(-1) : winning[0];
  return { move, reason: urgent ? 'cần giành một tùng để tránh bị loại sau vòng bốn' : 'đã có tùng nên dùng lá hợp lệ thấp nhất để giữ lại bài lớn' };
}

export function getBotMove(state, index = state.currentPlayerIndex) {
  return decide(state, index)?.move ?? null;
}

export function getHint(state, index = state.currentPlayerIndex) {
  const choice = decide(state, index);
  if (!choice) return null;
  const { move, reason } = choice;
  const card = state.players[index].hand.find(({ id }) => id === move.cardIds[0]);
  return { move, explanation: `${move.label} ${getCardLabel(card)} vì ${reason}.` };
}
