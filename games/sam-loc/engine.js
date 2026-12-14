import {
  advanceClimbingTurn, areDistinctCards, canFinishWithoutHeo, compareCards, compareRanks, consecutiveCombos,
  dealClimbing, detectMatching, detectStraight, forfeitHeo, isHeoChop, matchingCombos, nextActiveSeat,
  ordinaryStraightRanks, passClimbingTurn, playClimbingCards, playMove, rankGroups,
} from '../../core/climbing-helpers.js';

export const id = 'sam-loc';
export const name = 'Sâm Lốc';
export const category = 'Đánh chặn & Xả bài';
export const playerCount = [2, 3, 4, 5];
export const defaultPlayerCount = 4;

export const handSize = 10;
export const straightRanks = Object.freeze(['A', '2', ...ordinaryStraightRanks]);
const samPoints = 10;

export function detectCombo(cards) {
  if (!areDistinctCards(cards) || cards.length > handSize) return null;
  return detectMatching(cards) ?? detectStraight(cards, straightRanks, handSize);
}

export function listCombos(hand) {
  const sorted = [...hand].sort(compareCards);
  return [...matchingCombos(rankGroups(sorted)),
    ...consecutiveCombos(rankGroups(sorted, straightRanks), 1, 'straight', 3, handSize)];
}

export function canBeat(play, target) {
  if (!play || !target) return false;
  return isHeoChop(play, target) || (play.kind === target.kind && play.cards.length === target.cards.length &&
    compareRanks(play.top, target.top) > 0);
}

export function createInitialState({ playerCount: count = defaultPlayerCount, previousWinnerIndex, random = Math.random } = {}) {
  if (!playerCount.includes(count)) throw new RangeError('Sâm Lốc cần từ 2 đến 5 người.');
  const state = dealClimbing(count, handSize, random);
  const lowest = state.players.reduce((best, player, index) =>
    compareRanks(player.hand[0], state.players[best].hand[0]) < 0 ? index : best, 0);
  const opener = Number.isInteger(previousWinnerIndex) && state.players[previousWinnerIndex] ? previousWinnerIndex : lowest;
  return {
    ...state, phase: 'declare', opener, currentPlayerIndex: opener, declarationsLeft: count, claimant: null,
    tableNote: 'Báo Sâm trước khi đánh lá đầu tiên.', log: ['Mỗi người nhận mười lá và lần lượt chọn có báo Sâm hay không.'],
  };
}

export function hasAlertNeighbor(state, playerIndex) {
  const neighbor = nextActiveSeat(state, playerIndex);
  return neighbor !== null && neighbor !== playerIndex && state.players[neighbor].hand.length === 1 && !state.passed.includes(neighbor);
}

export function getValidMoves(state, playerIndex = state.currentPlayerIndex) {
  if (state.result || playerIndex !== state.currentPlayerIndex) return [];
  if (state.phase === 'declare') return [{ id: 'declare', label: 'Báo Sâm' }, { id: 'decline', label: 'Không báo' }];

  const { hand } = state.players[playerIndex];
  const target = state.trick?.combo;
  if (!target && hand.every(({ rank }) => rank === '2')) return [{ id: 'thoi', label: 'Nhận thối 2' }];
  const plays = listCombos(hand).filter((play) => canFinishWithoutHeo(play, hand.length) && (!target || canBeat(play, target)));
  const singles = hasAlertNeighbor(state, playerIndex) ? plays.filter(({ kind }) => kind === 'single') : [];
  if (singles.length > 0) {
    const highest = singles.at(-1).top.rank;
    return singles.filter(({ top }) => top.rank === highest).map((play) => playMove(play));
  }
  const moves = plays.map((play) => playMove(play, isHeoChop(play, target)));
  if (target) moves.push({ id: 'pass', label: 'Bỏ lượt' });
  return moves;
}

function finish(state, winnerIndex, samStatus) {
  const { claimant, players } = state;
  const penalties = state.forfeited.map((index) => ({ from: index, to: winnerIndex, points: players[index].hand.length, reason: 'Thối 2' }));
  let message;
  if (samStatus === 'success') {
    message = `${players[claimant].name} báo Sâm thành công và nhận ${samPoints} điểm từ mỗi đối thủ.`;
    players.forEach((_, index) => {
      if (index !== claimant) penalties.push({ from: index, to: claimant, points: samPoints, reason: 'Sâm thành công' });
    });
  } else if (samStatus === 'blocked' || samStatus === 'thoi') {
    message = samStatus === 'blocked' ? `${players[winnerIndex].name} chặn Sâm và thắng ván. ${players[claimant].name} đền ${samPoints} điểm cho mỗi đối thủ.` :
      `${players[claimant].name} thối 2 khi báo Sâm và đền ${samPoints} điểm cho mỗi đối thủ.`;
    players.forEach((_, index) => {
      if (index !== claimant) penalties.push({ from: claimant, to: index, points: samPoints, reason: 'Báo Sâm thất bại' });
    });
  } else {
    message = winnerIndex === null ? 'Ván hòa vì không còn người có thể về bài hợp lệ.' : `${players[winnerIndex].name} thắng ván.`;
  }
  const thoi = penalties.filter(({ reason }) => reason === 'Thối 2');
  if (thoi.length > 0) message += ` ${thoi.map(({ from, points }) => `${players[from].name} thối 2 (${points} điểm phạt)`).join('; ')}.`;
  const outcome = winnerIndex === null ? (claimant === 0 ? 'loss' : 'draw') : winnerIndex === 0 ? 'win' : 'loss';
  const sam = samStatus ? { claimant, status: samStatus, blocker: samStatus === 'blocked' ? winnerIndex : null } : null;
  return {
    ...state, phase: 'finished', currentPlayerIndex: null,
    result: { outcome, winnerIndex, sam, penalties, message }, log: [...state.log, message],
  };
}

function resolveSam(state) {
  if (state.claimant !== null && state.currentPlayerIndex === state.claimant && state.players[state.claimant].hand.length === 0) {
    return finish(state, state.claimant, 'success');
  }
  return state;
}

export function applyMove(state, move) {
  const legal = getValidMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  const index = state.currentPlayerIndex;
  const { name } = state.players[index];
  if (legal.id === 'declare') {
    return { ...state, phase: 'play', claimant: index, tableNote: `${name} đang đánh Sâm.`, log: [...state.log, `${name} báo Sâm và đánh trước.`] };
  }
  if (legal.id === 'decline') {
    const declarationsLeft = state.declarationsLeft - 1;
    if (declarationsLeft > 0) {
      return { ...state, declarationsLeft, currentPlayerIndex: (index + 1) % state.players.length };
    }
    return {
      ...state, phase: 'play', declarationsLeft, currentPlayerIndex: state.opener, tableNote: undefined,
      log: [...state.log, `Không ai báo Sâm. ${state.players[state.opener].name} mở ván.`],
    };
  }
  if (legal.id === 'thoi') {
    const next = forfeitHeo(state);
    if (state.claimant === index) return finish(next, null, 'thoi');
    return next.currentPlayerIndex === null ? finish(next, null) : next;
  }
  if (legal.id === 'pass') return resolveSam(passClimbingTurn(state));

  let next = playClimbingCards(state, legal);
  const count = next.players[index].hand.length;
  if (count <= 1) next = {
    ...next,
    players: next.players.map((player, seat) => seat === index ? { ...player, roleLabel: count === 1 ? 'Báo 1' : undefined } : player),
    log: count === 1 ? [...next.log, `${name} báo 1.`] : next.log,
  };
  if (state.claimant !== null && state.claimant !== index) return finish(next, index, 'blocked');
  if (count === 0 && state.claimant === null) return finish(next, index);
  return resolveSam(advanceClimbingTurn(next));
}
