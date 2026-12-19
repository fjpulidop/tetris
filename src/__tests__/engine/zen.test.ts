import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'
import { BOARD_COLS as COLS, BOARD_ROWS as ROWS, setCell } from '../../engine/board.js'

function started(mode: 'normal' | 'sprint' | 'zen'): GameState {
  return updateGameState(createGameState(mode), [GameAction.Start], 0).state
}

/** Board stacked to the top (except column 0 so no line is full) with the piece about to lock. */
function toppedOut(mode: 'normal' | 'zen'): GameState {
  const s = started(mode)
  let board = s.board
  for (let r = 0; r < ROWS; r++) for (let c = 1; c < COLS; c++) board = setCell(board, r, c, 1)
  return { ...s, board }
}

describe('zen mode', () => {
  it('normal mode still ends with game over when the stack reaches the top', () => {
    let s = toppedOut('normal')
    for (let i = 0; i < 5 && s.phase === 'playing'; i++) s = updateGameState(s, [GameAction.HardDrop], 16).state
    expect(s.phase).toBe('gameover')
  })

  it('zen empties the board and keeps playing instead of game over', () => {
    let s = toppedOut('zen')
    const events: string[] = []
    for (let i = 0; i < 5; i++) {
      const r = updateGameState(s, [GameAction.HardDrop], 16)
      s = r.state
      events.push(...r.events.map((e) => e.type))
    }
    expect(s.phase).toBe('playing')
    expect(events).not.toContain('game-over')
    expect(s.activePiece).not.toBeNull()
    const filled = s.board.filter((c) => c !== 0).length
    expect(filled).toBeLessThan(ROWS * (COLS - 1))
  })
})
