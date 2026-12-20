/**
 * Restart helpers shared by the pause-menu RESTART option, the R shortcut
 * and the game loop's confirmation freeze.
 */

import { GameAction } from './types.js'
import type { GameEvent } from './types.js'
import type { GameMode, GameState } from './gameState.js'
import { createGameState, updateGameState } from './gameState.js'

/** A brand-new running game of `mode` (same behaviour as the pause-menu restart). */
export function freshGame(mode: GameMode): GameState {
  return updateGameState(createGameState(mode), [GameAction.Start], 0).state
}

/**
 * One logic tick. While a confirmation prompt is open the state is returned
 * untouched (no gravity, no moves, no sprint stopwatch) and actions are dropped.
 */
export function tickGame(
  state: GameState,
  actions: GameAction[],
  dtMs: number,
  frozen: boolean,
): { state: GameState; events: GameEvent[] } {
  if (frozen) return { state, events: [] }
  return updateGameState(state, actions, dtMs)
}
