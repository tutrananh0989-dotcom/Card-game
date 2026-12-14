import { createDeck, getCardLabel, getRankValue, shuffleDeck } from '../../core/deck.js';

export const id = 'phom';
export const name = 'Phỏm (Tá Lả)';
export const category = 'Ăn bài & Xếp bộ';
export const playerCount = 4;

export function phomPoints(card) {
  return card.rank === 'A' ? 1 : getRankValue(card.rank);
}

const rankOrder = phomPoints;
const nextSeat = (index) => (index + 1) % playerCount;

export function getPhomKind(cards) {
  if (cards.length < 3 || new Set(cards.map(({ id }) => id)).size !== cards.length) return null;
  if (cards.length <= 4 && cards.every(({ rank }) => rank === cards[0].rank)) return 'horizontal';
  if (!cards.every(({ suit }) => suit === cards[0].suit)) return null;
  const ranks = cards.map(rankOrder).sort((a, b) => a - b);
  return ranks.every((rank, index) => rank === ranks[0] + index) ? 'vertical' : null;
}

export function findOptimalPhoms(cards, lockedEatenCards = []) {
  const indices = new Map(cards.map(({ id }, index) => [id, index]));
  if (indices.size !== cards.length || cards.length > 30) return null;
  let locked = 0;
  for (const card of lockedEatenCards) {
    const index = indices.get(typeof card === 'string' ? card : card.id);
    if (index === undefined) return null;
    locked |= 1 << index;
  }

  const byCard = cards.map(() => []);
  function add(meld) {
    const mask = meld.reduce((bits, index) => bits | (1 << index), 0);
    for (const index of meld) byCard[index].push(mask);
  }
  const byRank = new Map();
  const bySuit = new Map();
  cards.forEach((card, index) => {
    if (!byRank.has(card.rank)) byRank.set(card.rank, []);
    if (!bySuit.has(card.suit)) bySuit.set(card.suit, []);
    byRank.get(card.rank).push(index);
    bySuit.get(card.suit).push(index);
  });
  for (const group of byRank.values()) {
    if (group.length === 3) add(group);
    if (group.length === 4) {
      add(group);
      for (const excluded of group) add(group.filter((index) => index !== excluded));
    }
  }
  for (const group of bySuit.values()) {
    group.sort((first, second) => rankOrder(cards[first]) - rankOrder(cards[second]));
    for (let start = 0; start < group.length - 2; start += 1) {
      for (let end = start + 1; end < group.length; end += 1) {
        if (rankOrder(cards[group[end]]) !== rankOrder(cards[group[start]]) + end - start) break;
        if (end - start >= 2) add(group.slice(start, end + 1));
      }
    }
  }

  const memo = new Map([[0, { points: 0, count: 0, chosen: 0 }]]);
  const values = cards.map(rankOrder);
  function solve(mask) {
    if (memo.has(mask)) return memo.get(mask);
    const bit = mask & -mask;
    const index = 31 - Math.clz32(bit);
    let best = null;
    if (!(locked & bit)) {
      const remaining = solve(mask ^ bit);
      if (remaining) best = { points: remaining.points + values[index], count: remaining.count, chosen: 0 };
    }
    for (const meld of byCard[index]) {
      if ((meld & mask) !== meld) continue;
      const remaining = solve(mask ^ meld);
      if (!remaining) continue;
      if (!best || remaining.points < best.points || (remaining.points === best.points && remaining.count + 1 > best.count)) {
        best = { points: remaining.points, count: remaining.count + 1, chosen: meld };
      }
    }
    memo.set(mask, best);
    return best;
  }

  let mask = (1 << cards.length) - 1;
  const best = solve(mask);
  if (!best) return null;
  const phoms = [];
  const deadwood = [];
  while (mask) {
    const { chosen } = memo.get(mask);
    if (chosen) phoms.push(cards.filter((_, index) => chosen & (1 << index)).sort((a, b) => rankOrder(a) - rankOrder(b)));
    else deadwood.push(cards[31 - Math.clz32(mask & -mask)]);
    mask ^= chosen || (mask & -mask);
  }
  return { phoms, deadwood, points: best.points };
}

function currentDiscard(state) {
  const last = state.discards.at(-1);
  return last && nextSeat(last.from) === state.currentPlayerIndex ? last : null;
}

function lockedCards(player) {
  return player.eaten.map(({ card }) => card.id);
}

function buildState(state) {
  return {
    ...state,
    players: state.players.map((player) => ({
      ...player,
      lockedCardIds: lockedCards(player),
      roleLabel: player.laid ? (player.phoms.length > 0 ? 'Đã hạ' : 'Móm') : `Lượt ${Math.min(4, player.turns + 1)}/4`,
    })),
  };
}

function finish(state, winnerIndex, reason, payerIndex = null) {
  const points = state.players.map((player) => ({
    deadwood: player.hand.reduce((total, card) => total + rankOrder(card), 0),
    mom: player.laid && player.phoms.length === 0,
  }));
  const order = reason === 'points' ? Array.from({ length: playerCount }, (_, i) => (state.dealer + i) % playerCount)
    .sort((a, b) => Number(points[a].mom) - Number(points[b].mom) || points[a].deadwood - points[b].deadwood) : [];
  if (reason === 'points') winnerIndex = points.every(({ mom }) => mom) ? null : order[0];
  const transfers = [...state.transfers];
  if (reason === 'den') transfers.push({ from: payerIndex, to: winnerIndex, points: 15, reason: 'Ù đền' });
  else if (reason === 'u') {
    state.players.forEach((_, index) => {
      if (index !== winnerIndex) transfers.push({ from: index, to: winnerIndex, points: 5, reason: 'Ù' });
    });
  } else if (winnerIndex !== null) {
    order.slice(1).forEach((index, place) => transfers.push({
      from: index, to: winnerIndex, points: points[index].mom ? 4 : place + 1, reason: points[index].mom ? 'Móm' : 'Thứ hạng',
    }));
  }
  const scores = Array(playerCount).fill(0);
  for (const transfer of transfers) {
    scores[transfer.from] -= transfer.points;
    scores[transfer.to] += transfer.points;
  }
  const winner = state.players[winnerIndex]?.name;
  const places = order.map((index) => `${state.players[index].name} ${points[index].mom ? 'móm' : `${points[index].deadwood} điểm`}`).join(' · ');
  const message = reason === 'den' ? `${winner} ù đền. ${state.players[payerIndex].name} đền 15 điểm.` :
    reason === 'u' ? `${winner} ù.` : winnerIndex === null ? 'Ván hòa vì cả bàn đều móm.' : `${winner} về nhất. ${places}.`;
  return buildState({
    ...state, phase: 'finished', currentPlayerIndex: null, transfers,
    players: state.players.map((player, index) => ({
      ...player, revealed: reason === 'points' || index === winnerIndex,
      scoreLabel: reason === 'points' ? (points[index].mom ? `Móm · ${scores[index]} điểm` : `${points[index].deadwood} điểm rác · ${scores[index]} điểm ván`) :
        index === winnerIndex ? (reason === 'den' ? 'Ù đền' : 'Ù') : undefined,
    })),
    result: { outcome: winnerIndex === null ? 'draw' : winnerIndex === 0 ? 'win' : 'loss', winnerIndex, payerIndex, reason, order,
      points: reason === 'points' ? points : [], transfers, scores, message },
    log: [...state.log, message],
  });
}

export function createInitialState({ playerCount: count = 4, previousWinnerIndex, random = Math.random } = {}) {
  if (count !== playerCount) throw new RangeError('Phỏm cần đúng 4 người.');
  const dealer = Number.isInteger(previousWinnerIndex) && previousWinnerIndex >= 0 && previousWinnerIndex < count ? previousWinnerIndex : 0;
  const deck = shuffleDeck(createDeck(), random);
  const dealt = deck.slice(0, 36);
  const players = Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: [...dealt.filter((_, position) => position % count === index), ...(index === dealer ? [deck[36]] : [])],
    turns: 0, eaten: [], phoms: [], sentCount: 0, laid: false,
  }));
  const state = {
    players, dealer, currentPlayerIndex: dealer, phase: 'discard', stock: deck.slice(37), discards: [], transfers: [],
    log: [`${players[dealer].name} nhận 10 lá và đánh rác trước.`],
  };
  for (let offset = 0; offset < count; offset += 1) {
    const index = (dealer + offset) % count;
    if (findOptimalPhoms(players[index].hand)?.points === 0) return finish(state, index, 'u');
  }
  return buildState(state);
}

export function getValidMoves(state, index = state.currentPlayerIndex) {
  if (state.result || index !== state.currentPlayerIndex) return [];
  const player = state.players[index];
  if (state.phase === 'acquire') {
    const moves = state.stock.length > 0 ? [{ id: 'draw', label: 'Bốc nọc' }] : [];
    const discard = currentDiscard(state);
    if (discard && findOptimalPhoms([...player.hand, discard.card], [...lockedCards(player), discard.card.id])) {
      moves.push({ id: 'eat', label: 'Ăn bài' });
    }
    return moves;
  }
  if (state.phase === 'lay') return [{ id: 'lay', label: 'Hạ phỏm' }];

  const locked = lockedCards(player);
  const moves = player.hand.filter(({ id }) => state.phase === 'send' || (!locked.includes(id) &&
    findOptimalPhoms(player.hand.filter((card) => card.id !== id), locked)))
    .map(({ id }) => ({ id: `discard:${id}`, label: 'Đánh rác', cardIds: [id] }));
  if (state.phase !== 'send' || player.hand.length <= 1) return moves;

  state.players.forEach((seat, recipient) => {
    if (recipient === index || !seat.laid) return;
    seat.phoms.forEach((phom, slot) => {
      const kind = getPhomKind(phom);
      for (const card of player.hand) {
        if (getPhomKind([...phom, card]) === kind) moves.push({
          id: `send:${recipient}:${slot}:${card.id}`, label: `Gửi ${seat.name} · Phỏm ${slot + 1}`,
          cardIds: [card.id], recipient, slot,
        });
      }
    });
  });
  return moves;
}

export function applyMove(state, move) {
  const legal = getValidMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  const index = state.currentPlayerIndex;
  const player = state.players[index];
  const players = [...state.players];
  if (legal.id === 'eat' || legal.id === 'draw') {
    const ate = legal.id === 'eat';
    const discard = ate ? currentDiscard(state) : null;
    const card = ate ? discard.card : state.stock[0];
    const chot = ate && player.turns === 3;
    const eaten = ate ? [...player.eaten, { card, from: discard.from, chot }] : player.eaten;
    const transfers = ate ? [...state.transfers, { from: discard.from, to: index, points: chot ? 4 : 1,
      reason: chot ? 'Ăn chốt' : 'Ăn bài' }] : state.transfers;
    players[index] = { ...player, hand: [...player.hand, card], eaten };
    const next = {
      ...state, players, transfers, phase: player.turns === 3 ? 'lay' : 'discard',
      stock: ate ? state.stock : state.stock.slice(1), discards: ate ? state.discards.slice(0, -1) : state.discards,
      log: [...state.log, ate ? `${player.name} ${chot ? 'ăn chốt' : 'ăn'} ${getCardLabel(card)} từ ${state.players[discard.from].name}.` :
        `${player.name} bốc một lá từ nọc.`],
    };
    if (ate && eaten.filter(({ from }) => from === discard.from).length >= 3) return finish(next, index, 'den', discard.from);
    if (findOptimalPhoms(players[index].hand, lockedCards(players[index]))?.points === 0) return finish(next, index, 'u');
    return buildState(next);
  }

  if (legal.id === 'lay') {
    const best = findOptimalPhoms(player.hand, lockedCards(player));
    players[index] = { ...player, hand: best.deadwood, phoms: best.phoms, laid: true };
    return buildState({ ...state, players, phase: 'send', log: [...state.log, best.phoms.length > 0 ?
      `${player.name} hạ ${best.phoms.length} phỏm.` : `${player.name} móm.`] });
  }

  const card = player.hand.find(({ id }) => id === legal.cardIds[0]);
  const hand = player.hand.filter(({ id }) => id !== card.id);
  if (legal.recipient !== undefined) {
    const recipient = state.players[legal.recipient];
    const phoms = recipient.phoms.map((phom, slot) => slot === legal.slot ? [...phom, card].sort((a, b) => rankOrder(a) - rankOrder(b)) : phom);
    players[legal.recipient] = { ...recipient, phoms };
    players[index] = { ...player, hand, sentCount: player.sentCount + 1 };
    return buildState({ ...state, players, log: [...state.log, `${player.name} gửi ${getCardLabel(card)} vào phỏm ${legal.slot + 1} của ${recipient.name}.`] });
  }

  const turns = player.turns + 1;
  players[index] = { ...player, hand, turns };
  const next = {
    ...state, players, discards: [...state.discards, { card, from: index, turn: turns }],
    log: [...state.log, `${player.name} đánh ${turns === 4 ? 'chốt ' : ''}${getCardLabel(card)}.`],
  };
  const natural = player.laid ? player.phoms.length > 0 && player.sentCount === 0 && hand.length === 0 :
    findOptimalPhoms(hand, lockedCards(player))?.points === 0;
  if (natural) return finish(next, index, 'u');
  if (players.every(({ turns }) => turns === 4)) return finish(next, null, 'points');
  return buildState({ ...next, phase: 'acquire', currentPlayerIndex: nextSeat(index) });
}
