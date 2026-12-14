import { createDeck } from '../../core/deck.js';
import { compareCards, describeCombo, getValidMoves, listCombos } from './engine.js';

const twos = createDeck().filter(({ rank }) => rank === '2').sort(compareCards);
const orderedRanks = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];

export function getRemainingTwos(state, playerIndex = state.currentPlayerIndex) {
  const seen = new Set([...state.players[playerIndex].hand, ...state.playedCards].map(({ id }) => id));
  return twos.filter(({ id }) => !seen.has(id));
}

function reservedRanks(hand) {
  const ranks = new Set();
  for (const play of listCombos(hand)) {
    if (play.kind === 'quad' || (play.kind === 'pairRun' && play.cards.length <= 8)) {
      for (const card of play.cards) ranks.add(card.rank);
    }
  }
  return ranks;
}

function chooseMove(state, playerIndex) {
  const moves = getValidMoves(state, playerIndex);
  if (moves.length === 0) return null;
  const opening = !state.trick;
  const hand = state.players[playerIndex].hand;
  const pass = moves.find(({ id }) => id === 'pass');
  const outs = getRemainingTwos(state, playerIndex);
  const reserved = outs.length > 0 ? reservedRanks(hand) : new Set();
  const urgent = state.players.some(({ hand }, index) => index !== playerIndex && hand.length > 0 && hand.length <= 2);
  const finish = moves.find((move) => move.cardIds?.length === hand.length);
  if (finish) return { move: finish, reason: 'bộ này giúp bạn đánh hết bài trên tay' };

  function cost(move) {
    const rankCost = orderedRanks.indexOf(move.combo.top.rank);
    const heoCost = move.combo.cards.filter(({ rank }) => rank === '2').length * (urgent ? 2 : 10);
    const reserveCost = move.combo.cards.some(({ rank }) => reserved.has(rank)) ? (urgent ? 1 : 7) : 0;
    const shedding = move.cardIds.length * (opening || urgent ? 3 : 1);
    return rankCost + heoCost + reserveCost - shedding;
  }

  const best = moves.filter(({ combo }) => combo).sort((first, second) => cost(first) - cost(second) ||
    compareCards(first.combo.top, second.combo.top))[0];
  if (!best) return { move: pass, reason: 'bạn không có bộ hợp lệ để đè hoặc chặt bài trên bàn' };

  if (pass && !urgent && hand.length > 5) {
    const spendsHeo = best.combo.top.rank === '2';
    const spendsHang = best.combo.cards.some(({ rank }) => reserved.has(rank));
    const target = state.trick.combo;
    const cutsRedHeo = best.isChop && target.top.rank === '2' && ['hearts', 'diamonds'].includes(target.top.suit);
    if (spendsHeo || (spendsHang && !cutsRedHeo)) {
      const reason = spendsHeo ? 'giữ Heo để giành lại lượt khi còn ít bài hơn' :
        `giữ hàng vì còn ${outs.length} Heo có thể nằm trên tay đối thủ`;
      return { move: pass, reason };
    }
  }

  if (best.isChop) return { move: best, reason: urgent ? 'chặn đối thủ đang còn ít bài' : 'giành lại lượt bằng bộ chặt hợp lệ' };
  const heldTwo = [...hand].reverse().find(({ id, rank }) => rank === '2' && !best.cardIds.includes(id));
  const reason = heldTwo ? `xả bài nhỏ và giữ lại ${describeCombo({ kind: 'single', top: heldTwo })}` :
    opening ? 'xả bài thấp để giảm số lá còn trên tay' : 'đè bài bằng bộ thấp nhất phù hợp với thế bài hiện tại';
  return { move: best, reason };
}

export function getBotMove(state, playerIndex = state.currentPlayerIndex) {
  return chooseMove(state, playerIndex)?.move ?? null;
}

export function getHint(state, playerIndex = state.currentPlayerIndex) {
  const choice = chooseMove(state, playerIndex);
  if (!choice) return null;
  const { move, reason } = choice;
  const action = move.id === 'pass' ? 'Bỏ lượt' : `${move.isChop ? 'Chặt bằng' : 'Đánh'} ${describeCombo(move.combo)}`;
  return { move, explanation: `${action} vì ${reason}.` };
}
