export const RANKS = Object.freeze(['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);

export const SUITS = Object.freeze({
  spades: Object.freeze({ label: 'Bích', color: 'black' }),
  clubs: Object.freeze({ label: 'Chuồn', color: 'black' }),
  diamonds: Object.freeze({ label: 'Rô', color: 'red' }),
  hearts: Object.freeze({ label: 'Cơ', color: 'red' }),
});

export function getCardId(rank, suit) {
  return `${rank}-${suit}`;
}

export function getCardLabel({ rank, suit }) {
  return `${rank} ${SUITS[suit].label}`;
}

export function getRankValue(rank) {
  const index = RANKS.indexOf(rank);
  return index === -1 ? undefined : index + 2;
}

export function createDeck() {
  return Object.keys(SUITS).flatMap((suit) =>
    RANKS.map((rank) => ({ id: getCardId(rank, suit), rank, suit })),
  );
}

export function shuffleDeck(deck, random = Math.random) {
  const shuffled = [...deck];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}
