import { getCardLabel, getRankValue } from '../../core/deck.js';
import { compareStrength, getValidMoves } from './engine.js';

function defensePlan(state, moves, allowed) {
  const options = new Map(state.bout.pairs.filter(({ defense }) => !defense).map(({ attack }) => [attack.id, []]));
  for (const move of moves) {
    if (allowed(move.card)) options.get(move.targetId).push(move);
  }
  const ordered = [...options.keys()].sort((first, second) => options.get(first).length - options.get(second).length);
  const assigned = new Map();

  function assign(target, visited) {
    for (const move of options.get(target)) {
      const { id } = move.card;
      if (visited.has(id)) continue;
      visited.add(id);
      const previous = assigned.get(id);
      if (!previous || assign(previous.targetId, visited)) {
        assigned.set(id, move);
        return true;
      }
    }
    return false;
  }

  return ordered.every((target) => assign(target, new Set())) ? [...assigned.values()] : null;
}

function chooseMove(state, index) {
  const moves = getValidMoves(state, index);
  if (moves.length === 0) return null;
  const { trumpSuit } = state;
  const hand = state.players[index].hand;
  const lookup = new Map(hand.map((card) => [card.id, card]));
  const swap = moves.find(({ id }) => id === 'swap');
  if (swap) return { move: swap, explanation: 'Đổi 2 chủ để lấy lá chủ lớn hơn mà vẫn giữ nguyên lượt chơi.' };

  if (state.phase === 'defend') {
    const take = moves.find(({ id }) => id === 'take');
    const byCost = (first, second) => compareStrength(first.card, second.card, trumpSuit);
    const defenses = moves.filter(({ targetId }) => targetId).map((move) => ({ ...move, card: lookup.get(move.cardIds[0]) })).sort(byCost);
    const isHighTrump = (card) => card.suit === trumpSuit && getRankValue(card.rank) >= 12;
    const cheap = defensePlan(state, defenses, (card) => !isHighTrump(card));
    const plan = cheap ?? defensePlan(state, defenses, () => true);
    if (!plan) return { move: take, explanation: 'Ôm bài vì không thể dùng các lá đang cầm để đỡ hết những lá tấn còn lại.' };
    const smallAttack = state.bout.pairs.length <= 2 && state.bout.pairs.every(({ attack }) =>
      attack.suit !== trumpSuit && getRankValue(attack.rank) <= 10);
    if (!cheap && smallAttack && state.deck.length >= 6 && hand.length <= 8) {
      return { move: take, explanation: 'Ôm các lá tấn nhỏ để dành lá chủ lớn cho lúc gần hết nọc.' };
    }
    const { card, ...move } = plan.sort(byCost)[0];
    const { attack } = state.bout.pairs.find(({ attack }) => attack.id === move.targetId);
    return { move, explanation: `Dùng ${getCardLabel(card)} đỡ ${getCardLabel(attack)} mà vẫn giữ được cách đỡ các lá còn lại.` };
  }

  if (state.phase === 'attack') {
    function cost(move) {
      if (move.cardIds.length === hand.length && state.deck.length === 0) return -100;
      const cards = move.cardIds.map((id) => lookup.get(id));
      const trumpCost = cards.filter(({ suit }) => suit === trumpSuit).length * 18;
      return getRankValue(cards[0].rank) + trumpCost - 3 * (cards.length - 1);
    }
    const move = [...moves].sort((first, second) => cost(first) - cost(second))[0];
    const reason = move.cardIds.length === hand.length && state.deck.length === 0 ? 'để đánh hết bài khi nọc đã cạn' :
      move.cardIds.length > 1 ? 'để xả nhiều lá cùng hạng và giữ các lá mạnh hơn' : 'để xả lá nhỏ và dành các lá mạnh hơn cho lượt sau';
    return { move, explanation: `Tấn ${move.cardIds.map((id) => getCardLabel(lookup.get(id))).join(', ')} ${reason}.` };
  }

  const pass = moves.find(({ id }) => id === 'pass');
  const options = moves.filter(({ cardIds }) => cardIds).map((move) => ({ ...move, card: lookup.get(move.cardIds[0]) }))
    .sort((first, second) => compareStrength(first.card, second.card, trumpSuit));
  const best = options[0];
  if (!best || (state.deck.length > 0 && (best.card.suit === trumpSuit || getRankValue(best.card.rank) > 10))) {
    return { move: pass, explanation: best ? 'Thôi bồi để dành lá mạnh cho lượt sau.' : 'Thôi bồi vì không có lá hợp lệ để thêm vào bàn.' };
  }
  const { card, ...move } = best;
  return { move, explanation: `Tấn bồi ${getCardLabel(card)} vì lá này trùng hạng với bài trên bàn và vẫn nằm trong giới hạn lượt tấn.` };
}

export function getBotMove(state, playerIndex = state.currentPlayerIndex) {
  return chooseMove(state, playerIndex)?.move ?? null;
}

export function getHint(state, playerIndex = state.currentPlayerIndex) {
  return chooseMove(state, playerIndex);
}
