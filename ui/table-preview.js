import { createDeck, getCardLabel } from '../core/deck.js';

const previewCards = ['2-spades', '5-diamonds', '7-clubs', '10-hearts', 'Q-spades', 'K-diamonds', 'A-hearts'];

export const tablePreview = {
  name: 'Bàn chơi mẫu',
  playerCount: [4, 5, 6],
  createInitialState({ playerCount }) {
    const deck = createDeck();
    const hand = previewCards.map((id) => deck.find((card) => card.id === id));
    return {
      players: [{ name: 'Bạn', hand }, ...Array.from({ length: playerCount - 1 }, (_, index) => ({
        name: `Bot ${index + 1}`, cardCount: 7,
      }))],
      currentPlayerIndex: 0,
      tableCards: [],
      log: ['Bàn mẫu đã sẵn sàng. Hãy chọn một lá bài.'],
    };
  },
  getValidMoves(state) {
    return state.players[0].hand.map(({ id }) => ({ id, label: 'Đánh bài', cardIds: [id] }));
  },
  applyMove(state, move) {
    const player = state.players[0];
    const card = player.hand.find(({ id }) => id === move.id);
    const hand = player.hand.filter(({ id }) => id !== move.id);
    return {
      ...state,
      players: [{ ...player, hand }, ...state.players.slice(1)],
      tableCards: [card],
      log: [...state.log, `Bạn đánh ${getCardLabel(card)}.`],
      result: hand.length === 0 ? { message: 'Bạn đã đánh hết bài trên bàn mẫu.' } : undefined,
    };
  },
  getHint(state) {
    const move = this.getValidMoves(state)[0];
    return move ? { move, explanation: 'Lá ở đầu tay bài là lựa chọn dễ tìm để thử thao tác đánh một lá.' } : null;
  },
};

export const previewTutorial = {
  objective: 'Làm quen với cách chọn bài, xem gợi ý và dùng nút đánh bài.',
  dealing: 'Bạn có sẵn bảy lá bài ngửa. Các ghế bot minh họa vị trí người chơi.',
  ranking: 'Bạn có thể chọn bất kỳ lá nào còn trên tay.',
  specialRules: 'Mỗi lần đánh một lá. Chọn “Ván mới” để chia lại bài mẫu.',
  tips: 'Bấm “Gợi ý nước đi” để xem lá bài được viền vàng và lý do đề xuất.',
};
