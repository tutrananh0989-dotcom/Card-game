import { matchingCombos, rankGroups } from '../../core/climbing-helpers.js';
import { createDeck, getCardLabel, getRankValue, RANKS, shuffleDeck, SUITS } from '../../core/deck.js';

export const id = 'tan';
export const name = 'Bài Tấn';
export const category = 'Đánh chặn & Xả bài';
export const playerCount = 4;
export const tableOptions = [
  { key: 'mode', label: 'Chế độ', initial: 'free', choices: [
    { value: 'free', label: 'Đánh tự do' }, { value: 'teams', label: '2v2 chéo cánh' },
  ] },
  { key: 'firstBoutLimit', label: 'Lượt tấn đầu', initial: '8', choices: [
    { value: '8', label: 'Tối đa 8 lá' }, { value: '5', label: 'Tối đa 5 lá' },
  ] },
];

const handSize = 8;
const suits = Object.keys(SUITS);

export function compareStrength(first, second, trumpSuit) {
  return Number(first.suit === trumpSuit) - Number(second.suit === trumpSuit) ||
    getRankValue(first.rank) - getRankValue(second.rank);
}

function sortHand(hand, trumpSuit) {
  return [...hand].sort((first, second) => compareStrength(first, second, trumpSuit) ||
    suits.indexOf(first.suit) - suits.indexOf(second.suit));
}

export function canDefend(defense, attack, trumpSuit) {
  if (defense.suit === attack.suit) return getRankValue(defense.rank) > getRankValue(attack.rank);
  return defense.suit === trumpSuit && attack.suit !== trumpSuit;
}

function following(from) {
  return Array.from({ length: playerCount - 1 }, (_, offset) => (from + offset + 1) % playerCount);
}

function opponents(state, first, second) {
  return first !== second && (state.mode === 'free' || first % 2 !== second % 2);
}

function tableCards(bout) {
  return bout.pairs.flatMap(({ attack, defense }) => defense ? [attack, defense] : [attack]);
}

function uncovered(bout) {
  return bout.pairs.filter(({ defense }) => !defense);
}

function additionalCapacity(state) {
  const { bout } = state;
  return Math.min(bout.limit - bout.pairs.length, state.players[bout.defender].hand.length - uncovered(bout).length);
}

function startBout(state, attacker, boutNumber) {
  const defender = following(attacker).find((index) => state.players[index].hand.length > 0 && opponents(state, attacker, index));
  const limit = Math.min(state.players[defender].hand.length, boutNumber === 1 ? state.firstBoutLimit : handSize);
  const players = state.players.map((player, index) => {
    const role = index === attacker ? 'Người tấn' : index === defender ? 'Người đỡ' : '';
    const team = state.mode === 'teams' ? `Cánh ${index % 2 + 1}` : '';
    const roleLabel = player.hand.length > 0 ? [team, role].filter(Boolean).join(' · ') : 'Đã hết bài';
    return { ...player, roleLabel };
  });
  return {
    ...state, players, phase: 'attack', currentPlayerIndex: attacker, boutNumber,
    bout: { attacker, defender, limit, pairs: [], reinforceQueue: [] },
    log: [...state.log, `${players[attacker].name} tấn ${players[defender].name}, tối đa ${limit} lá.`],
  };
}

export function createInitialState({ playerCount: count = 4, mode = 'free', firstBoutLimit = 8, random = Math.random } = {}) {
  if (count !== playerCount) throw new RangeError('Bài Tấn cần đúng 4 người.');
  if (!['free', 'teams'].includes(mode)) throw new RangeError('Chế độ không hợp lệ.');
  const limit = Number(firstBoutLimit);
  if (![5, 8].includes(limit)) throw new RangeError('Giới hạn lượt đầu không hợp lệ.');

  const shuffled = shuffleDeck(createDeck(), random);
  const deck = shuffled.slice(count * handSize);
  const trumpSuit = deck.at(-1).suit;
  const dealt = shuffled.slice(0, count * handSize);
  const players = Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: sortHand(dealt.filter((_, position) => position % count === index), trumpSuit),
  }));
  const state = { players, deck, trumpSuit, mode, firstBoutLimit: limit, discard: [],
    log: [`Lá ngửa là ${getCardLabel(deck.at(-1))}. ${SUITS[trumpSuit].label} là chất chủ.`] };
  return startBout(state, 0, 1);
}

export function getValidMoves(state, playerIndex = state.currentPlayerIndex) {
  if (state.result || playerIndex !== state.currentPlayerIndex) return [];
  const { hand } = state.players[playerIndex];
  const { bout, trumpSuit } = state;
  let moves;

  if (state.phase === 'attack') {
    moves = matchingCombos(rankGroups(hand, RANKS)).filter(({ cards }) => cards.length <= bout.limit).map(({ cards }) => {
      const cardIds = cards.map(({ id }) => id);
      return { id: `attack:${cardIds.join(',')}`, label: 'Tấn', cardIds };
    });
  } else if (state.phase === 'defend') {
    moves = uncovered(bout).flatMap(({ attack }) => hand.filter((card) => canDefend(card, attack, trumpSuit)).map((card) => ({
      id: `defend:${attack.id}:${card.id}`, label: 'Đỡ', cardIds: [card.id], targetId: attack.id,
    })));
    moves.push({ id: 'take', label: 'Ôm bài' });
  } else {
    const ranks = new Set(tableCards(bout).map(({ rank }) => rank));
    moves = additionalCapacity(state) > 0 ? hand.filter(({ rank }) => ranks.has(rank)).map(({ id }) => ({
      id: `reinforce:${id}`, label: 'Tấn bồi', cardIds: [id],
    })) : [];
    moves.push({ id: 'pass', label: 'Thôi bồi' });
  }

  if (state.deck.length > 0 && hand.some((card) => card.rank === '2' && card.suit === trumpSuit)) {
    moves.push({ id: 'swap', label: 'Đổi 2 chủ' });
  }
  return moves;
}

function finish(state, active) {
  const draw = active.length === 0;
  const loserIndices = active;
  const winnerIndices = draw ? [] : state.players.flatMap((_, index) => {
    const loses = state.mode === 'teams' ? index % 2 === active[0] % 2 : active.includes(index);
    return loses ? [] : [index];
  });
  const losers = loserIndices.map((index) => state.players[index].name).join(', ');
  const message = draw ? 'Ván hòa vì cả bàn cùng hết bài.' : state.mode === 'teams' ?
    `Cánh ${winnerIndices[0] % 2 + 1} thắng. ${losers} bị tấn.` : `${losers} bị tấn. Những người đã hết bài thắng ván.`;
  const players = state.players.map((player, index) => ({
    ...player, revealed: loserIndices.includes(index), scoreLabel: loserIndices.includes(index) ? 'Bị tấn' : '',
    roleLabel: draw ? 'Hòa' : winnerIndices.includes(index) ? 'Thắng' : 'Thua',
  }));
  return {
    ...state, players, phase: 'finished', currentPlayerIndex: null,
    result: { outcome: draw ? 'draw' : winnerIndices.includes(0) ? 'win' : 'loss', winnerIndices, loserIndices, message },
    log: [...state.log, message],
  };
}

function resolveBout(state, take) {
  const { bout, trumpSuit } = state;
  const cards = tableCards(bout);
  const otherSeats = following(bout.attacker).filter((index) => index !== bout.defender);
  const order = [bout.attacker, ...otherSeats.filter((index) => opponents(state, index, bout.defender)),
    ...otherSeats.filter((index) => !opponents(state, index, bout.defender)), bout.defender];
  const players = [...state.players];
  const defender = players[bout.defender];
  let discard = state.discard;
  const log = [...state.log];
  if (take) {
    players[bout.defender] = { ...defender, hand: sortHand([...defender.hand, ...cards], trumpSuit) };
    log.push(`${defender.name} ôm ${cards.length} lá và mất lượt tấn kế tiếp.`);
  } else {
    discard = [...discard, ...cards];
    log.push(`${defender.name} đỡ hết. Bỏ ${cards.length} lá trên bàn.`);
  }

  let drawn = 0;
  for (const index of order) {
    const player = players[index];
    const count = Math.max(0, Math.min(handSize - player.hand.length, state.deck.length - drawn));
    if (count === 0) continue;
    players[index] = { ...player, hand: sortHand([...player.hand, ...state.deck.slice(drawn, drawn + count)], trumpSuit) };
    drawn += count;
    log.push(`${player.name} bốc bù ${count} lá.`);
  }
  const deck = state.deck.slice(drawn);
  if (state.deck.length > 0 && deck.length === 0) log.push('Hết nọc. Chơi tiếp bằng bài trên tay.');
  const next = { ...state, players, discard, deck, bout: null, log };
  const active = players.flatMap(({ hand }, index) => hand.length > 0 ? [index] : []);
  if (deck.length === 0 && (active.length <= 1 || (state.mode === 'teams' && active.every((index) => index % 2 === active[0] % 2)))) {
    return finish(next, active);
  }

  const orderAfterDefender = take ? following(bout.defender) : [bout.defender, ...following(bout.defender)];
  const attacker = orderAfterDefender.find((index) => players[index].hand.length > 0);
  return startBout(next, attacker, state.boutNumber + 1);
}

function defenderTurn(state) {
  return { ...state, phase: 'defend', currentPlayerIndex: state.bout.defender };
}

function closeReinforcement(state) {
  return uncovered(state.bout).length > 0 ? defenderTurn(state) : resolveBout(state, false);
}

function offerReinforcement(state) {
  const { bout } = state;
  if (additionalCapacity(state) <= 0) return closeReinforcement(state);
  const queue = [bout.attacker, ...following(bout.attacker)].filter((index) =>
    opponents(state, index, bout.defender) && state.players[index].hand.length > 0);
  if (queue.length === 0) return closeReinforcement(state);
  return { ...state, phase: 'reinforce', currentPlayerIndex: queue[0], bout: { ...bout, reinforceQueue: queue } };
}

export function applyMove(state, move) {
  const legal = getValidMoves(state).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  const index = state.currentPlayerIndex;
  const player = state.players[index];
  const { bout, trumpSuit } = state;
  if (legal.id === 'take') return resolveBout(state, true);
  if (legal.id === 'pass') {
    const reinforceQueue = bout.reinforceQueue.slice(1);
    if (reinforceQueue.length === 0) return closeReinforcement(state);
    return { ...state, currentPlayerIndex: reinforceQueue[0], bout: { ...bout, reinforceQueue } };
  }
  if (legal.id === 'swap') {
    const two = player.hand.find(({ rank, suit }) => rank === '2' && suit === trumpSuit);
    const face = state.deck.at(-1);
    const hand = sortHand([...player.hand.filter(({ id }) => id !== two.id), face], trumpSuit);
    const players = state.players.map((seat, i) => i === index ? { ...seat, hand } : seat);
    return { ...state, players, deck: [...state.deck.slice(0, -1), two],
      log: [...state.log, `${player.name} đổi 2 chủ lấy ${getCardLabel(face)}.`] };
  }

  const cards = player.hand.filter(({ id }) => legal.cardIds.includes(id));
  const hand = player.hand.filter(({ id }) => !legal.cardIds.includes(id));
  const players = state.players.map((seat, i) => i === index ? { ...seat, hand } : seat);
  if (state.phase === 'defend') {
    const pairs = bout.pairs.map((pair) => pair.attack.id === legal.targetId ? { ...pair, defense: cards[0] } : pair);
    const target = bout.pairs.find(({ attack }) => attack.id === legal.targetId).attack;
    const log = [...state.log, `${player.name} dùng ${getCardLabel(cards[0])} đỡ ${getCardLabel(target)}.`];
    return offerReinforcement({ ...state, players, bout: { ...bout, pairs }, log });
  }

  const pairs = [...bout.pairs, ...cards.map((attack) => ({ attack, defense: null }))];
  const action = state.phase === 'attack' ? 'tấn' : 'tấn bồi';
  const log = [...state.log, `${player.name} ${action} ${cards.map(getCardLabel).join(', ')}.`];
  return defenderTurn({ ...state, players, bout: { ...bout, pairs, reinforceQueue: [] }, log });
}
