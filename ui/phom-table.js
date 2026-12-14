import { renderCard } from './card-renderer.js';

const phaseLabels = {
  acquire: 'Ăn bài hoặc bốc nọc', discard: 'Đánh một lá rác', lay: 'Hạ phỏm trước khi đánh chốt',
  send: 'Gửi bài nếu có thể, rồi đánh chốt', finished: 'Ván đã kết thúc',
};

export function renderPhomTable(root, state) {
  const summary = document.createElement('p');
  summary.className = 'phom-stage';
  summary.textContent = `${phaseLabels[state.phase]} · Nọc còn ${state.stock.length} lá`;
  const last = state.discards.at(-1);
  const discard = document.createElement('div');
  discard.className = 'phom-last';
  if (last) {
    const label = document.createElement('span');
    label.textContent = `Lá cuối · ${state.players[last.from].name}${last.turn === 4 ? ' · Chốt' : ''}`;
    const face = document.createElement('div');
    face.innerHTML = renderCard(last.card);
    discard.append(label, face);
  }

  const visible = document.createElement('ul');
  visible.className = 'phom-revealed';
  visible.setAttribute('aria-label', 'Các phỏm đã hạ');
  state.players.forEach((player) => {
    if (!player.laid) return;
    const seat = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = player.phoms.length ? player.name : `${player.name} · Móm`;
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
