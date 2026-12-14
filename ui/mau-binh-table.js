import { getCardLabel } from '../core/deck.js';
import { chiNames, evaluateLayout } from '../games/mau-binh/engine.js';
import { renderCard } from './card-renderer.js';
import { tableText } from './table-copy.js';

export function createMauBinhTable(root, { submit, hint }) {
  const content = root.querySelector('.binh-content');
  const rows = root.querySelector('.binh-rows');
  const notice = root.querySelector('.binh-notice');
  const advice = root.querySelector('.binh-advice');
  const results = root.querySelector('.binh-results');
  const hintButton = root.querySelector('[data-binh-hint]');
  const submitButton = root.querySelector('[data-binh-submit]');
  const submitLabel = root.querySelector('[data-binh-submit-label]');
  let state;
  let hand;
  let layout;
  let selection;
  let canAct;
  let explanation = '';

  const editing = () => canAct && !state.players[0].layout;
  const signed = (value) => value > 0 ? '+' + value : String(value);

  function renderResults() {
    results.replaceChildren();
    if (!state.result) return;
    const heading = document.createElement('h2');
    heading.textContent = 'Kết quả so chi';
    results.append(heading);
    for (const match of state.result.comparisons.filter(({ first }) => first === 0)) {
      const opponent = state.players[match.second];
      const section = document.createElement('section');
      section.className = 'binh-opponent';
      const title = document.createElement('h3');
      title.textContent = `${tableText(opponent.name)} · ${signed(match.points)} chi cho bạn`;
      const rule = document.createElement('p');
      rule.textContent = tableText(match.reason);
      section.append(title, rule);
      opponent.layout.forEach((chi, index) => {
        const line = document.createElement('div');
        line.className = 'binh-opponent-chi';
        const caption = document.createElement('span');
        caption.textContent = `${chiNames[index]} · ${opponent.evaluation.hands[index].name}${match.chis ? ` · ${signed(match.chis[index])}` : ''}`;
        const cards = document.createElement('div');
        cards.className = 'binh-mini-cards';
        cards.innerHTML = chi.map((card) => renderCard(card)).join('');
        line.append(caption, cards);
        section.append(line);
      });
      results.append(section);
    }
  }

  function draw() {
    const evaluation = evaluateLayout(layout);
    const active = editing();
    const warning = evaluation.foul ? 'Binh lủng. Chi cuối phải mạnh bằng hoặc hơn chi giữa, và chi giữa phải mạnh bằng hoặc hơn chi đầu.' :
      evaluation.special ? `Tới trắng · ${evaluation.special.name}` : 'Thứ tự ba chi hợp lệ.';
    notice.classList.toggle('is-foul', evaluation.foul);
    notice.textContent = warning;
    advice.textContent = active ? explanation || 'Kéo một lá lên lá khác, hoặc bấm lần lượt hai lá để đổi chỗ.' :
      state.result ? '' : 'Đã chốt bài. Đang đợi các đối thủ xếp xong.';
    hintButton.disabled = !active;
    submitButton.disabled = !active;
    submitLabel.textContent = active && evaluation.foul ? 'Chốt bài lủng' : 'Chốt bài';
    rows.replaceChildren(...layout.map((chi, index) => {
      const row = document.createElement('section');
      row.className = 'binh-row';
      const heading = document.createElement('h3');
      const label = document.createElement('span');
      label.textContent = chiNames[index];
      const rank = document.createElement('span');
      rank.textContent = evaluation.hands[index].name;
      heading.append(label, rank);
      const cards = document.createElement('div');
      cards.className = 'binh-cards';
      for (const card of chi) {
        const item = document.createElement(active ? 'button' : 'span');
        if (active) {
          item.type = 'button';
          item.draggable = true;
          item.dataset.binhCard = card.id;
          item.setAttribute('aria-pressed', String(selection === card.id));
          item.setAttribute('aria-label', `${getCardLabel(card)}, ${chiNames[index]}`);
        }
        item.className = 'binh-card';
        item.innerHTML = renderCard(card, { selected: selection === card.id, decorative: active });
        cards.append(item);
      }
      row.append(heading, cards);
      return row;
    }));
    renderResults();
  }

  function focusCard(id) {
    rows.querySelector(`[data-binh-card="${id}"]`)?.focus({ preventScroll: true });
  }

  function swap(from, to) {
    if (!editing() || !hand.some(({ id }) => id === from) || !hand.some(({ id }) => id === to) || from === to) return;
    const byId = new Map(hand.map((card) => [card.id, card]));
    layout = layout.map((chi) => chi.map((card) => card.id === from ? byId.get(to) : card.id === to ? byId.get(from) : card));
    selection = undefined;
    explanation = '';
    draw();
    focusCard(from);
  }

  rows.addEventListener('click', (event) => {
    const card = event.target.closest('[data-binh-card]')?.dataset.binhCard;
    if (!card || !editing()) return;
    if (selection && card !== selection) swap(selection, card);
    else {
      selection = selection === card ? undefined : card;
      draw();
      focusCard(card);
    }
  });
  rows.addEventListener('dragstart', (event) => {
    const card = event.target.closest('[data-binh-card]')?.dataset.binhCard;
    if (card && editing()) {
      event.dataTransfer.setData('text/plain', card);
      event.dataTransfer.effectAllowed = 'move';
    }
  });
  rows.addEventListener('dragover', (event) => {
    if (editing() && event.target.closest('[data-binh-card]')) event.preventDefault();
  });
  rows.addEventListener('drop', (event) => {
    const card = event.target.closest('[data-binh-card]')?.dataset.binhCard;
    if (!card || !editing()) return;
    event.preventDefault();
    swap(event.dataTransfer.getData('text/plain'), card);
  });
  hintButton.addEventListener('click', () => {
    if (!editing()) return;
    const suggestion = hint();
    if (!suggestion) return;
    const byId = new Map(hand.map((card) => [card.id, card]));
    layout = suggestion.move.layout.map((chi) => chi.map((id) => byId.get(id)));
    selection = undefined;
    explanation = tableText(suggestion.explanation);
    draw();
  });
  submitButton.addEventListener('click', () => {
    if (editing()) submit({ id: 'arrange', layout: layout.map((chi) => chi.map(({ id }) => id)) });
  });

  return {
    clearSelection() {
      if (!selection || !editing()) return;
      const card = selection;
      selection = undefined;
      draw();
      focusCard(card);
    },
    render(next, interactive) {
      const showResults = !state?.result && next.result;
      state = next;
      canAct = interactive;
      const player = state.players[0];
      if (player.hand !== hand) {
        hand = player.hand;
        layout = [hand.slice(0, 3), hand.slice(3, 8), hand.slice(8)];
      }
      if (player.layout) {
        layout = player.layout;
        selection = undefined;
      }
      draw();
      if (showResults) content.scrollTop = results.offsetTop;
    },
    reset() {
      state = undefined;
      canAct = false;
      hand = undefined;
      layout = undefined;
      selection = undefined;
      explanation = '';
      content.scrollTop = 0;
    },
  };
}
