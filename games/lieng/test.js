import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateLieng } from '../../core/betting-game.js';
import { exerciseBettingGame } from '../betting-test-helpers.js';
import * as game from './index.js';

const score = (...ranks) => evaluateLieng(ranks.map((rank) => ({ rank })));

test('Liêng ranks Sáp, Q-K-A high and A-2-3 low, Ảnh and modulo 10', () => {
  for (const [higher, lower] of [
    [['2', '2', '2'], ['Q', 'K', 'A']], [['Q', 'K', 'A'], ['J', 'Q', 'K']],
    [['2', '3', '4'], ['A', '2', '3']], [['A', '2', '3'], ['J', 'J', 'Q']],
    [['J', 'J', 'Q'], ['K', '2', '7']],
  ]) assert.ok(score(...higher).score > score(...lower).score);
  assert.equal(score('K', '2', '7').name, '9 điểm');
  assert.equal(score('A', '5', '8').name, '4 điểm');
  assert.equal(score('J', 'J', 'Q').score, score('K', 'K', 'J').score);
});

test('300 Liêng bot matches', () => exerciseBettingGame(game, 'lieng'));
