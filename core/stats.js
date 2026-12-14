const STORAGE_KEY = 'song-bai-viet:stats';
const STARTING_CHIPS = 1000;

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function createStatsTracker(storage) {
  let saved = {};
  try {
    saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '{}') ?? {};
  } catch {
    // The current session still works when browser storage is unavailable.
  }

  let chips = Number.isSafeInteger(saved.chips) && saved.chips >= 0 ? saved.chips : STARTING_CHIPS;
  const results = new Map(Object.entries(saved.results ?? {}).map(([id, record]) => [
    id, { wins: count(record?.wins), losses: count(record?.losses) },
  ]));

  function getRecord(gameId) {
    return { wins: 0, losses: 0, ...results.get(gameId) };
  }

  function recordResult(gameId, { outcome, chipsDelta = 0 }) {
    if (!['win', 'loss', 'draw'].includes(outcome)) return;

    const record = getRecord(gameId);
    if (outcome === 'win') record.wins += 1;
    if (outcome === 'loss') record.losses += 1;
    results.set(gameId, record);

    if (Number.isSafeInteger(chipsDelta)) {
      chips = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, chips + chipsDelta));
    }
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify({ chips, results: Object.fromEntries(results) }));
    } catch {
      // Keep the updated totals in memory for the current session.
    }
  }

  return { get chips() { return chips; }, getRecord, recordResult };
}
