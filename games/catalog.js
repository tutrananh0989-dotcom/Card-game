export const catalog = [
  {
    name: 'Đánh chặn & Xả bài',
    suit: '♠',
    games: [
      { id: 'tien-len-mn', name: 'Tiến Lên Miền Nam' },
      { id: 'tien-len-mb', name: 'Tiến Lên Miền Bắc' },
      { id: 'sam-loc', name: 'Sâm lốc' },
      { id: 'tan', name: 'Bài Tấn' },
      { id: 'catte', name: 'Cát Tê (Sắt Tê)' },
    ],
  },
  {
    name: 'Ăn bài & Xếp bộ',
    suit: '♣',
    games: [
      { id: 'phom', name: 'Phỏm' },
      { id: 'mau-binh', name: 'Mậu binh' },
      { id: 'chan', name: 'Chắn' },
    ],
  },
  {
    name: 'So điểm trực tiếp',
    suit: '♦',
    games: [
      { id: 'ba-cay', name: 'Ba Cây miền Bắc', gameId: 'bai-cao', options: { mode: 'ba-cay' } },
      { id: 'bai-cao', name: 'Bài cào' },
      { id: 'xi-dach', name: 'Xì dách' },
    ],
  },
  {
    name: 'Tố cược & Chiến thuật',
    suit: '♥',
    games: [
      { id: 'lieng', name: 'Liêng' },
      { id: 'xi-to', name: 'Xì tố' },
      { id: 'poker', name: 'Poker' },
    ],
  },
];
