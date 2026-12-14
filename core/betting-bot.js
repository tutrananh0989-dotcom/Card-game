import { createPokerDeck, evaluateVisibleHand } from './poker-eval.js';
import { describeBettingHand, evaluateLieng, getGameBettingMoves } from './betting-game.js';

const decks = { stud: createPokerDeck(32), holdem: createPokerDeck(), lieng: createPokerDeck() };

function equity(state, index, random) {
  const { variant, players, betting, tableCards } = state;
  const own = players[index].hand;
  const exposed = players.map((player, seat) => variant === 'stud' && seat !== index ? player.hand.slice(1) : []);
  const known = new Set([...own, ...tableCards, ...exposed.flat()].map(({ id }) => id));
  const unknown = decks[variant].filter(({ id }) => !known.has(id));
  const opponents = players.flatMap((_, seat) => seat !== index && !betting.players[seat].folded ? [seat] : []);
  const score = (hand) => variant === 'lieng' ? evaluateLieng(hand).score : evaluateVisibleHand(hand).score;
  let equitySum = 0;
  const trials = 24;
  for (let trial = 0; trial < trials; trial += 1) {
    const pool = [...unknown];
    function draw(count) {
      return Array.from({ length: count }, () => {
        const i = Math.floor(random() * pool.length);
        const card = pool[i];
        pool[i] = pool.at(-1);
        pool.pop();
        return card;
      });
    }
    const board = variant === 'holdem' ? [...tableCards, ...draw(5 - tableCards.length)] : [];
    const ownFinal = variant === 'stud' ? [...own, ...draw(5 - own.length)] : [...own, ...board];
    const ourScore = score(ownFinal);
    const otherScores = opponents.map((seat) => score(variant === 'holdem' ? [...draw(2), ...board] :
      [...exposed[seat], ...draw((variant === 'lieng' ? 3 : 5) - exposed[seat].length)]));
    if (otherScores.every((other) => other <= ourScore)) equitySum += 1 / (1 + otherScores.filter((other) => other === ourScore).length);
  }
  return equitySum / trials;
}

function choose(state, index, random, allowBluff) {
  const moves = getGameBettingMoves(state, index);
  if (moves.length === 0) return null;
  const call = moves.find(({ id }) => id === 'call');
  const check = moves.find(({ id }) => id === 'check');
  const aggressive = moves.filter(({ kind }) => kind === 'bet' || kind === 'raise');
  const allIn = moves.find(({ id }) => id === 'all-in');
  const probability = equity(state, index, random);
  const own = state.betting.players[index];
  const cost = call?.amount ?? 0;
  const claimLimit = own.committed + cost;
  const pot = state.betting.players.reduce((total, seat) => total + Math.min(seat.committed, claimLimit), 0);
  const odds = cost / (pot + cost || 1);
  const chance = Math.round(probability * 100) + '%';
  const threshold = Math.round(odds * 100) + '%';
  const bluff = allowBluff && !call && probability < 0.38 && random() < 0.06;
  const strong = probability >= (call ? 0.73 : 0.55);
  let move;
  let reason;
  if (aggressive.length > 0 && (strong || bluff)) {
    move = strong ? aggressive.at(-1) : aggressive[0];
    reason = 'có thể cược thêm với khoảng ' + chance + ' cơ hội thắng hoặc chia hũ theo ước tính';
  } else if (allIn && strong && (!call || own.stack <= cost + 10)) {
    move = allIn;
    reason = 'bài có khoảng ' + chance + ' cơ hội thắng hoặc chia hũ theo ước tính';
  } else if (call && probability >= odds) {
    move = call;
    reason = 'ước tính ' + chance + ' cơ hội thắng hoặc chia hũ so với mức ' + threshold + ' cần để theo';
  } else if (check) {
    move = check;
    reason = 'xem bài miễn phí để giữ Xu khi cơ hội ước tính khoảng ' + chance;
  } else {
    move = moves.find(({ id }) => id === 'fold');
    reason = 'úp bỏ vì cơ hội ước tính ' + chance + ' thấp hơn mức ' + threshold + ' cần để theo';
  }
  const hand = describeBettingHand(state, index);
  return { move, explanation: hand.name + ' · ' + reason + '.' };
}

export function getBettingBotMove(state, index = state.currentPlayerIndex, random = Math.random) {
  return choose(state, index, random, true)?.move ?? null;
}

export function getBettingHint(state, index = state.currentPlayerIndex) {
  let seed = 72331;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return choose(state, index, random, false);
}
