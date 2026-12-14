import assert from 'node:assert/strict';
import test from 'node:test';
import { applyBettingMove, createBettingPlayers, getBettingMoves, settlePots, startBettingRound } from './betting.js';

test('check, bet, short all-in, call, fold, minimum raise and cumulative reopening', () => {
  let round = startBettingRound(createBettingPlayers([100, 14, 20, 100]));
  round = applyBettingMove(round, { id: 'bet:10' });
  round = applyBettingMove(round, { id: 'all-in' });
  assert.equal(round.lastRaise, 10);
  round = applyBettingMove(round, { id: 'all-in' });
  round = applyBettingMove(round, { id: 'call' });
  assert.equal(round.currentPlayerIndex, 0);
  assert.ok(getBettingMoves(round).some(({ id }) => id === 'raise:30'));
  assert.throws(() => applyBettingMove(round, { kind: 'raise', to: 29 }), RangeError);
  round = applyBettingMove(round, { kind: 'raise', to: 35 });
  round = applyBettingMove(round, { id: 'fold' });
  assert.equal(round.currentPlayerIndex, null);
  assert.deepEqual(round.players.map(({ committed }) => committed), [35, 14, 20, 20]);

  let short = startBettingRound(createBettingPlayers([100, 14, 100]));
  for (const id of ['bet:10', 'all-in', 'call']) short = applyBettingMove(short, { id });
  assert.deepEqual(getBettingMoves(short).map(({ id }) => id), ['call', 'fold']);
  assert.throws(() => applyBettingMove(short, { id: 'all-in' }), RangeError);
  let checks = startBettingRound(createBettingPlayers([30, 30]));
  checks = applyBettingMove(applyBettingMove(checks, { id: 'check' }), { id: 'check' });
  assert.equal(checks.currentPlayerIndex, null);
});

test('multiple side pots exclude folds, return uncalled chips and split ties clockwise', () => {
  const players = [25, 50, 100, 80, 50].map((committed, index) => ({ committed, folded: index === 4 }));
  const { pots, payouts, refunds } = settlePots(players, [30, 20, 10, 20, 999], { first: 3 });
  assert.deepEqual(pots.map(({ amount, winners }) => [amount, winners]), [[125, [0]], [100, [3, 1]], [60, [3]]]);
  assert.deepEqual(payouts, [125, 50, 0, 110, 0]);
  assert.deepEqual(refunds, [0, 0, 20, 0, 0]);
  const odd = settlePots([{ committed: 5 }, { committed: 5 }, { committed: 5, folded: true }], [7, 7, 99], { first: 1 });
  assert.deepEqual(odd.payouts, [7, 8, 0]);
});
