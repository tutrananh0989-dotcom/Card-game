import { getCardId, getCardLabel, RANKS, SUITS } from '../core/deck.js';

const suitPaths = {
  spades: 'M12 1C9 5 1 10 1 15a5 5 0 0 0 9 3c-.2 2-1 3.5-2.5 5h9c-1.5-1.5-2.3-3-2.5-5a5 5 0 0 0 9-3C23 10 15 5 12 1Z',
  clubs: 'M12 1a5 5 0 0 0-4 8 5.5 5.5 0 1 0 2 9c-.2 2-1 3.5-2.5 5h9c-1.5-1.5-2.3-3-2.5-5a5.5 5.5 0 1 0 2-9 5 5 0 0 0-4-8Z',
  diamonds: 'M12 0 23 12 12 24 1 12Z',
  hearts: 'M12 22C9 19 1 13 1 7.5 1 1.5 8.5-.5 12 5c3.5-5.5 11-3.5 11 2.5C23 13 15 19 12 22Z',
};

const pipPositions = {
  2: [[50, 41], [50, 99]],
  3: [[50, 41], [50, 70], [50, 99]],
  4: [[32, 41], [68, 41], [32, 99], [68, 99]],
  5: [[32, 41], [68, 41], [50, 70], [32, 99], [68, 99]],
  6: [[32, 41], [68, 41], [32, 70], [68, 70], [32, 99], [68, 99]],
  7: [[32, 36], [68, 36], [50, 52], [32, 70], [68, 70], [32, 104], [68, 104]],
  8: [[32, 36], [68, 36], [50, 52], [32, 70], [68, 70], [50, 88], [32, 104], [68, 104]],
  9: [[32, 34], [68, 34], [32, 57], [68, 57], [50, 70], [32, 83], [68, 83], [32, 106], [68, 106]],
  10: [[32, 34], [68, 34], [50, 46], [32, 57], [68, 57], [32, 83], [68, 83], [50, 94], [32, 106], [68, 106]],
};

function pip(suit, x, y, size, inverted = false) {
  const turn = inverted ? ' rotate(180)' : '';
  return `<path d="${suitPaths[suit]}" transform="translate(${x} ${y})${turn} scale(${size / 24}) translate(-12 -12)"/>`;
}

function front({ rank, suit }) {
  const ink = SUITS[suit].color === 'red' ? '#b4223b' : '#182523';
  const corner = `<text x="14" y="21" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700">${rank}</text>${pip(suit, 14, 30, 10)}`;
  const positions = pipPositions[rank];
  let center;
  if (positions) {
    center = positions.map(([x, y]) => pip(suit, x, y, 16, y > 70)).join('');
  } else if (rank === 'A') {
    center = pip(suit, 50, 70, 43);
  } else {
    center = `<rect x="24" y="32" width="52" height="76" rx="8" fill="none" stroke="${ink}" stroke-opacity=".4"/>
      <path d="M50 36 72 70 50 104 28 70Z" fill="${ink}" opacity=".09"/>
      ${pip(suit, 50, 45, 9)}${pip(suit, 50, 95, 9, true)}
      <text x="50" y="82" font-family="Georgia, serif" font-weight="700" font-size="33" text-anchor="middle">${rank}</text>`;
  }
  return `<g fill="${ink}">${corner}${center}<g transform="rotate(180 50 70)">${corner}</g></g>`;
}

const backPattern = Array.from({ length: 9 }, (_, row) =>
  Array.from({ length: 6 }, (_, column) => {
    const x = 20 + column * 12;
    const y = 22 + row * 12;
    return `M${x} ${y - 6}l6 6-6 6-6-6Z`;
  }).join(''),
).join('');

const back = `<rect x="7" y="7" width="86" height="126" rx="8" fill="#174c42"/>
  <rect x="11" y="11" width="78" height="118" rx="6" fill="none" stroke="#dfc585" stroke-width="1.4"/>
  <path d="${backPattern}" stroke="#dfc585" stroke-opacity=".56" fill="none"/>
  <path d="M50 46 73 70 50 94 27 70Z" fill="#174c42" stroke="#dfc585" stroke-width="1.5"/>
  <g fill="#dfc585">${pip('spades', 50, 70, 22)}</g>`;

export function renderCard(card, { faceDown = false, selected = false, disabled = false, hint = false, decorative = false } = {}) {
  const identified = RANKS.includes(card?.rank) && Object.hasOwn(SUITS, card.suit);
  if (!faceDown && !identified) {
    throw new TypeError('Lá bài không hợp lệ.');
  }

  const label = faceDown ? 'Lá bài úp' : getCardLabel(card);
  const code = identified ? getCardId(card.rank, card.suit) : 'face-down';
  const accessibility = decorative ? 'aria-hidden="true"' : `role="img" aria-label="${label}"`;
  const border = selected || hint ? '#ffd16e' : '#c7bd9f';
  const glow = hint ? 'style="filter:drop-shadow(0 0 5px #ffc65b)"' : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" class="card-svg" data-card-id="${code}" viewBox="0 0 100 140" ${accessibility} focusable="false" opacity="${disabled ? 0.56 : 1}" ${glow}>
    <rect x="2" y="2" width="96" height="136" rx="9" fill="#fff9ea" stroke="${border}" stroke-width="${selected || hint ? 4 : 1.5}"/>
    ${faceDown ? back : front(card)}
  </svg>`;
}
