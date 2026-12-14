import { renderCard } from './card-renderer.js';

export function renderPileHistory(plays) {
  return plays.map(({ cards, caption, angle }, index) => {
    const layer = document.createElement('figure');
    const age = plays.length - 1 - index;
    layer.className = 'pile-play';
    const faces = document.createElement('div');
    faces.className = 'pile-faces';
    faces.innerHTML = cards.map((card) => renderCard(card, { faceDown: card === null, decorative: age > 0 })).join('');
    layer.append(faces);
    if (age > 0) {
      layer.classList.add('pile-play--older');
      layer.setAttribute('aria-hidden', 'true');
      layer.style.setProperty('--pile-angle', `${angle}deg`);
      layer.style.setProperty('--pile-x', `${(age % 2 ? -1 : 1) * (12 + Math.min(age, 6) * 6)}px`);
      layer.style.setProperty('--pile-y', `${-Math.min(age, 7) * 5}px`);
    } else {
      const label = document.createElement('figcaption');
      label.className = 'pile-nameplate';
      label.textContent = caption;
      layer.append(label);
    }
    return layer;
  });
}
