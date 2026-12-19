import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'
import { BOARD_COLS as COLS, BOARD_ROWS as ROWS, setCell } from '../../engine/board.js'

/** Board with the bottom `n` rows full except columns 0-3 (room for an I piece laid flat... use vertical). */
function stateWithGap(n: number): GameState {
  let s = updateGameState(createGameState(), [GameAction.Start], 0).state
  let board = s.board
  for (let i = 0; i < n; i++) {
    for (let c = 1; c < COLS; c++) board = setCell(board, ROWS - 1 - i, c, 1)
  }
  s = { ...s, board, activePiece: { type: 'I', rotation: 1, row: 0, col: -1 } as never }
  return s
}

describe('lineClears', () => {
  it('C4: new game starts with all four counters at 0', () => {
    expect(createGameState().lineClears).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0 })
  })

  it.each([1, 2, 3, 4])('C3: a %i-line play adds 1 to its counter and N to lines', n => {
    const s = stateWithGap(n)
    // find a column that lets the vertical I fill the gap in column 0
    for (let col = -3; col < 4; col++) {
      const t = { ...s, activePiece: { ...s.activePiece!, col } }
      const r = updateGameState(t, [GameAction.HardDrop], 0).state
      if (r.lines > 0) {
        expect(r.lines).toBe(n)
        expect(r.lineClears[n as 1 | 2 | 3 | 4]).toBe(1)
        const sum = [1, 2, 3, 4].reduce((a, k) => a + k * r.lineClears[k as 1 | 2 | 3 | 4], 0)
        expect(sum).toBe(r.lines)
        return
      }
    }
    throw new Error('no clearing placement found')
  })
})
