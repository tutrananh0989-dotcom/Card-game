import {
  advanceClimbingTurn, areDistinctCards, canFinishWithoutHeo, colorCount, compareCards, compareRanks,
  consecutiveCombos, dealClimbing, detectMatching, detectStraight, forfeitHeo, isHeoChop,
  matchingCombos, ordinaryStraightRanks, passClimbingTurn, playClimbingCards, playMove, rankGroups, suitOrder,
} from '../../core/climbing-helpers.js';

export const id = 'tien-len-mb';
export const name = 'Tiến Lên Miền Bắc';
export const category = 'Đánh chặn & Xả bài';
export const playerCount = 4;

function validPair(play) {
  return play.kind !== 'pair' || colorCount(play.cards) % 2 === 0;
}

export function detectCombo(cards) {
  if (!areDistinctCards(cards)) return null;
  const matching = detectMatching(cards);
  if (matching) return validPair(matching) ? matching : null;
  return cards.every(({ suit }) => suit === cards[0].suit) ? detectStraight(cards) : null;
}

export function listCombos(hand) {
  const sorted = [...hand].sort(compareCards);
  const matching = matchingCombos(rankGroups(sorted)).filter(validPair);
  const straights = Object.keys(suitOrder).flatMap((suit) => consecutiveCombos(
    rankGroups(sorted.filter((card) => card.suit === suit), ordinaryStraightRanks), 1, 'straight',
  ));
  return [...matching, ...straights];
}

export function canBeat(play, target) {
  if (!play || !target) return false;
  if (isHeoChop(play, target)) return true;
  if (play.kind !== target.kind || play.cards.length !== target.cards.length || compareRanks(play.top, target.top) <= 0) return false;
  if (play.kind === 'single' || play.kind === 'straight') return play.top.suit === target.top.suit;
  if (play.kind === 'pair' || play.kind === 'triple') return colorCount(play.cards) === colorCount(target.cards);
  return true;
}

export function createInitialState({ playerCount: count = 4, previousWinnerIndex, random = Math.random } = {}) {
  if (count !== playerCount) throw new RangeError('Tiến Lên Miền Bắc cần đúng 4 người.');
  const state = dealClimbing(count, 13, random);
  const first = !Number.isInteger(previousWinnerIndex) || !state.players[previousWinnerIndex];
  const opener = first ? state.players.findIndex(({ hand }) => hand.some(({ id }) => id === '3-spades')) : previousWinnerIndex;
  const name = state.players[opener].name;
  return {
    ...state, currentPlayerIndex: opener, requiresThreeOfSpades: first,
    log: [first ? `${name} mở ván đầu bằng bộ có 3 Bích.` : `${name} thắng ván trước và mở ván này.`],
  };
}

export function getValidMoves(state, playerIndex = state.currentPlayerIndex) {
  if (state.result || playerIndex !== state.currentPlayerIndex) return [];
  const { hand } = state.players[playerIndex];
  const target = state.trick?.combo;
  if (!target && hand.every(({ rank }) => rank === '2')) return [{ id: 'thoi', label: 'Nhận thối 2' }];
  const moves = listCombos(hand).filter((play) => canFinishWithoutHeo(play, hand.length) &&
    (target ? canBeat(play, target) : !state.requiresThreeOfSpades || play.cards.some(({ id }) => id === '3-spades')))
    .map((play) => playMove(play, isHeoChop(play, target)));
  if (target) moves.push({ id: 'pass', label: 'Bỏ lượt' });
  return moves;
}

function finish(state, winnerIndex) {
  const penalties = state.forfeited.map((index) => {
    const hand = state.players[index].hand;
    return { playerIndex: index, points: hand.length + colorCount(hand) };
  });
  const verdict = winnerIndex === null ? 'Ván hòa vì không còn người có thể về bài hợp lệ.' : `${state.players[winnerIndex].name} thắng ván.`;
  const details = penalties.map(({ playerIndex, points }) => ` ${state.players[playerIndex].name} thối 2, chịu ${points} điểm phạt.`).join('');
  const message = verdict + details;
  return {
    ...state, currentPlayerIndex: null,
    result: { outcome: winnerIndex === null ? 'draw' : winnerIndex === 0 ? 'win' : 'loss', winnerIndex, penalties, message },
    log: [...state.log, message],
  };
}

export function applyMove(state, move) {
  const legal = getValidMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  if (legal.id === 'pass') return passClimbingTurn(state);
  if (legal.id === 'thoi') {
    const next = forfeitHeo(state);
    return next.currentPlayerIndex === null ? finish(next, null) : next;
  }
  const next = { ...playClimbingCards(state, legal), requiresThreeOfSpades: false };
  const current = state.currentPlayerIndex;
  return next.players[current].hand.length === 0 ? finish(next, current) : advanceClimbingTurn(next);
}
