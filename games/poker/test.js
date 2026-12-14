import assert from 'node:assert/strict';
import test from 'node:test';
import { exerciseBettingGame, playPassively } from '../betting-test-helpers.js';
import * as game from './index.js';

test('Hold’em posts blinds, handles heads-up position and deals Flop, Turn, River', () => {
  const headsUp = game.createInitialState({ playerCount: 2, buttonIndex: 1 });
  assert.equal(headsUp.currentPlayerIndex, 1);
  assert.deepEqual(headsUp.betting.players.map(({ committed }) => committed), [10, 5]);
  const counts = new Set();
  const final = playPassively(game, headsUp, (state) => {
    counts.add(state.tableCards.length);
    assert.ok(state.players.every(({ hand }) => hand.length === 2));
    assert.ok(!state.players[1].revealed);
    if (state.street > 0 && state.betting.players.every(({ actedAt }) => actedAt === null)) {
      assert.equal(state.currentPlayerIndex, 0);
    }
  });
  assert.deepEqual([...counts], [0, 3, 4, 5]);
  assert.equal(final.burned.length, 3);
  assert.equal(final.result.nextButtonIndex, 0);
});

test('300 Hold’em bot matches', () => exerciseBettingGame(game, 'holdem'));
