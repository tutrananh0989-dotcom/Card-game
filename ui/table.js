import { getCardLabel } from '../core/deck.js';
import { renderCard } from './card-renderer.js';

const seatPositions = {
  3: ['left', 'top', 'right'],
  4: ['left', 'upper-left', 'upper-right', 'right'],
  5: ['left', 'upper-left', 'top', 'upper-right', 'right'],
};

const cardBack = renderCard(null, { faceDown: true, decorative: true });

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
  const selected = new Set();
  const actionButtons = new Map();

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
      const count = player.hand?.length ?? player.cardCount ?? 0;
      const cards = document.createElement('span');
      cards.className = 'seat-cards';
      if (count > 0) cards.innerHTML = cardBack;
      const countLabel = document.createElement('span');
      countLabel.textContent = `${count} lá`;
      cards.append(countLabel);
      seat.append(name, cards);
      return seat;
    }));
  }

  function renderHand() {
    const hand = state.players[0].hand;
    const canSelect = !state.result && state.currentPlayerIndex === 0;
    elements.hand.replaceChildren(...hand.map((card) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hand-card';
      button.dataset.cardId = card.id;
      button.setAttribute('aria-label', getCardLabel(card));
      button.disabled = !canSelect;
      return button;
    }));
    elements.handCount.textContent = `${hand.length} lá`;
    elements.handEmpty.hidden = hand.length > 0;
  }

  function matchesSelection(move) {
    const ids = move.cardIds ?? [];
    return ids.length === selected.size && ids.every((id) => selected.has(id));
  }

  function renderSelection() {
    state.players[0].hand.forEach((card, index) => {
      const button = elements.hand.children[index];
      const isSelected = selected.has(card.id);
      const isHinted = hinted.has(card.id);
      button.classList.toggle('is-selected', isSelected);
      button.classList.toggle('is-hinted', isHinted);
      button.setAttribute('aria-pressed', String(isSelected));
      button.setAttribute('aria-label', `${getCardLabel(card)}${isHinted ? ', lá bài được gợi ý' : ''}`);
      button.innerHTML = renderCard(card, {
        selected: isSelected, hint: isHinted, disabled: button.disabled, decorative: true,
      });
    });

    for (const [label, button] of actionButtons) {
      button.disabled = !validMoves.some((move) => move.label === label && matchesSelection(move));
    }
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

  function render() {
    validMoves = state.currentPlayerIndex === 0 && !state.result ? game.getValidMoves(state) : [];
    elements.turn.textContent = state.result?.message ?? (state.result ? 'Ván bài đã kết thúc.' :
      state.currentPlayerIndex === 0 ? 'Đến lượt bạn' : `Đến lượt ${state.players[state.currentPlayerIndex].name}`);
    elements.turn.classList.toggle('is-your-turn', !state.result && state.currentPlayerIndex === 0);

    const tableCards = state.tableCards ?? [];
    elements.pile.innerHTML = tableCards.map((card) => renderCard(card)).join('');
    elements.pileEmpty.hidden = tableCards.length > 0;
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

    if (state.result && !reportedResult) {
      reportedResult = true;
      onResult(game, state.result);
    } else if (!state.result && state.currentPlayerIndex !== 0) {
      botTimer = setTimeout(playBot, 650);
    }
  }

  function showError() {
    stop();
    elements.turn.textContent = 'Có lỗi khi chạy ván bài. Hãy thử mở ván mới.';
    elements.turn.classList.remove('is-your-turn');
    elements.seats.replaceChildren();
    elements.pile.replaceChildren();
    elements.pileEmpty.hidden = true;
    elements.log.replaceChildren();
    elements.logEmpty.hidden = false;
    elements.hand.replaceChildren();
    elements.handCount.textContent = '';
    elements.handEmpty.hidden = true;
    renderActions();
  }

  function applyMove(move) {
    try {
      state = game.applyMove(state, move);
      selected.clear();
      hinted.clear();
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
      if (legal) applyMove(legal);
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
      elements.hintText.textContent = move && hint.explanation ? hint.explanation : 'Chưa có gợi ý cho lượt này.';
      renderSelection();
    } catch {
      hinted.clear();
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
    elements.hintText.textContent = '';
  }

  function start(nextGame, options) {
    stop();
    game = nextGame;
    reportedResult = false;
    try {
      state = game.createInitialState(options);
      if (!Object.hasOwn(seatPositions, state.players.length - 1)) {
        throw new RangeError('Bàn cần từ 4 đến 6 người chơi.');
      }
      render();
    } catch {
      showError();
    }
  }

  return { start, stop };
}
