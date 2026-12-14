export function createBettingPlayers(stacks) {
  if (stacks.length < 2 || stacks.some((stack) => !Number.isSafeInteger(stack) || stack < 0)) {
    throw new RangeError('Số Xu tại bàn không hợp lệ.');
  }
  return stacks.map((stack) => ({ stack, committed: 0, streetBet: 0, folded: false, actedAt: null }));
}

export function commitChips(player, amount, street = false) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Mức cược không hợp lệ.');
  const paid = Math.min(amount, player.stack);
  return { ...player, stack: player.stack - paid, committed: player.committed + paid,
    streetBet: player.streetBet + (street ? paid : 0) };
}

function nextActor(state, start) {
  const live = state.players.filter(({ folded }) => !folded);
  if (live.length < 2) return null;
  const funded = live.filter(({ stack }) => stack > 0).length;
  for (let offset = 0; offset < state.players.length; offset += 1) {
    const index = (start + offset) % state.players.length;
    const player = state.players[index];
    if (!player.folded && player.stack > 0 && (player.streetBet < state.currentBet || (funded > 1 && player.actedAt === null))) return index;
  }
  return null;
}

export function startBettingRound(players, { first = 0, minimum = 10, blinds = [] } = {}) {
  if (!Number.isInteger(first) || first < 0 || first >= players.length || !Number.isSafeInteger(minimum) || minimum <= 0) {
    throw new RangeError('Thiết lập vòng cược không hợp lệ.');
  }
  const seats = players.map((player, index) => commitChips({ ...player, streetBet: 0, actedAt: null }, blinds[index] ?? 0, true));
  const state = { players: seats, currentBet: Math.max(...seats.map(({ streetBet }) => streetBet)), minimum, lastRaise: minimum };
  return { ...state, currentPlayerIndex: nextActor(state, first) };
}

function limits(state, index) {
  const player = state.players[index];
  const call = state.currentBet - player.streetBet;
  const maximum = player.streetBet + player.stack;
  const mayRaise = state.players.some(({ folded, stack }, seat) => seat !== index && !folded && stack > 0) &&
    (player.actedAt === null || state.currentBet - player.actedAt >= state.lastRaise);
  return { player, call, maximum, mayRaise, minimum: state.currentBet + state.lastRaise };
}

export function getBettingMoves(state, index = state.currentPlayerIndex) {
  if (index === null || index !== state.currentPlayerIndex) return [];
  const { player, call, maximum, mayRaise, minimum } = limits(state, index);
  const actions = call === 0 ? [{ id: 'check', label: 'Xem bài' }] :
    [{ id: 'call', label: `Theo ${Math.min(call, player.stack)} Xu`, amount: Math.min(call, player.stack) }];
  actions.push({ id: 'fold', label: 'Úp bỏ' });
  if (mayRaise && maximum >= minimum) {
    const kind = state.currentBet === 0 ? 'bet' : 'raise';
    const label = kind === 'bet' ? 'Cược' : 'Tố lên';
    for (const to of [minimum, minimum + state.lastRaise].filter((to) => to <= maximum)) {
      actions.push({ id: `${kind}:${to}`, kind, to, label: `${label} ${to} Xu` });
    }
  }
  if (maximum <= state.currentBet || mayRaise) actions.push({ id: 'all-in', label: `Tất tay ${player.stack} Xu`, to: maximum });
  return actions;
}

export function applyBettingMove(state, move) {
  const index = state.currentPlayerIndex;
  const offered = getBettingMoves(state).find(({ id }) => id === move?.id);
  let legal = offered;
  if (!legal && index !== null && (move?.kind === 'bet' || move?.kind === 'raise')) {
    const { mayRaise, minimum, maximum } = limits(state, index);
    if (mayRaise && move.kind === (state.currentBet === 0 ? 'bet' : 'raise') &&
      Number.isSafeInteger(move.to) && move.to >= minimum && move.to <= maximum) legal = move;
  }
  if (!legal) throw new RangeError('Hành động cược không hợp lệ.');
  const player = state.players[index];
  const updated = legal.id === 'fold' ? { ...player, folded: true } :
    commitChips(player, legal.to === undefined ? legal.amount ?? 0 : legal.to - player.streetBet, true);
  const increase = updated.streetBet - state.currentBet;
  const currentBet = Math.max(state.currentBet, updated.streetBet);
  const players = state.players.map((seat, i) => i === index ? { ...updated, actedAt: currentBet } : seat);
  const next = { ...state, players, currentBet, lastRaise: increase >= state.lastRaise ? increase : state.lastRaise };
  return { ...next, currentPlayerIndex: nextActor(next, index + 1) };
}

export function settlePots(players, scores, { first = 0 } = {}) {
  const payouts = Array(players.length).fill(0);
  const refunds = Array(players.length).fill(0);
  const pots = [];
  const seats = Array.from({ length: players.length }, (_, index) => (first + index) % players.length);
  const levels = [...new Set(players.map(({ committed }) => committed))].sort((a, b) => a - b);
  let previous = 0;
  for (const level of levels) {
    if (level === 0) continue;
    const contributors = seats.filter((index) => players[index].committed >= level);
    const amount = (level - previous) * contributors.length;
    previous = level;
    if (contributors.length === 1) {
      refunds[contributors[0]] += amount;
      continue;
    }
    const eligible = contributors.filter((index) => !players[index].folded);
    if (eligible.length === 0) throw new RangeError('Không có người đủ điều kiện nhận hũ cược.');
    const best = Math.max(...eligible.map((index) => scores[index]));
    const winners = eligible.filter((index) => scores[index] === best);
    winners.forEach((index, place) => { payouts[index] += Math.floor(amount / winners.length) + Number(place < amount % winners.length); });
    pots.push({ amount, eligible, winners });
  }
  return { pots, payouts, refunds };
}
