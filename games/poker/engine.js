import { bettingPlayerCounts, createBettingGame } from '../../core/betting-game.js';

export { getGameBettingMoves as getValidMoves, applyGameBettingMove as applyMove } from '../../core/betting-game.js';
export const id = 'poker';
export const name = 'Poker Texas Hold’em';
export const category = 'Tố cược & Chiến thuật';
export const playerCount = bettingPlayerCounts;
export const defaultPlayerCount = 4;

export function createInitialState(options) {
  return createBettingGame('holdem', options);
}
