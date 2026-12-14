const botNames = ['Minh', 'Lan', 'Huy', 'Mai', 'An'];
const bettingStreets = {
  'Pre-flop': 'vòng bài tẩy',
  Flop: 'vòng ba lá chung',
  Turn: 'vòng lá chung thứ tư',
  River: 'vòng lá chung cuối',
};

export function tableText(text) {
  return text.replace(/\bBot ([1-5])\b/g, (_, seat) => botNames[Number(seat) - 1])
    .replace(/\b(Pre-flop|Flop|Turn|River)\b/g, (street) => bettingStreets[street])
    .replace(/^vòng/, 'Vòng');
}
