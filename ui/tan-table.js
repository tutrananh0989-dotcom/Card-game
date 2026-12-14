import { getCardLabel, SUITS } from '../core/deck.js';
import { renderCard } from './card-renderer.js';
import { tableText } from './table-copy.js';

export function createTanTable(root, onSelectTarget) {
  root.addEventListener('click', (event) => {
    const target = event.target.closest('button[data-target-id]');
    if (target) onSelectTarget(target.dataset.targetId);
  });

  function render(state, legalTargets) {
    const { bout, deck, trumpSuit } = state;
    const header = document.createElement('div');
    header.className = 'tan-hud';
    const face = deck.at(-1);
    if (face) {
      const indicator = document.createElement('div');
      indicator.className = 'tan-trump-card';
      indicator.innerHTML = renderCard(face);
      header.append(indicator);
    }
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `Chất chủ: ${SUITS[trumpSuit].label}`;
    const stock = document.createElement('span');
    stock.textContent = deck.length > 0 ? `Nọc còn ${deck.length} lá` : 'Hết nọc';
    info.append(title, stock);
    header.append(info);

    const status = document.createElement('p');
    status.className = 'tan-bout-status';
    if (bout) {
      status.textContent = tableText(`${state.players[bout.attacker].name} tấn ${state.players[bout.defender].name} · ${bout.pairs.length}/${bout.limit} lá tấn`);
    }
    const instruction = document.createElement('p');
    instruction.className = 'tan-bout-status';
    instruction.textContent = 'Chọn lá tấn trên bàn rồi chọn lá đỡ trên tay.';
    instruction.hidden = legalTargets.size < 2;

    const board = document.createElement('ol');
    board.className = 'tan-pairs';
    board.setAttribute('aria-label', 'Các cặp bài tấn và bài đỡ');
    for (const { attack, defense } of bout?.pairs ?? []) {
      const pair = document.createElement('li');
      pair.className = 'tan-pair';
      const selectable = legalTargets.has(attack.id);
      const target = document.createElement(selectable ? 'button' : 'div');
      target.className = 'tan-card-slot';
      if (selectable) {
        target.type = 'button';
        target.dataset.targetId = attack.id;
        target.setAttribute('aria-label', `Chọn đỡ lá ${getCardLabel(attack)}`);
      }
      target.innerHTML = `<span>Tấn</span>${renderCard(attack, { decorative: selectable })}`;

      const cover = document.createElement('div');
      cover.className = 'tan-card-slot';
      cover.innerHTML = defense ? `<span>Đỡ</span>${renderCard(defense)}` : '<span>Đỡ</span><span class="tan-empty-card" aria-label="Chưa đỡ">·</span>';
      pair.append(target, cover);
      board.append(pair);
    }
    root.replaceChildren(header, status, board, instruction);
  }

  function markTargets(selected, hinted) {
    for (const target of root.querySelectorAll('button[data-target-id]')) {
      target.setAttribute('aria-pressed', String(target.dataset.targetId === selected));
      target.classList.toggle('is-hinted', target.dataset.targetId === hinted);
    }
  }

  return { render, markTargets };
}
