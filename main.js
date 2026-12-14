import { games } from './games/index.js';

const gameList = document.querySelector('#danh-sach');
const gameTemplate = document.querySelector('#mau-tro-choi');

for (const game of games) {
  const item = gameTemplate.content.cloneNode(true);
  item.querySelector('h3').textContent = game.name;
  item.querySelector('p').textContent = game.category;
  gameList.append(item);
}

if (games.length > 0) {
  document.querySelector('#danh-sach-trong').hidden = true;
  gameList.hidden = false;
}
