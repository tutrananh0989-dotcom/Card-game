import { bettingPlayerCounts, createBettingGame } from '../../core/betting-game.js';

export { getGameBettingMoves as getValidMoves, applyGameBettingMove as applyMove } from '../../core/betting-game.js';
export const id = 'xi-to';
export const name = 'Xì Tố 5 lá';
export const category = 'Tố cược & Chiến thuật';
export const playerCount = bettingPlayerCounts;
export const defaultPlayerCount = 4;

export function createInitialState(options) {
  return createBettingGame('stud', options);
}
