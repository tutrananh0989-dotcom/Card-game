import assert from 'node:assert/strict';
import test from 'node:test';
import { exerciseBettingGame, playPassively } from '../betting-test-helpers.js';
import * as game from './index.js';

test('Xì Tố exposes one initial card and bets at 2, 3, 4 and 5 cards', () => {
  const counts = new Set();
  const final = playPassively(game, game.createInitialState({ playerCount: 6 }), (state) => {
    counts.add(state.players[0].hand.length);
    for (const player of state.players) assert.deepEqual(player.publicCards, player.hand.slice(1));
    assert.equal(state.tableCards.length, 0);
  });
  assert.deepEqual([...counts], [2, 3, 4, 5]);
  assert.equal(final.deck.length, 2);
  assert.ok(final.players.every(({ revealed }) => revealed));
});

test('300 Xì Tố bot matches', () => exerciseBettingGame(game, 'stud'));
