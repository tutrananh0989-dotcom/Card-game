import { createStatsTracker } from '../core/stats.js';
import { catalog } from '../games/catalog.js';
import { games } from '../games/index.js';
import { renderCard } from './card-renderer.js';
import { createTable } from './table.js';
import { tableText } from './table-copy.js';
import { previewTutorial, tablePreview } from './table-preview.js';

const byId = (id) => document.getElementById(id);
const registeredGames = new Map(games.map((game) => [game.id, game]));
const previousWinners = new Map();
const nextButtons = new Map();
const tutorialSections = [
  ['objective', 'Mục tiêu'],
  ['dealing', 'Chia bài'],
  ['ranking', 'Thứ tự mạnh yếu'],
  ['specialRules', 'Luật đặc biệt'],
  ['tips', 'Mẹo chơi'],
];

let storage;
try {
  storage = window.localStorage;
} catch {
  // Storage can be unavailable even before calling getItem or setItem.
}
const stats = createStatsTracker(storage);
const numbers = new Intl.NumberFormat('vi-VN');
const tableScreen = byId('ban-choi');
const seatSelect = byId('so-ghe');
const gameOptions = byId('tuy-chon-tro-choi');
const tutorial = byId('huong-dan');
const tutorialStatus = byId('trang-thai-huong-dan');
const tutorialContent = byId('noi-dung-huong-dan');
const tableDrawer = byId('ngan-ban');
const soundButton = byId('am-thanh');
const effectsButton = byId('tat-hieu-ung');
let activeGame;
let lobbyFocus;
let tutorialRequest;
let audio;

async function playCardSound(signal) {
  if (soundButton.getAttribute('aria-pressed') !== 'true') return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') await audio.resume();
    if (signal?.aborted || soundButton.getAttribute('aria-pressed') !== 'true' || tableScreen.hidden) return;
    const tap = audio.createOscillator();
    const volume = audio.createGain();
    const now = audio.currentTime;
    tap.type = 'triangle';
    tap.frequency.setValueAtTime(300, now);
    tap.frequency.exponentialRampToValueAtTime(90, now + 0.085);
    volume.gain.setValueAtTime(0.09, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    tap.connect(volume).connect(audio.destination);
    tap.start(now);
    tap.stop(now + 0.1);
  } catch {
    soundButton.setAttribute('aria-pressed', 'false');
  }
}

function updateBalance() {
  byId('so-du').textContent = `${numbers.format(stats.chips)} Xu`;
}

const table = createTable(tableScreen, {
  storage,
  onMove: playCardSound,
  onResult(game, result) {
    if (game === tablePreview) return;
    if (Number.isInteger(result.nextButtonIndex)) nextButtons.set(game.id, result.nextButtonIndex);
    if (Number.isInteger(result.winnerIndex)) previousWinners.set(game.id, result.winnerIndex);
    else if (result.winnerIndex === null) previousWinners.delete(game.id);
    stats.recordResult(game.id, result);
    updateBalance();
  },
});

function startMatch() {
  const options = Object.fromEntries(Array.from(gameOptions.querySelectorAll('select'), (select) =>
    [select.name, select.value],
  ));
  table.start(activeGame, {
    ...options, playerCount: Number(seatSelect.value), chips: stats.chips,
    previousWinnerIndex: previousWinners.get(activeGame.id),
    buttonIndex: nextButtons.get(activeGame.id),
  });
}

function openTable(game, opener, defaults = {}) {
  activeGame = game;
  lobbyFocus = opener;
  const counts = [game.playerCount].flat();
  seatSelect.replaceChildren(...counts.map((count) => new Option(`${count} ghế`, count)));
  seatSelect.value = String(game.defaultPlayerCount ?? counts[0]);
  gameOptions.replaceChildren(...(game.tableOptions ?? []).map(({ key, label, initial, choices }) => {
    const field = document.createElement('label');
    field.className = 'seat-picker';
    const select = document.createElement('select');
    select.name = key;
    select.replaceChildren(...choices.map(({ value, label: text }) => new Option(text, value)));
    select.value = defaults[key] ?? initial;
    field.append(label, select);
    return field;
  }));
  byId('chon-ghe').hidden = counts.length < 2;
  byId('ten-ban').textContent = game.name;
  byId('sanh').hidden = true;
  document.body.classList.add('at-table');
  tableScreen.hidden = false;
  startMatch();
  window.scrollTo(0, 0);
  byId('ten-ban').focus({ preventScroll: true });
}

function showLobby() {
  table.stop();
  if (tableDrawer.open) tableDrawer.close();
  activeGame = undefined;
  tableScreen.hidden = true;
  document.body.classList.remove('at-table');
  byId('sanh').hidden = false;
  (lobbyFocus ?? byId('tieu-de-sanh')).focus();
}

function renderCatalog() {
  const groups = document.createDocumentFragment();
  for (const category of catalog) {
    const group = byId('mau-nhom').content.cloneNode(true);
    group.querySelector('.group-suit').textContent = category.suit;
    group.querySelector('h3').textContent = category.name;
    const list = group.querySelector('ul');
    for (const planned of category.games) {
      const game = registeredGames.get(planned.gameId ?? planned.id);
      const item = byId('mau-tro-choi').content.cloneNode(true);
      const name = planned.gameId ? planned.name : game?.name ?? planned.name;
      item.querySelector('h4').textContent = name;
      if (game) {
        item.querySelector('.locked-badge').hidden = true;
        const button = item.querySelector('button');
        button.hidden = false;
        button.setAttribute('aria-label', `Chơi ${name}`);
        button.addEventListener('click', () => openTable(game, button, planned.options));
      }
      list.append(item);
    }
    groups.append(group);
  }
  byId('danh-muc').replaceChildren(groups);
}

function showStats() {
  byId('xu-thong-ke').textContent = `Số dư: ${numbers.format(stats.chips)} Xu`;
  const rows = catalog.flatMap(({ games: plannedGames }) => plannedGames).filter(({ gameId }) => !gameId).map(({ id, name }) => {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = registeredGames.get(id)?.name ?? name;
    row.append(heading);
    const { wins, losses } = stats.getRecord(id);
    row.insertCell().textContent = numbers.format(wins);
    row.insertCell().textContent = numbers.format(losses);
    return row;
  });
  byId('ket-qua-tro-choi').replaceChildren(...rows);
  byId('thong-ke').showModal();
}

async function showTutorial() {
  tutorialRequest?.abort();
  const request = new AbortController();
  tutorialRequest = request;
  tutorialContent.replaceChildren();
  tutorialStatus.textContent = 'Đang tải hướng dẫn…';
  tutorial.showModal();

  try {
    let data = previewTutorial;
    if (activeGame !== tablePreview) {
      const url = new URL(`../games/${encodeURIComponent(activeGame.id)}/tutorial.json`, import.meta.url);
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error('Không tải được hướng dẫn.');
      data = await response.json();
    }
    if (request.signal.aborted) return;
    if (!tutorialSections.every(([key]) => typeof data?.[key] === 'string' && data[key].trim())) {
      throw new Error('Hướng dẫn chưa đầy đủ.');
    }

    tutorialContent.replaceChildren(...tutorialSections.map(([key, label]) => {
      const section = document.createElement('div');
      const heading = document.createElement('dt');
      const text = document.createElement('dd');
      heading.textContent = label;
      text.textContent = tableText(data[key]);
      section.append(heading, text);
      return section;
    }));
    tutorialStatus.textContent = '';
  } catch {
    if (!request.signal.aborted) tutorialStatus.textContent = 'Chưa xem được hướng dẫn. Hãy thử mở lại.';
  }
}

byId('bai-trang-tri').innerHTML = [
  renderCard(null, { faceDown: true, decorative: true }),
  renderCard({ rank: 'Q', suit: 'hearts' }, { decorative: true }),
  renderCard({ rank: 'A', suit: 'spades' }, { decorative: true }),
].join('');
renderCatalog();
updateBalance();

byId('mo-ban-mau').addEventListener('click', (event) => openTable(tablePreview, event.currentTarget));
byId('ve-sanh').addEventListener('click', showLobby);
byId('ve-sanh-logo').addEventListener('click', (event) => {
  if (tableScreen.hidden) return;
  event.preventDefault();
  showLobby();
});
byId('mo-thong-ke').addEventListener('click', showStats);
byId('mo-huong-dan').addEventListener('click', showTutorial);
byId('mo-ngan-ban').addEventListener('click', () => tableDrawer.showModal());
byId('toc-do').addEventListener('change', (event) => table.setSpeed(Number(event.target.value)));
soundButton.addEventListener('click', () => {
  const enabled = soundButton.getAttribute('aria-pressed') === 'true';
  soundButton.setAttribute('aria-pressed', String(!enabled));
  if (!enabled) playCardSound();
});
effectsButton.addEventListener('click', () => {
  const enabled = effectsButton.getAttribute('aria-pressed') === 'true';
  effectsButton.setAttribute('aria-pressed', String(!enabled));
  table.setEffectsEnabled(enabled);
});
byId('van-moi').addEventListener('click', () => {
  tableDrawer.close();
  startMatch();
});
byId('choi-van-moi').addEventListener('click', () => {
  startMatch();
  byId('ten-ban').focus({ preventScroll: true });
});
seatSelect.addEventListener('change', startMatch);
gameOptions.addEventListener('change', startMatch);
tutorial.addEventListener('close', () => {
  if (!tutorial.open) tutorialRequest?.abort();
});
