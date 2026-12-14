import { compareCards, describeCombo, suitOrder } from '../core/climbing-helpers.js';
import { getCardLabel, getRankValue } from '../core/deck.js';
import { findOptimalPhoms } from '../games/phom/engine.js';
import { cardPose, createCardAnimator } from './card-animator.js';
import { renderCard } from './card-renderer.js';
import { bindHandSwipe } from './hand-swipe.js';
import { createTanTable } from './tan-table.js';
import { createMauBinhTable } from './mau-binh-table.js';
import { renderPhomTable } from './phom-table.js';
import { renderPileHistory } from './pile-history.js';
import { tableText } from './table-copy.js';

const seatPositions = {
  1: ['top'],
  2: ['upper-left', 'upper-right'],
  3: ['left', 'top', 'right'],
  4: ['left', 'upper-left', 'upper-right', 'right'],
  5: ['left', 'upper-left', 'top', 'upper-right', 'right'],
};
const climbingGames = new Set(['tien-len-mn', 'tien-len-mb', 'sam-loc']);
const dimmedGames = new Set([...climbingGames, 'tan', 'catte']);
const sortModes = ['Xếp theo Số', 'Xếp theo Chất', 'Gom theo Bộ'];
const primaryMoveIds = new Set([
  'play', 'thoi', 'decline', 'lead', 'beat', 'show', 'attack', 'defend', 'reinforce',
  'draw', 'stand', 'inspect-all', 'eat', 'lay', 'discard', 'send', 'call', 'check', 'reveal', 'match', 'bet-0',
]);
const cardBack = renderCard(null, { faceDown: true, decorative: true });
const numbers = new Intl.NumberFormat('vi-VN');
const formatXu = (count) => `${numbers.format(count)} Xu`;
const throwDurations = { 1400: 560, 950: 420, 450: 240 };

function renderedCard(container, id) {
  return container?.querySelector(`.card-svg[data-card-id="${CSS.escape(id)}"]`);
}

function cardAt(element, width, bottom = false) {
  const { left, top, height, width: availableWidth } = element.getBoundingClientRect();
  return {
    x: left + availableWidth / 2,
    y: top + (bottom ? height - width * 0.7 : height / 2),
    width, height: width * 1.4, angle: 0,
  };
}

function waitForTurn(milliseconds, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const finish = (elapsed) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      resolve(elapsed);
    };
    const cancel = () => finish(false);
    const timer = setTimeout(() => finish(true), milliseconds);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

function showCard(card, { flip = false, delay = 0, ...options } = {}) {
  const face = renderCard(options.faceDown ? null : card, options);
  if (!flip) return face;
  return `<span class="flipping-card" style="--flip-delay:${delay}ms">
    <span class="flip-front">${face}</span><span class="flip-back" aria-hidden="true">${cardBack}</span>
  </span>`;
}

function span(className, text) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}

function moveCaption(move) {
  if (!move.combo) return tableText(move.label);
  const combo = describeCombo(move.combo);
  return `${move.isChop ? 'Chặt' : 'Đánh'} ${combo[0].toLocaleUpperCase('vi')}${combo.slice(1)}`;
}

export function createTable(root, { onResult, onMove, storage }) {
  const elements = Object.fromEntries(Array.from(root.querySelectorAll('[data-table]'), (element) =>
    [element.dataset.table, element],
  ));
  let game;
  let state;
  let match;
  let speed = 950;
  let phase;
  let roundBreak;
  let reportedResult = false;
  let startingChips;
  let tableHistory = [];
  let seatActions = new Map();
  let validMoves = [];
  let orderedHand = [];
  let sortMode = 0;
  let sortToastTimer;
  let hinted = new Set();
  let hintMoveId;
  let selectedTarget;
  let hintedTarget;
  let warnedMissingPile = false;
  const selected = new Set();
  const actionButtons = new Map();
  const preferences = new Map();
  const animator = createCardAnimator();
  const back = document.createElement('template');
  back.innerHTML = cardBack;
  elements.playerSeat.dataset.seatIndex = '0';
  const mauBinhTable = createMauBinhTable(elements.mauBinh, {
    submit: submitMove,
    hint: () => game.getHint(state),
  });
  const tanTable = createTanTable(elements.tan, (targetId) => {
    if (!isHumanTurn()) return;
    selectedTarget = targetId;
    renderSelection();
  });
  const resetSwipe = bindHandSwipe(elements.hand, {
    canSelect: () => Boolean(state && isHumanTurn()),
    isSelected: (id) => selected.has(id),
    toggle: toggleCard,
    paint(ids, value) {
      for (const id of ids) {
        if (value) selected.add(id);
        else selected.delete(id);
      }
      renderSelection();
    },
  });

  function readPreference(key) {
    if (preferences.has(key)) return preferences.get(key);
    try {
      return storage?.getItem(`song-bai-viet:${key}`);
    } catch {
      return undefined;
    }
  }

  function writePreference(key, value) {
    preferences.set(key, value);
    try {
      storage?.setItem(`song-bai-viet:${key}`, value);
    } catch {
      // Keep the preference for the current session if storage is unavailable.
    }
  }

  function sortPreference() {
    return `hand-sort:${game.id ?? 'preview'}`;
  }

  let autoCombo = readPreference('auto-combo') !== 'false';
  elements.autoCombo.setAttribute('aria-pressed', String(autoCombo));
  elements.autoCombo.addEventListener('click', () => {
    autoCombo = !autoCombo;
    elements.autoCombo.setAttribute('aria-pressed', String(autoCombo));
    writePreference('auto-combo', String(autoCombo));
  });

  root.addEventListener('click', (event) => {
    if (animator.skipDeal() && elements.felt.contains(event.target)) event.stopPropagation();
  }, true);

  function playerBalance(index) {
    const stack = state.betting?.players[index]?.stack;
    if (stack !== undefined) {
      return stack + (state.result?.payouts?.[index] ?? 0) + (state.result?.refunds?.[index] ?? 0);
    }
    const chips = index === 0 ? startingChips : 1000;
    if (game.id !== 'bai-cao') return chips;
    const matched = state.phase !== 'bet' || index < state.currentPlayerIndex;
    return chips - (matched ? state.stake : 0) + (state.payouts?.[index] ?? 0);
  }

  function renderSeats() {
    const opponents = state.players.slice(1);
    elements.seats.replaceChildren(...opponents.map((player, index) => {
      const playerIndex = index + 1;
      const seat = document.createElement('li');
      seat.className = `table-seat seat--${seatPositions[opponents.length][index]}`;
      seat.dataset.seatIndex = playerIndex;
      const active = !state.result && (phase === undefined || phase === 'thinking') && state.currentPlayerIndex === playerIndex;
      const thinking = active && phase === 'thinking';
      seat.classList.toggle('is-active', active);
      if (active) seat.setAttribute('aria-current', 'true');

      const name = tableText(player.name);
      const identity = document.createElement('div');
      identity.className = 'seat-identity';
      const avatar = span(`seat-avatar seat-avatar--${playerIndex}`, name[0]);
      avatar.setAttribute('aria-hidden', 'true');
      const profile = document.createElement('div');
      profile.className = 'seat-profile';
      profile.append(span('seat-name', name), span('seat-balance', formatXu(playerBalance(playerIndex))));
      identity.append(avatar, profile);
      seat.append(identity);

      const count = player.hand?.length ?? player.cardCount ?? 0;
      const cards = span('seat-cards', '');
      if (player.revealed && player.hand?.length) {
        cards.classList.add('seat-cards--revealed');
        cards.innerHTML = player.hand.map((card, cardIndex) => showCard(card, {
          flip: state.result?.reveal, delay: (index + cardIndex) * 85,
        })).join('');
        seat.append(cards);
      } else if (player.publicCards?.length) {
        cards.classList.add('seat-cards--revealed');
        cards.innerHTML = renderCard(null, { faceDown: true }) + player.publicCards.map((card) => renderCard(card)).join('');
        seat.append(cards);
      } else {
        const miniFan = span('seat-fan', '');
        miniFan.setAttribute('aria-hidden', 'true');
        miniFan.innerHTML = cardBack.repeat(Math.min(count, 3));
        cards.append(miniFan);
        seat.append(cards);
      }
      cards.append(span('seat-count', `${count} lá`));

      const role = state.betting ? tableText(player.roleLabel ?? '').replace(/^\d+ Xu(?: · |$)/, '') : tableText(player.roleLabel ?? '');
      const detail = player.scoreLabel || role;
      if (detail) seat.append(span(player.scoreLabel ? 'seat-score' : 'seat-role', detail));
      const action = seatActions.get(playerIndex);
      if (thinking || action) {
        const pill = span('seat-action', thinking ? 'Đang suy nghĩ…' : action);
        if (thinking) pill.classList.add('is-thinking');
        seat.append(pill);
      }
      return seat;
    }));

    const player = state.players[0];
    const role = state.betting ? player.roleLabel?.replace(/^\d+ Xu(?: · |$)/, '') : player.roleLabel;
    elements.playerSeat.classList.toggle('is-active', isHumanTurn());
    elements.playerRole.textContent = role ? `Bạn · ${tableText(role)}` : 'Bạn';
    elements.playerBalance.textContent = formatXu(playerBalance(0));
    elements.handCount.textContent = `${player.hand.length} lá`;
    elements.handStatus.textContent = player.scoreLabel ?? '';
  }

  function renderHand() {
    resetSwipe();
    const player = state.players[0];
    const { hand } = player;
    const canSelect = !player.faceDown && validMoves.some((move) => move.cardIds?.length);
    const dim = isHumanTurn() && !player.faceDown && dimmedGames.has(game.id) && state.phase !== 'declare';
    const playable = new Set();
    if (dim) {
      for (const move of validMoves) {
        const ids = move.id === 'swap' ? playedCards(move, player).map(({ id }) => id) : move.cardIds;
        for (const id of ids ?? []) playable.add(id);
      }
    }
    const byRank = climbingGames.has(game.id) ? compareCards : (first, second) =>
      getRankValue(first.rank) - getRankValue(second.rank) || suitOrder[first.suit] - suitOrder[second.suit];
    orderedHand = [...hand].sort(byRank);
    if (sortMode === 1) orderedHand.sort((first, second) => suitOrder[first.suit] - suitOrder[second.suit]);
    if (sortMode === 2) {
      const counts = new Map();
      for (const { rank } of hand) counts.set(rank, (counts.get(rank) ?? 0) + 1);
      orderedHand.sort((first, second) => (counts.get(second.rank) > 1) - (counts.get(first.rank) > 1));
    }
    const gaps = Math.max(1, hand.length - 1);
    elements.hand.style.setProperty('--hand-gaps', gaps);
    elements.hand.style.setProperty('--spread', Math.max(0.54, 0.98 - hand.length * 0.035));
    elements.hand.replaceChildren(...orderedHand.map((card, index) => {
      const item = document.createElement(canSelect ? 'button' : 'span');
      item.className = 'hand-card';
      item.classList.toggle('is-unplayable', dim && !playable.has(card.id));
      const position = hand.length < 2 ? 0 : index / gaps * 2 - 1;
      const spread = Math.min(gaps / 8, 1);
      item.style.setProperty('--card-angle', `${position * spread * 12}deg`);
      item.style.setProperty('--card-arc', `${position ** 2 * spread * 15}px`);
      item.style.setProperty('--card-order', index + 1);
      item.innerHTML = showCard(card, {
        faceDown: player.faceDown, decorative: canSelect, flip: state.result?.reveal, delay: index * 85,
      });
      if (canSelect) {
        item.type = 'button';
        item.dataset.cardId = card.id;
      }
      if (player.lockedCardIds?.includes(card.id)) {
        const badge = span('phom-locked', 'Đã ăn');
        if (canSelect) badge.setAttribute('aria-hidden', 'true');
        item.append(badge);
      }
      return item;
    }));
    elements.handEmpty.hidden = hand.length > 0;
    elements.sortButton.disabled = !isHumanTurn() || player.faceDown || hand.length < 2;
    elements.sortButton.title = sortModes[sortMode];
  }

  function matchesSelection(move) {
    const ids = move.cardIds ?? [];
    return (move.targetId === undefined || move.targetId === selectedTarget) &&
      ids.length === selected.size && ids.every((id) => selected.has(id));
  }

  function renderSelection() {
    const player = state.players[0];
    orderedHand.forEach((card, index) => {
      const item = elements.hand.children[index];
      const isSelected = selected.has(card.id);
      const isHinted = hinted.has(card.id);
      item.classList.toggle('is-selected', isSelected);
      item.classList.toggle('is-hinted', isHinted);
      if (item.tagName === 'BUTTON') {
        const locked = player.lockedCardIds?.includes(card.id) ? ', lá đã ăn' : '';
        const hint = isHinted ? ', lá bài được gợi ý' : '';
        const unplayable = item.classList.contains('is-unplayable') ? ', chưa thể đánh ở lượt này' : '';
        item.setAttribute('aria-pressed', String(isSelected));
        item.setAttribute('aria-label', `${getCardLabel(card)}${locked}${hint}${unplayable}`);
      }
    });

    for (const [label, button] of actionButtons) {
      button.disabled = !validMoves.some((move) => move.label === label && matchesSelection(move));
      button.classList.toggle('is-hinted', validMoves.some((move) => move.id === hintMoveId && move.label === label));
    }
    const primary = validMoves.filter((move) => move.label === 'Đánh bài' ||
      primaryMoveIds.has(move.id.split(':', 1)[0]) || (game.id === 'catte' && move.id.startsWith('fold:')));
    const primaryLabel = (primary.find(matchesSelection) ?? primary[0])?.label ?? 'Đánh bài';
    const passLabel = validMoves.find(({ id }) => id === 'pass')?.label ?? 'Bỏ lượt';
    for (const [label, button] of actionButtons) {
      const key = label === primaryLabel ? 'Space' : label === passLabel ? 'Escape' : '';
      const badge = button.lastElementChild;
      if (key) button.setAttribute('aria-keyshortcuts', key);
      else button.removeAttribute('aria-keyshortcuts');
      badge.hidden = !key;
      badge.textContent = key === 'Escape' ? 'Esc' : key;
    }
    if (game.tableLayout === 'tan') tanTable.markTargets(selectedTarget, hintedTarget);
  }

  function renderActions() {
    const isClimbing = game && climbingGames.has(game.id);
    const labels = isClimbing ? ['Đánh bài', 'Bỏ lượt', ...validMoves.map(({ label }) => label)] :
      validMoves.length ? validMoves.map(({ label }) => label) : [...actionButtons.keys()];
    for (const label of actionButtons.keys()) {
      if (!labels.includes(label)) actionButtons.delete(label);
    }
    elements.actions.replaceChildren(...[...new Set(labels)].map((label) => {
      if (actionButtons.has(label)) return actionButtons.get(label);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button--gold';
      button.textContent = tableText(label);
      const badge = document.createElement('kbd');
      badge.className = 'shortcut-key';
      badge.hidden = true;
      badge.setAttribute('aria-hidden', 'true');
      button.append(badge);
      button.addEventListener('click', () => {
        const move = validMoves.find((candidate) => candidate.label === label && matchesSelection(candidate));
        if (move) submitMove(move);
      });
      actionButtons.set(label, button);
      return button;
    }));
    elements.hintButton.disabled = validMoves.length === 0;
  }

  function renderPile() {
    const tableCards = state.tableCards ?? [];
    const usesTanLayout = game.tableLayout === 'tan';
    const usesPhomLayout = game.tableLayout === 'phom';
    elements.standardLayout.dataset.centerPile = '';
    elements.tan.hidden = !usesTanLayout;
    elements.phom.hidden = !usesPhomLayout;
    if (usesPhomLayout) renderPhomTable(elements.phom, state);
    if (usesTanLayout) {
      const targets = new Set(validMoves.flatMap(({ targetId }) => targetId === undefined ? [] : [targetId]));
      selectedTarget = targets.size === 1 ? targets.values().next().value : undefined;
      tanTable.render(roundBreak?.tanState ?? state, targets);
    }

    if (tableHistory.length) {
      elements.pile.replaceChildren(...renderPileHistory(tableHistory));
    } else if (game.id === 'catte') {
      elements.pile.replaceChildren();
    } else if (state.variant === 'holdem') {
      const community = document.createElement('div');
      community.className = 'community-cards';
      community.setAttribute('aria-label', 'Năm vị trí bài chung');
      community.innerHTML = Array.from({ length: 5 }, (_, index) => tableCards[index]
        ? renderCard(tableCards[index])
        : '<span class="community-slot" aria-hidden="true">♠</span>').join('');
      elements.pile.replaceChildren(community);
    } else {
      elements.pile.innerHTML = tableCards.map((card) => renderCard(card, { faceDown: card === null })).join('');
    }
    const note = roundBreak?.note ?? state.tableNote;
    elements.pileEmpty.textContent = tableText(note ?? 'Chưa có lá bài nào trên bàn');
    elements.pileEmpty.hidden = usesTanLayout || usesPhomLayout || (state.result && !note) ||
      (!note && (tableHistory.length > 0 || tableCards.length > 0));
  }

  function isHumanTurn() {
    return !state.result && !phase && state.currentPlayerIndex === 0;
  }

  function render() {
    const arranging = game.tableLayout === 'mau-binh';
    const humanTurn = isHumanTurn();
    const nextName = state.players[state.currentPlayerIndex]?.name;
    const nextTurn = state.result ? 'Ván bài đã kết thúc' : state.currentPlayerIndex === 0 ? 'Lượt của bạn' : `Lượt của ${tableText(nextName)}`;
    const dealing = phase === 'dealing';
    elements.turn.textContent = dealing ? 'Đang chia bài…' : roundBreak ? `${roundBreak.label} — ${nextTurn}` :
      state.result ? tableText(state.result.message ?? 'Ván bài đã kết thúc.') :
        phase === 'settling' ? 'Đang chuyển lượt…' : nextTurn;
    elements.turn.classList.toggle('is-your-turn', humanTurn);
    elements.turn.classList.toggle('is-round-break', Boolean(roundBreak));
    elements.replay.hidden = !state.result || Boolean(roundBreak);
    elements.replay.classList.toggle('card-animation-hidden', dealing);
    elements.standardLayout.hidden = arranging;
    elements.standardHand.hidden = arranging;
    elements.mauBinh.hidden = !arranging;
    elements.felt.dataset.layout = game.tableLayout ?? (state.variant === 'holdem' ? 'poker' : 'standard');

    renderSeats();
    if (arranging) {
      mauBinhTable.render(state, humanTurn);
    } else {
      validMoves = humanTurn ? game.getValidMoves(state, 0) : [];
      renderPile();
      renderHand();
      renderActions();
      renderSelection();
    }

    elements.log.replaceChildren(...[...(state.log ?? [])].reverse().map((message) => {
      const entry = document.createElement('li');
      entry.textContent = tableText(message);
      return entry;
    }));
    elements.logEmpty.hidden = elements.log.childElementCount > 0;

    if (state.result && !dealing && !reportedResult) {
      reportedResult = true;
      onResult(game, state.result);
    }
  }

  function showError() {
    stop();
    elements.standardLayout.hidden = false;
    elements.standardHand.hidden = false;
    elements.mauBinh.hidden = true;
    elements.turn.textContent = 'Có lỗi khi chạy ván bài. Hãy thử mở ván mới.';
    elements.turn.classList.remove('is-your-turn', 'is-round-break');
    elements.replay.hidden = false;
    elements.replay.classList.remove('card-animation-hidden');
    elements.seats.replaceChildren();
    elements.pile.replaceChildren();
    elements.tan.hidden = true;
    elements.phom.hidden = true;
    elements.pileEmpty.hidden = true;
    elements.log.replaceChildren();
    elements.logEmpty.hidden = false;
    elements.hand.replaceChildren();
    elements.handCount.textContent = '';
    elements.handStatus.textContent = '';
    elements.playerRole.textContent = 'Bạn';
    elements.playerBalance.textContent = '';
    elements.playerSeat.classList.remove('is-active');
    elements.handEmpty.hidden = true;
    elements.sortButton.disabled = true;
    renderActions();
  }

  function recordPlay(previous, move, caption) {
    const actor = previous.currentPlayerIndex;
    let cards = move.combo?.cards;
    if (game.id === 'catte') {
      const play = (state.plays.length ? state.plays : state.history.at(-1)?.plays)?.at(-1);
      if (play) cards = [play.faceDown ? null : play.card];
    } else if (!game.id && state.tableCards?.length) {
      cards = state.tableCards;
    }
    if (cards?.length) {
      const name = tableText(previous.players[actor].name);
      tableHistory.push({
        cards,
        angle: Math.random() * 14 - 7,
        caption: `${name} vừa ${caption[0].toLocaleLowerCase('vi')}${caption.slice(1)}${!move.combo && cards[0] ? ` · ${getCardLabel(cards[0])}` : ''}`,
      });
    }

    if ((previous.trick || move.combo) && state.trick === null && tableHistory.length) {
      return { label: 'Vòng mới' };
    }
    if (game.id === 'catte' && state.history.length > previous.history.length) {
      return {
        label: state.result ? 'Hết vòng so bài' : 'Vòng mới', note: previous.tableNote,
        collector: state.history.at(-1).winnerIndex,
      };
    }
    if (previous.bout?.pairs.length && (!state.bout || state.boutNumber !== previous.boutNumber)) {
      const defense = previous.players[actor].hand.find(({ id }) => id === move.cardIds?.[0]);
      const pairs = previous.bout.pairs.map((pair) => pair.attack.id === move.targetId ? { ...pair, defense } : pair);
      return {
        label: state.result ? 'Hết lượt tấn' : 'Lượt tấn mới',
        tanState: { ...previous, bout: { ...previous.bout, pairs } },
        collector: previous.bout.defender,
        dealt: previous.deck.slice(0, previous.deck.length - state.deck.length),
      };
    }
    return undefined;
  }

  function seatCards(index) {
    return root.querySelector(`[data-seat-index="${index}"] .seat-cards`);
  }

  function dealRound(signal, dealt) {
    const arranging = game.tableLayout === 'mau-binh';
    const humanCards = arranging ? elements.mauBinh.querySelectorAll('.binh-card') : elements.hand.children;
    const ids = dealt && new Set(dealt.map(({ id }) => id));
    const hands = [
      Array.from(humanCards, (item) => ({ card: item.querySelector('.card-svg'), holder: item }))
        .filter((_, index) => !ids || ids.has(orderedHand[index]?.id)),
      ...state.players.slice(1).map((player, index) => {
        const visible = Array.from(seatCards(index + 1).querySelectorAll('.card-svg'));
        const count = ids ? player.hand.filter(({ id }) => ids.has(id)).length : visible.length;
        return visible.slice(Math.max(0, visible.length - count)).map((card) => ({ card, holder: card }));
      }),
    ];
    if (ids && state.variant === 'holdem') {
      const community = elements.pile.querySelectorAll('.community-cards .card-svg');
      hands.push(Array.from(community, (card) => ({ card, holder: card })).filter((_, index) => ids.has(state.tableCards[index].id)));
    }
    const felt = elements.felt.getBoundingClientRect();
    const from = { x: felt.left + felt.width * 0.5, y: felt.top + felt.height * 0.44, width: 37, height: 52, angle: -8 };
    const flights = [];
    const hide = [];
    for (let index = 0; index < Math.max(...hands.map(({ length }) => length)); index += 1) {
      for (const hand of hands) {
        const target = hand[index];
        if (!target) continue;
        hide.push(target.holder);
        flights.push({ card: back.content.firstElementChild, from, to: cardPose(target.card, target.holder) });
      }
    }
    return animator.deal(flights, hide, signal);
  }

  function playedCards(move, player) {
    if (game.id === 'phom' && move.id === 'eat') return [state.discards.at(-1).card];
    if (game.id === 'phom' && move.id === 'lay') {
      return findOptimalPhoms(player.hand, player.lockedCardIds).phoms.flat();
    }
    if (game.id === 'tan' && move.id === 'swap') {
      return player.hand.filter(({ rank, suit }) => rank === '2' && suit === state.trumpSuit);
    }
    return move.combo?.cards ?? (move.cardIds ?? []).map((id) => player.hand.find((card) => card.id === id));
  }

  function pileLanding(board, move, count, fullWidth) {
    if (game.tableLayout === 'tan') {
      if (move.id === 'swap') {
        const trump = board.querySelector('.tan-trump-card .card-svg');
        if (trump) return cardPose(trump);
      }
      if (move.targetId !== undefined) {
        const attack = renderedCard(board, move.targetId);
        const defense = attack?.closest('.tan-pair').querySelector('.tan-empty-card');
        if (defense) return cardPose(defense);
      }
    }
    if (game.tableLayout === 'phom' && move.recipient !== undefined) {
      const seat = state.players.slice(0, move.recipient).filter(({ laid }) => laid).length;
      const recipient = board.querySelector('.phom-revealed')?.children[seat];
      const row = recipient?.querySelectorAll('.phom-revealed-cards')[move.slot];
      if (row) return cardAt(row, 28);
    }
    const topCard = board.querySelector('.pile-play:last-child .card-svg');
    const top = topCard && cardPose(topCard);
    const pileWidth = top?.width ?? (parseFloat(getComputedStyle(board, '::before').width) || fullWidth);
    const width = Math.min(pileWidth, Math.max(27, (board.clientWidth - 24) / count));
    const landing = cardAt(board, game.tableLayout === 'tan' ? Math.min(width, 38) : width);
    if (top) landing.y = top.y;
    return landing;
  }

  function planThrow(move) {
    const actor = state.currentPlayerIndex;
    const cards = playedCards(move, state.players[actor]);
    if (!cards.length) return;
    const center = root.querySelector('[data-center-pile]');
    if (!center && !warnedMissingPile) {
      console.warn('[CardAnimator] Thiếu vùng nhận bài [data-center-pile].');
      warnedMissingPile = true;
    }
    const board = center ?? elements.standardLayout ?? elements.felt;
    const eating = game.id === 'phom' && move.id === 'eat';
    const hand = actor === 0 ? elements.hand : seatCards(actor);
    const seat = root.querySelector(`[data-seat-index="${actor}"]`);
    const shownCard = elements.hand.querySelector('.card-svg');
    const handWidth = shownCard ? cardPose(shownCard).width : 64;
    const fullWidth = Math.max(64, handWidth);
    const badge = seat?.querySelector('.seat-count') ?? seat?.querySelector('.seat-avatar') ?? seat ?? elements.felt;
    const fallback = actor === 0 ? cardAt(shownCard ? elements.hand : elements.playerSeat, handWidth, Boolean(shownCard)) :
      cardAt(badge, Math.min(32, badge.getBoundingClientRect().width || 28));
    const landing = eating ? fallback : pileLanding(board, move, cards.length, fullWidth);
    const discard = board.querySelector('.phom-discards');
    const fan = hand?.querySelectorAll('.seat-fan .card-svg');
    const hide = new Set();
    const faceDown = game.id === 'catte' && move.id.startsWith('fold:');
    const template = document.createElement('template');
    const flights = cards.map((card, index) => {
      const source = renderedCard(eating ? discard : hand, card.id);
      const holder = source?.closest('.hand-card');
      const layer = source?.closest('.pile-play');
      const from = source ? cardPose(source, holder ?? layer ?? source) :
        eating ? cardAt(discard ?? board, Math.min(fullWidth, 52)) : fallback;
      const departing = holder ?? source ?? fan?.[fan.length - 1 - index] ??
        (!eating && actor === 0 ? elements.hand.children[orderedHand.findIndex(({ id }) => id === card.id)] : undefined);
      if (departing) hide.add(departing);
      const to = { ...landing, x: landing.x + (index - (cards.length - 1) / 2) * (landing.width + 3) };
      template.innerHTML = renderCard(faceDown ? null : card, { decorative: true, faceDown });
      return { card: template.content.firstElementChild, from, to, fullWidth };
    });
    return { flights, hide };
  }

  function dealtCards(previous, move) {
    if (state.street > previous.street) {
      return state.variant === 'holdem' ? state.tableCards.slice(previous.tableCards.length) :
        state.players.flatMap(({ hand }, index) => hand.slice(previous.players[index].hand.length));
    }
    if (move.id === 'draw' && (game.id === 'xi-dach' || game.id === 'phom')) {
      const actor = previous.currentPlayerIndex;
      return state.players[actor].hand.slice(previous.players[actor].hand.length);
    }
    return [];
  }

  async function makeMove(move, isBot, signal) {
    const previous = state;
    const offered = game.getValidMoves(previous).find(({ id }) => id === move?.id);
    if (!offered) throw new Error('Không tìm được nước đi hợp lệ.');
    const caption = moveCaption(offered);
    const plan = animator.canAnimate() ? planThrow(offered) : undefined;
    let sounded = false;
    if (plan) {
      phase = 'playing';
      validMoves = [];
      for (const button of actionButtons.values()) button.disabled = true;
      elements.hintButton.disabled = true;
      elements.sortButton.disabled = true;
      await animator.throwCards(plan.flights, plan.hide, signal, throwDurations[speed] ?? 420, () => {
        sounded = true;
        onMove?.(signal);
      });
      if (signal.aborted) return;
    }
    state = game.applyMove(state, move);
    if (isBot) seatActions.set(previous.currentPlayerIndex, caption);
    roundBreak = recordPlay(previous, offered, caption);
    const dealt = animator.canAnimate('deal') ? dealtCards(previous, offered) : [];
    phase = dealt.length ? 'dealing' : roundBreak || (isBot && !plan) ? 'settling' : undefined;
    selected.clear();
    hinted.clear();
    selectedTarget = undefined;
    hintMoveId = undefined;
    hintedTarget = undefined;
    elements.hintText.textContent = '';
    render();
    if (!sounded) onMove?.(signal);
    if (phase === 'dealing') await finishDeal(signal, dealt);
  }

  function sweepRound(signal) {
    const tan = game.tableLayout === 'tan';
    const stack = tan ? elements.tan.querySelectorAll('.tan-pair') : elements.pile.querySelectorAll('.pile-play');
    const felt = elements.felt.getBoundingClientRect();
    const { collector } = roundBreak;
    const target = collector === undefined ? { x: felt.right - felt.width * 0.08, y: felt.top + felt.height * 0.54 } :
      cardPose(collector === 0 ? elements.playerSeat : seatCards(collector));
    const flights = Array.from(stack).flatMap((layer) =>
      Array.from(layer.querySelectorAll('.card-svg'), (card) => {
        const from = cardPose(card, layer);
        const to = { ...from, x: target.x + (from.x - felt.left - felt.width / 2) * 0.14,
          y: target.y + (from.y - felt.top - felt.height / 2) * 0.14,
          width: from.width * 0.62, height: from.height * 0.62, angle: from.angle + 12 };
        return { card, from, to, opacity: Number(getComputedStyle(layer).opacity) };
      }),
    );
    return animator.sweep(flights, stack, signal);
  }

  async function finishDeal(signal, dealt) {
    await dealRound(signal, dealt);
    if (signal.aborted) return;
    phase = undefined;
    if (state.result || state.currentPlayerIndex === 0) render();
  }

  async function runTurns(signal, humanMove) {
    try {
      if (phase === 'dealing') await finishDeal(signal);
      if (humanMove) await makeMove(humanMove, false, signal);
      while (!signal.aborted) {
        if (phase === 'settling') {
          if (!await waitForTurn(roundBreak ? 550 : 350, signal) || signal.aborted) return;
          if (roundBreak) {
            if (animator.canAnimate('sweep')) await sweepRound(signal);
            if (signal.aborted) return;
            const { dealt } = roundBreak;
            roundBreak = undefined;
            tableHistory = [];
            seatActions.clear();
            if (dealt?.length && animator.canAnimate('deal')) {
              phase = 'dealing';
              render();
              await finishDeal(signal, dealt);
              continue;
            }
          }
          phase = undefined;
          if (state.result || state.currentPlayerIndex === 0) render();
        }
        if (state.result || state.currentPlayerIndex === 0) return;
        phase = 'thinking';
        render();
        if (!await waitForTurn(speed, signal) || signal.aborted) return;
        await makeMove(game.getBotMove(state), true, signal);
      }
    } catch {
      if (!signal.aborted) showError();
    }
  }

  function submitMove(move) {
    if (state && isHumanTurn()) {
      resetSwipe();
      void runTurns(match.signal, move);
    }
  }

  function toggleCard(cardId) {
    if (selected.has(cardId)) {
      selected.delete(cardId);
    } else {
      let best;
      if (autoCombo && selected.size === 0 && climbingGames.has(game.id) && state.trick?.combo.cards.length > 1) {
        for (const move of validMoves) {
          if (!move.combo || move.cardIds.length < 2 || !move.cardIds.includes(cardId)) continue;
          if (!best || move.cardIds.length < best.cardIds.length ||
            (move.cardIds.length === best.cardIds.length && compareCards(move.combo.top, best.combo.top) < 0)) best = move;
        }
      }
      for (const id of best?.cardIds ?? [cardId]) selected.add(id);
    }
    renderSelection();
  }

  elements.sortButton.addEventListener('click', () => {
    if (!state || !isHumanTurn()) return;
    sortMode = (sortMode + 1) % sortModes.length;
    writePreference(sortPreference(), String(sortMode));
    renderHand();
    renderSelection();
    clearTimeout(sortToastTimer);
    elements.sortToast.textContent = sortModes[sortMode];
    sortToastTimer = setTimeout(() => { elements.sortToast.textContent = ''; }, 1400);
  });

  document.addEventListener('keydown', (event) => {
    if (!state || root.hidden || phase || event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]') ||
      event.target.isContentEditable || event.target.closest?.('input, textarea, select, [role="textbox"]')) return;

    if (event.key === 'Enter' && state.result && !elements.replay.hidden) {
      event.preventDefault();
      const revealing = root.getAnimations?.({ subtree: true }).some((animation) =>
        animation.animationName === 'flip-card' && (animation.pending || animation.playState === 'running'));
      if (!event.repeat && !revealing) elements.replay.click();
      return;
    }
    if (!isHumanTurn()) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (![' ', 'Escape', 's', 'h'].includes(key)) return;
    event.preventDefault();
    if (event.repeat) return;

    const arranging = game.tableLayout === 'mau-binh';
    if (key === 's') {
      if (!arranging) elements.sortButton.click();
    } else if (key === 'h') {
      if (arranging) elements.mauBinh.querySelector('[data-binh-hint]').click();
      else elements.hintButton.click();
    } else if (key === ' ') {
      const primary = arranging ? elements.mauBinh.querySelector('[data-binh-submit]') :
        elements.actions.querySelector('[aria-keyshortcuts="Space"]');
      primary?.click();
    } else if (arranging) {
      mauBinhTable.clearSelection();
    } else if (selected.size) {
      resetSwipe();
      selected.clear();
      renderSelection();
    } else {
      elements.actions.querySelector('[aria-keyshortcuts="Escape"]')?.click();
    }
  });

  elements.hintButton.addEventListener('click', () => {
    if (!state || !isHumanTurn()) return;
    clearTimeout(sortToastTimer);
    elements.sortToast.textContent = '';
    try {
      const hint = game.getHint(state);
      const move = hint?.move && validMoves.find(({ id }) => id === hint.move.id);
      hinted = new Set(move?.cardIds ?? []);
      hintMoveId = move?.id;
      hintedTarget = move?.targetId;
      if (hintedTarget !== undefined) selectedTarget = hintedTarget;
      elements.hintText.textContent = move && hint.explanation ? tableText(hint.explanation) : 'Chưa có gợi ý cho lượt này.';
      renderSelection();
    } catch {
      hinted.clear();
      hintMoveId = undefined;
      hintedTarget = undefined;
      elements.hintText.textContent = 'Chưa thể xem gợi ý cho lượt này.';
      renderSelection();
    }
  });

  function stop() {
    resetSwipe();
    clearTimeout(sortToastTimer);
    elements.sortToast.textContent = '';
    match?.abort();
    game = undefined;
    state = undefined;
    phase = undefined;
    roundBreak = undefined;
    tableHistory = [];
    seatActions = new Map();
    validMoves = [];
    orderedHand = [];
    actionButtons.clear();
    selected.clear();
    hinted.clear();
    hintMoveId = undefined;
    selectedTarget = undefined;
    hintedTarget = undefined;
    mauBinhTable.reset();
    elements.hintText.textContent = '';
  }

  function start(nextGame, options) {
    stop();
    game = nextGame;
    const savedSort = Number(readPreference(sortPreference()));
    sortMode = Object.hasOwn(sortModes, savedSort) ? savedSort : 0;
    startingChips = options.chips ?? 1000;
    match = new AbortController();
    reportedResult = false;
    try {
      state = game.createInitialState(options);
      if (!Object.hasOwn(seatPositions, state.players.length - 1)) {
        throw new RangeError('Bàn cần từ 2 đến 6 người chơi.');
      }
      if (animator.canAnimate('deal')) {
        phase = 'dealing';
        render();
        void runTurns(match.signal);
      } else if (state.result || state.currentPlayerIndex === 0) render();
      else void runTurns(match.signal);
    } catch {
      showError();
    }
  }

  return {
    start,
    stop,
    setSpeed(milliseconds) { speed = milliseconds; },
    setEffectsEnabled(enabled) {
      root.classList.toggle('table-effects-disabled', !enabled);
      animator.setEnabled(enabled);
    },
  };
}
