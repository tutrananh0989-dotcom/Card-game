import { createDeck, getCardId, getCardLabel, RANKS, shuffleDeck } from '../../core/deck.js';

export const id = 'tien-len-mn';
export const name = 'Tiến Lên Miền Nam';
export const category = 'Đánh chặn & Xả bài';
export const playerCount = 4;

const ranks = [...RANKS.slice(1), '2'];
const suitOrder = { spades: 0, clubs: 1, diamonds: 2, hearts: 3 };
const threeOfSpades = '3-spades';
const finishTypes = ['Sảnh rồng', '5 đôi thông', 'Tứ quý 2', '6 đôi'];
const names = { pair: 'đôi', triple: 'sám cô', quad: 'tứ quý' };

export function compareCards(first, second) {
  return ranks.indexOf(first.rank) - ranks.indexOf(second.rank) || suitOrder[first.suit] - suitOrder[second.suit];
}

function rankGroups(cards) {
  const groups = ranks.map(() => []);
  for (const card of cards) groups[ranks.indexOf(card.rank)].push(card);
  return groups;
}

function combo(kind, cards) {
  return { kind, cards, top: cards.at(-1) };
}

export function detectCombo(cards) {
  if (cards.length === 0 || !cards.every(({ rank, suit }) => ranks.includes(rank) && Object.hasOwn(suitOrder, suit))) return null;
  if (new Set(cards.map(({ rank, suit }) => getCardId(rank, suit))).size !== cards.length) return null;
  const sorted = [...cards].sort(compareCards);
  const groups = rankGroups(sorted).filter((group) => group.length > 0);
  if (groups.length === 1) return combo(['single', 'pair', 'triple', 'quad'][cards.length - 1], sorted);
  const firstRank = ranks.indexOf(sorted[0].rank);
  const lastRank = ranks.indexOf(sorted.at(-1).rank);
  if (groups.length < 3 || lastRank - firstRank + 1 !== groups.length || sorted.at(-1).rank === '2') return null;
  if (groups.every((group) => group.length === 1)) return combo('straight', sorted);
  return groups.every((group) => group.length === 2) ? combo('pairRun', sorted) : null;
}

function subsets(cards, count, start = 0) {
  if (count === 0) return [[]];
  const choices = [];
  for (let index = start; index <= cards.length - count; index += 1) {
    for (const rest of subsets(cards, count - 1, index + 1)) choices.push([cards[index], ...rest]);
  }
  return choices;
}

function consecutiveCombos(groups, width, kind, minimum = 3, maximum = Infinity) {
  const choices = groups.slice(0, -1).map((group) => subsets(group, width));
  const results = [];
  for (let start = 0; start <= choices.length - minimum; start += 1) {
    let sequences = [[]];
    for (let end = start; end < choices.length && end - start < maximum && choices[end].length > 0; end += 1) {
      sequences = sequences.flatMap((sequence) => choices[end].map((choice) => [...sequence, ...choice]));
      if (end - start + 1 >= minimum) {
        for (const sequence of sequences) results.push(combo(kind, sequence));
      }
    }
  }
  return results;
}

export function listCombos(hand) {
  const groups = rankGroups([...hand].sort(compareCards));
  const matching = groups.flatMap((group) => ['single', 'pair', 'triple', 'quad'].flatMap((kind, index) =>
    subsets(group, index + 1).map((cards) => combo(kind, cards)),
  ));
  return [...matching, ...consecutiveCombos(groups, 1, 'straight'), ...consecutiveCombos(groups, 2, 'pairRun')];
}

function pairsIn(play, count) {
  return play.kind === 'pairRun' && play.cards.length === count * 2;
}

function isHeo(play, kind) {
  return play.kind === kind && play.top.rank === '2';
}

function chops(play, target) {
  if (pairsIn(play, 3)) return isHeo(target, 'single');
  if (play.kind === 'quad' || pairsIn(play, 4)) {
    return isHeo(target, 'single') || isHeo(target, 'pair') || pairsIn(target, 3) ||
      (pairsIn(play, 4) && target.kind === 'quad');
  }
  return false;
}

export function canBeat(play, target, { afterPass = false } = {}) {
  if (!play || !target || (afterPass && !pairsIn(play, 4))) return false;
  return chops(play, target) || (play.kind === target.kind && play.cards.length === target.cards.length &&
    compareCards(play.top, target.top) > 0);
}

export function describeCombo(play) {
  if (play.kind === 'single') return play.top.rank === '2' ? getCardLabel(play.top).replace(/^2 /, 'Heo ') : getCardLabel(play.top);
  if (play.kind === 'pairRun') return `${play.cards.length / 2} đôi thông ${play.cards[0].rank}–${play.top.rank}`;
  if (play.kind === 'straight') return `sảnh ${play.cards.map(({ rank }) => rank).join('-')}`;
  return `${names[play.kind]} ${play.top.rank === '2' ? 'Heo' : play.top.rank}`;
}

export function detectInstantWin(hand) {
  if (hand.length !== 13) return null;
  const groups = rankGroups(hand);
  const ordinary = groups.slice(0, -1);
  if (ordinary.every((group) => group.length > 0)) return finishTypes[0];
  const hasFivePairs = ordinary.slice(0, -4).some((_, index) =>
    ordinary.slice(index, index + 5).every((group) => group.length >= 2));
  if (hasFivePairs) return finishTypes[1];
  if (groups.at(-1).length === 4) return finishTypes[2];
  if (groups.reduce((total, group) => total + Math.floor(group.length / 2), 0) >= 6) return finishTypes[3];
  return null;
}

export function calculatePenalties(hand) {
  const groups = rankGroups(hand);
  const details = groups.pop().map((card) => ({
    label: describeCombo(combo('single', [card])), points: suitOrder[card.suit] >= suitOrder.diamonds ? 2 : 1,
  }));
  let pairLength = 0;
  function finishRun() {
    if (pairLength === 6) {
      details.push({ label: '3 đôi thông', points: 3 }, { label: '3 đôi thông', points: 3 });
    } else if (pairLength >= 3) {
      const size = Math.min(pairLength, 4);
      details.push({ label: `${size} đôi thông`, points: size });
    }
    pairLength = 0;
  }
  for (const group of groups) {
    if (group.length === 2 || group.length === 3) {
      pairLength += 1;
    } else {
      finishRun();
      if (group.length === 4) details.push({ label: `tứ quý ${group[0].rank}`, points: 4 });
    }
  }
  finishRun();
  return { points: details.reduce((total, { points }) => total + points, 0), details };
}

function nextSeat(index) {
  return (index + 1) % playerCount;
}

export function createInitialState({ playerCount: count = 4, previousWinnerIndex, random = Math.random } = {}) {
  if (count !== playerCount) throw new RangeError('Tiến Lên Miền Nam cần đúng 4 người.');
  if (previousWinnerIndex !== undefined && (!Number.isInteger(previousWinnerIndex) || previousWinnerIndex < 0 || previousWinnerIndex >= count)) {
    throw new RangeError('Ghế của người thắng ván trước không hợp lệ.');
  }
  const deck = shuffleDeck(createDeck(), random);
  const players = Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? 'Bạn' : `Bot ${index}`,
    hand: deck.filter((_, cardIndex) => cardIndex % count === index).sort(compareCards),
  }));
  const opener = previousWinnerIndex ?? players.findIndex(({ hand }) => hand.some(({ id }) => id === threeOfSpades));
  const openingMessage = previousWinnerIndex === undefined ? `${players[opener].name} mở ván đầu bằng bộ có 3 Bích.` :
    `${players[opener].name} về nhất ván trước và được mở ván này.`;
  const state = {
    players, currentPlayerIndex: opener, requiresThreeOfSpades: previousWinnerIndex === undefined,
    tableCards: [], trick: null, passed: [], finished: [], playedCards: [], log: [openingMessage],
  };
  const specials = players.map(({ hand }) => detectInstantWin(hand));
  for (const special of finishTypes) {
    for (let offset = 0; offset < count; offset += 1) {
      const winnerIndex = (opener + offset) % count;
      if (specials[winnerIndex] !== special) continue;
      const message = `${players[winnerIndex].name} tới trắng với ${special}.`;
      return {
        ...state, currentPlayerIndex: null, log: [openingMessage, message],
        players: players.map((player, index) => index === winnerIndex ? { ...player, revealed: true, scoreLabel: special } : player),
        result: { outcome: winnerIndex === 0 ? 'win' : 'loss', winnerIndex, instantWin: special, message },
      };
    }
  }
  return state;
}

export function getValidMoves(state, playerIndex = state.currentPlayerIndex) {
  if (state.result || playerIndex !== state.currentPlayerIndex) return [];
  const { hand } = state.players[playerIndex];
  const target = state.trick?.combo;
  const afterPass = state.passed.includes(playerIndex);
  const valid = listCombos(hand).filter((play) => target ? canBeat(play, target, { afterPass }) :
    !state.requiresThreeOfSpades || play.cards.some(({ id }) => id === threeOfSpades));
  const moves = valid.map((play) => {
    const cardIds = play.cards.map(({ id }) => id);
    const isChop = Boolean(target && (chops(play, target) || (afterPass && pairsIn(play, 4))));
    return { id: `play:${cardIds.join(',')}`, label: isChop ? 'Chặt' : 'Đánh bài', cardIds, combo: play, isChop };
  });
  if (target) moves.push({ id: 'pass', label: 'Bỏ lượt' });
  return moves;
}

function canReenter(hand, target) {
  if (!(isHeo(target, 'single') || isHeo(target, 'pair') || target.kind === 'quad' || pairsIn(target, 3) || pairsIn(target, 4))) return false;
  return consecutiveCombos(rankGroups([...hand].sort(compareCards)), 2, 'pairRun', 4, 4)
    .some((play) => canBeat(play, target, { afterPass: true }));
}

function advance(state, from) {
  const leader = state.trick.playerIndex;
  for (let index = nextSeat(from); index !== leader; index = nextSeat(index)) {
    const { hand } = state.players[index];
    if (hand.length > 0 && (!state.passed.includes(index) || canReenter(hand, state.trick.combo))) {
      return { ...state, currentPlayerIndex: index };
    }
  }

  let opener = leader;
  while (state.players[opener].hand.length === 0) opener = nextSeat(opener);
  const name = state.players[opener].name;
  const message = opener === leader ? `${name} giữ lượt và mở vòng mới.` : `${name} hưởng sái và mở vòng mới.`;
  return { ...state, currentPlayerIndex: opener, trick: null, passed: [], tableCards: [], log: [...state.log, message] };
}

function finish(state) {
  const last = state.players.findIndex(({ hand }) => hand.length > 0);
  const order = [...state.finished, last];
  const [winnerIndex, , third] = order;
  const penalty = { from: last, to: third, ...calculatePenalties(state.players[last].hand) };
  const places = ['Nhất', 'Nhì', 'Ba', 'Bét'];
  const players = state.players.map((player, index) => ({
    ...player, revealed: index === last, scoreLabel: `Về ${places[order.indexOf(index)].toLowerCase()}`,
  }));
  const ranking = order.map((index, place) => `${places[place]}: ${players[index].name}`).join(' · ');
  const fine = penalty.points > 0 ?
    ` ${players[last].name} thối ${penalty.details.map(({ label }) => label).join(', ')} và trả ${penalty.points} điểm cho ${players[third].name}.` :
    ' Không có bài thối.';
  const message = `${ranking}.${fine}`;
  return {
    ...state, players, currentPlayerIndex: null,
    result: { outcome: winnerIndex === 0 ? 'win' : 'loss', winnerIndex, order, penalty, message },
    log: [...state.log, message],
  };
}

export function applyMove(state, move) {
  const index = state.currentPlayerIndex;
  const legal = getValidMoves(state, index).find(({ id }) => id === move?.id);
  if (!legal) throw new RangeError('Nước đi không hợp lệ.');
  const player = state.players[index];
  if (legal.id === 'pass') {
    const passed = state.passed.includes(index) ? state.passed : [...state.passed, index];
    return advance({ ...state, passed, log: [...state.log, `${player.name} bỏ lượt.`] }, index);
  }
  const hand = player.hand.filter(({ id }) => !legal.cardIds.includes(id));
  const players = state.players.map((seat, seatIndex) => seatIndex === index ? { ...seat, hand } : seat);
  const finished = hand.length === 0 ? [...state.finished, index] : state.finished;
  const action = legal.isChop ? 'chặt bằng' : 'đánh';
  const place = hand.length === 0 ? ` và về ${['nhất', 'nhì', 'ba'][finished.length - 1]}` : '';
  const next = {
    ...state, players, finished, requiresThreeOfSpades: false,
    trick: { playerIndex: index, combo: legal.combo }, tableCards: legal.combo.cards,
    playedCards: [...state.playedCards, ...legal.combo.cards],
    log: [...state.log, `${player.name} ${action} ${describeCombo(legal.combo)}${place}.`],
  };
  return finished.length === playerCount - 1 ? finish(next) : advance(next, index);
}
