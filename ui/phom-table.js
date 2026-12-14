import { suitOrder } from '../core/climbing-helpers.js';
import { getCardLabel, getRankValue } from '../core/deck.js';
import { renderCard } from './card-renderer.js';
import { renderPileHistory } from './pile-history.js';
import { tableText } from './table-copy.js';

const phaseLabels = {
  acquire: 'Ăn bài hoặc bốc nọc', discard: 'Đánh một lá rác', lay: 'Hạ phỏm trước khi đánh chốt',
  send: 'Gửi bài nếu có thể, rồi đánh chốt', finished: 'Ván đã kết thúc',
};

export function renderPhomTable(root, state) {
  const summary = document.createElement('p');
  summary.className = 'phom-stage';
  summary.textContent = `${phaseLabels[state.phase]} · Nọc còn ${state.stock.length} lá`;
  const discard = document.createElement('div');
  discard.className = 'table-pile phom-discards';
  discard.setAttribute('aria-label', 'Các lá rác trên bàn');
  discard.append(...renderPileHistory(state.discards.map(({ card, from, turn }) => ({
    cards: [card],
    angle: (getRankValue(card.rank) * 4 + suitOrder[card.suit]) % 15 - 7,
    caption: `${tableText(state.players[from].name)} vừa đánh ${turn === 4 ? 'chốt' : 'rác'} · ${getCardLabel(card)}`,
  }))));

  const visible = document.createElement('ul');
  visible.className = 'phom-revealed';
  visible.setAttribute('aria-label', 'Các phỏm đã hạ');
  state.players.forEach((player) => {
    if (!player.laid) return;
    const seat = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = tableText(player.phoms.length ? player.name : `${player.name} · Móm`);
    seat.append(title);
    player.phoms.forEach((phom, index) => {
      const row = document.createElement('div');
      row.className = 'phom-revealed-row';
      const label = document.createElement('span');
      label.textContent = `Phỏm ${index + 1}`;
      const cards = document.createElement('div');
      cards.className = 'phom-revealed-cards';
      cards.innerHTML = phom.map((card) => renderCard(card)).join('');
      row.append(label, cards);
      seat.append(row);
    });
    visible.append(seat);
  });
  root.replaceChildren(summary, discard, visible);
}
