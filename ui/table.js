import { getCardLabel } from '../core/deck.js';
import { renderCard } from './card-renderer.js';
import { createTanTable } from './tan-table.js';
import { createMauBinhTable } from './mau-binh-table.js';
import { renderPhomTable } from './phom-table.js';

const seatPositions = {
  1: ['top'],
  2: ['upper-left', 'upper-right'],
  3: ['left', 'top', 'right'],
  4: ['left', 'upper-left', 'upper-right', 'right'],
  5: ['left', 'upper-left', 'top', 'upper-right', 'right'],
};

const cardBack = renderCard(null, { faceDown: true, decorative: true });

function showCard(card, { flip = false, delay = 0, ...options } = {}) {
  const face = renderCard(card, options);
  if (!flip) return face;
  return `<span class="flipping-card" style="--flip-delay:${delay}ms">
    <span class="flip-front">${face}</span><span class="flip-back" aria-hidden="true">${cardBack}</span>
  </span>`;
}

export function createTable(root, { onResult }) {
  const elements = Object.fromEntries(Array.from(root.querySelectorAll('[data-table]'), (element) =>
    [element.dataset.table, element],
  ));
  let game;
  let state;
  let botTimer;
  let reportedResult = false;
  let validMoves = [];
  let hinted = new Set();
  let hintMoveId;
  let selectedTarget;
  let hintedTarget;
  const selected = new Set();
  const actionButtons = new Map();
  const mauBinhTable = createMauBinhTable(elements.mauBinh, {
    submit: applyMove,
    hint: () => game.getHint(state),
  });
  const tanTable = createTanTable(elements.tan, (targetId) => {
    selectedTarget = targetId;
    renderSelection();
  });

  function renderSeats() {
    const opponents = state.players.slice(1);
    elements.seats.replaceChildren(...opponents.map((player, index) => {
      const seat = document.createElement('li');
      seat.className = `table-seat seat--${seatPositions[opponents.length][index]}`;
      const active = !state.result && state.currentPlayerIndex === index + 1;
      seat.classList.toggle('is-active', active);
      if (active) seat.setAttribute('aria-current', 'true');
      const name = document.createElement('span');
      name.textContent = player.name;
      seat.append(name);
      if (player.roleLabel) {
        const role = document.createElement('span');
        role.className = 'seat-role';
        role.textContent = player.roleLabel;
        seat.append(role);
      }
      const count = player.hand?.length ?? player.cardCount ?? 0;
      const cards = document.createElement('span');
      cards.className = 'seat-cards';
      if (player.revealed && player.hand?.length) {
        cards.classList.add('seat-cards--revealed');
        cards.innerHTML = player.hand.map((card, cardIndex) => showCard(card, {
          flip: state.result?.reveal, delay: (index + cardIndex) * 85,
        })).join('');
        const score = document.createElement('span');
        score.className = 'seat-score';
        score.textContent = player.scoreLabel ?? '';
        seat.append(cards, score);
      } else if (player.publicCards?.length) {
        cards.classList.add('seat-cards--revealed');
        cards.innerHTML = cardBack + player.publicCards.map((card) => renderCard(card)).join('');
        const hidden = document.createElement('span');
        hidden.textContent = '1 lá úp';
        cards.prepend(hidden);
        seat.append(cards);
      } else {
        if (count > 0) cards.innerHTML = cardBack;
        const countLabel = document.createElement('span');
        countLabel.textContent = `${count} lá`;
        cards.append(countLabel);
        seat.append(cards);
      }
      return seat;
    }));
  }

  function renderHand() {
    const player = state.players[0];
    const { hand } = player;
    const canSelect = !player.faceDown && validMoves.some((move) => move.cardIds?.length);
    elements.hand.replaceChildren(...hand.map((card) => {
      const item = document.createElement(canSelect ? 'button' : 'span');
      item.className = 'hand-card';
      if (canSelect) {
        item.type = 'button';
        item.dataset.cardId = card.id;
      }
      return item;
    }));
    elements.handCount.textContent = `${hand.length} lá`;
    elements.handStatus.textContent = player.scoreLabel ?? '';
    elements.playerRole.textContent = player.roleLabel ? `Bạn · ${player.roleLabel}` : 'Bạn';
    elements.handEmpty.hidden = hand.length > 0;
  }

  function matchesSelection(move) {
    const ids = move.cardIds ?? [];
    return (move.targetId === undefined || move.targetId === selectedTarget) &&
      ids.length === selected.size && ids.every((id) => selected.has(id));
  }

  function renderSelection() {
    const player = state.players[0];
    player.hand.forEach((card, index) => {
      const item = elements.hand.children[index];
      const selectable = item.tagName === 'BUTTON';
      const isSelected = selected.has(card.id);
      const isHinted = hinted.has(card.id);
      const isLocked = player.lockedCardIds?.includes(card.id);
      item.classList.toggle('is-selected', isSelected);
      item.classList.toggle('is-hinted', isHinted);
      if (selectable) {
        item.setAttribute('aria-pressed', String(isSelected));
        item.setAttribute('aria-label', `${getCardLabel(card)}${isLocked ? ', lá đã ăn' : ''}${isHinted ? ', lá bài được gợi ý' : ''}`);
      }
      item.innerHTML = showCard(card, {
        faceDown: player.faceDown, selected: isSelected, hint: isHinted, decorative: selectable,
        flip: state.result?.reveal, delay: index * 85,
      });
      if (isLocked) {
        const badge = document.createElement('span');
        badge.className = 'phom-locked';
        badge.textContent = 'Đã ăn';
        if (selectable) badge.setAttribute('aria-hidden', 'true');
        item.append(badge);
      }
    });

    for (const [label, button] of actionButtons) {
      button.disabled = !validMoves.some((move) => move.label === label && matchesSelection(move));
      button.classList.toggle('is-hinted', validMoves.some((move) => move.id === hintMoveId && move.label === label));
    }
    if (game.tableLayout === 'tan') tanTable.markTargets(selectedTarget, hintedTarget);
  }

  function renderActions() {
    actionButtons.clear();
    for (const { label } of validMoves) {
      if (actionButtons.has(label)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button--gold';
      button.textContent = label;
      button.addEventListener('click', () => {
        const move = validMoves.find((candidate) => candidate.label === label && matchesSelection(candidate));
        if (move) applyMove(move);
      });
      actionButtons.set(label, button);
    }
    elements.actions.replaceChildren(...actionButtons.values());
    elements.hintButton.disabled = validMoves.length === 0;
  }

  function renderStandard() {
    validMoves = state.currentPlayerIndex === 0 && !state.result ? game.getValidMoves(state) : [];
    elements.turn.textContent = state.result?.message ?? (state.result ? 'Ván bài đã kết thúc.' :
      state.currentPlayerIndex === 0 ? 'Đến lượt bạn' : `Đến lượt ${state.players[state.currentPlayerIndex].name}`);
    elements.turn.classList.toggle('is-your-turn', !state.result && state.currentPlayerIndex === 0);

    const tableCards = state.tableCards ?? [];
    const usesTanLayout = game.tableLayout === 'tan';
    const usesPhomLayout = game.tableLayout === 'phom';
    elements.tan.hidden = !usesTanLayout;
    elements.phom.hidden = !usesPhomLayout;
    if (usesPhomLayout) renderPhomTable(elements.phom, state);
    if (usesTanLayout) {
      const targets = new Set(validMoves.flatMap(({ targetId }) => targetId === undefined ? [] : [targetId]));
      selectedTarget = targets.size === 1 ? targets.values().next().value : undefined;
      tanTable.render(state, targets);
    }
    elements.pile.innerHTML = tableCards.map((card) => renderCard(card, { faceDown: card === null })).join('');
    elements.pileEmpty.textContent = state.tableNote ?? 'Chưa có lá bài nào trên bàn';
    elements.pileEmpty.hidden = usesTanLayout || usesPhomLayout || (tableCards.length > 0 && !state.tableNote) ||
      Boolean(state.result && state.tableNote);
    elements.log.replaceChildren(...(state.log ?? []).slice(-5).reverse().map((message) => {
      const entry = document.createElement('li');
      entry.textContent = message;
      return entry;
    }));
    elements.logEmpty.hidden = elements.log.childElementCount > 0;
    renderSeats();
    renderHand();
    renderActions();
    renderSelection();
  }

  function render() {
    const arranging = game.tableLayout === 'mau-binh';
    elements.standardLayout.hidden = arranging;
    elements.standardHand.hidden = arranging;
    elements.mauBinh.hidden = !arranging;
    if (arranging) mauBinhTable.render(state);
    else renderStandard();

    if (state.result && !reportedResult) {
      reportedResult = true;
      onResult(game, state.result);
    } else if (!state.result && state.currentPlayerIndex !== 0) {
      botTimer = setTimeout(playBot, 650);
    }
  }

  function showError() {
    stop();
    elements.standardLayout.hidden = false;
    elements.standardHand.hidden = false;
    elements.mauBinh.hidden = true;
    elements.turn.textContent = 'Có lỗi khi chạy ván bài. Hãy thử mở ván mới.';
    elements.turn.classList.remove('is-your-turn');
    elements.seats.replaceChildren();
    elements.pile.replaceChildren();
    elements.tan.hidden = true;
    elements.tan.replaceChildren();
    elements.phom.hidden = true;
    elements.phom.replaceChildren();
    elements.pileEmpty.hidden = true;
    elements.log.replaceChildren();
    elements.logEmpty.hidden = false;
    elements.hand.replaceChildren();
    elements.handCount.textContent = '';
    elements.handStatus.textContent = '';
    elements.playerRole.textContent = 'Bạn';
    elements.handEmpty.hidden = true;
    renderActions();
  }

  function applyMove(move) {
    try {
      state = game.applyMove(state, move);
      selected.clear();
      hinted.clear();
      hintMoveId = undefined;
      hintedTarget = undefined;
      elements.hintText.textContent = '';
      render();
    } catch {
      showError();
    }
  }

  function playBot() {
    try {
      const choice = game.getBotMove(state);
      const legal = choice && game.getValidMoves(state).find(({ id }) => id === choice.id);
      if (legal) applyMove(choice);
      else showError();
    } catch {
      showError();
    }
  }

  elements.hand.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-card-id]');
    if (!state || !button || button.disabled) return;
    const { cardId } = button.dataset;
    if (selected.has(cardId)) selected.delete(cardId);
    else selected.add(cardId);
    renderSelection();
  });

  elements.hintButton.addEventListener('click', () => {
    try {
      const hint = game.getHint(state);
      const move = hint?.move && validMoves.find(({ id }) => id === hint.move.id);
      hinted = new Set(move?.cardIds ?? []);
      hintMoveId = move?.id;
      hintedTarget = move?.targetId;
      if (hintedTarget !== undefined) selectedTarget = hintedTarget;
      elements.hintText.textContent = move && hint.explanation ? hint.explanation : 'Chưa có gợi ý cho lượt này.';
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
    clearTimeout(botTimer);
    game = undefined;
    state = undefined;
    validMoves = [];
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
    reportedResult = false;
    try {
      state = game.createInitialState(options);
      if (!Object.hasOwn(seatPositions, state.players.length - 1)) {
        throw new RangeError('Bàn cần từ 2 đến 6 người chơi.');
      }
      render();
    } catch {
      showError();
    }
  }

  return { start, stop };
}
