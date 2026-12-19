import { describe, expect, it } from 'vitest'
import { BOARD_COLS, BOARD_ROWS, setCell } from '../../engine/board.js'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { LOCK_DELAY_MS } from '../../engine/gravity.js'
import { GameAction } from '../../engine/types.js'

function startWithWell(rows: number): GameState {
  const { state } = updateGameState(createGameState(), [GameAction.Start], 0)
  let board = state.board
  for (let row = BOARD_ROWS - rows; row < BOARD_ROWS; row++) {
    for (let col = 1; col < BOARD_COLS; col++) {
      board = setCell(board, row, col, 1)
    }
  }
  return { ...state, board, nextPiece: 'I', pieceBag: ['I', 'O', 'T'] }
}

function dropIntoWell(state: GameState) {
  const activePiece = { type: 'I', rotation: 1, row: 0, col: -2 } as const
  return updateGameState({ ...state, activePiece }, [GameAction.HardDrop], 0)
}

describe('consecutive line-clear combos', () => {
  it('C1: awards only normal points for the first clear', () => {
    const { state } = dropIntoWell(startWithWell(1))
    expect(state).toMatchObject({ combo: 1, lines: 1, score: 100 })
  })

  it('C2: counts each multi-line clear once and scales the bonus with the current level', () => {
    const first = dropIntoWell({ ...startWithWell(9), lines: 5 })
    expect(first.state).toMatchObject({ combo: 1, lines: 9, level: 1, score: 800 })

    const second = dropIntoWell(first.state)
    expect(second.state).toMatchObject({ combo: 2, lines: 13, level: 2, score: 2050 })

    const third = dropIntoWell(second.state)
    expect(third.state).toMatchObject({ combo: 3, lines: 14, level: 2, score: 2450 })
  })

  it('C4: resets after a lock without a clear and starts fresh in a new game', () => {
    const first = dropIntoWell(startWithWell(8))
    const second = dropIntoWell(first.state)
    expect(second.state.combo).toBe(2)

    const missed = updateGameState(second.state, [GameAction.HardDrop], 0)
    expect(missed.state).toMatchObject({ combo: 0, lines: 8, score: 2050 })

    const well = startWithWell(1)
    const next = dropIntoWell({ ...missed.state, board: well.board })
    expect(next.state).toMatchObject({ combo: 1, lines: 9, score: 2150 })
    expect(well.combo).toBe(0)
  })

  it('C5: awards a combo bonus on both gravity lock and hard drop in one chain', () => {
    const first = dropIntoWell(startWithWell(9))
    const activePiece = { type: 'I', rotation: 1, row: BOARD_ROWS - 4, col: -2 } as const
    const second = updateGameState({ ...first.state, activePiece }, [], LOCK_DELAY_MS)
    expect(second.events.map(event => event.type)).toEqual(['piece-lock', 'line-clear'])
    expect(second.state).toMatchObject({ combo: 2, lines: 8, score: 2050 })

    const third = dropIntoWell(second.state)
    expect(third.state).toMatchObject({ combo: 3, lines: 9, score: 2250 })
  })
})
