import { describe, expect, it } from 'vitest'
import { BOARD_COLS, BOARD_ROWS, setCell } from '../../engine/board.js'
import type { Board } from '../../engine/board.js'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'
import type { ActivePiece } from '../../engine/rotation.js'

const R = BOARD_ROWS - 5
const C = 3
// T pointing right (rotation 1): cells (R,4) (R+1,3) (R+1,4) (R+2,4); support under it at (R+3,4).
const T_PIECE: ActivePiece = { type: 'T', rotation: 1, row: R, col: C }
const PIECE_CELLS = new Set([`${R},4`, `${R + 1},3`, `${R + 1},4`, `${R + 2},4`])

function playing(): GameState {
  return updateGameState(createGameState(), [GameAction.Start], 0).state
}

/** Fill `rows` completely except for the T's own cells; add `blocks`; add the support under the T. */
function boardWith(rows: number[], blocks: [number, number][]): Board {
  let board = playing().board
  for (const row of rows) {
    for (let col = 0; col < BOARD_COLS; col++) {
      if (!PIECE_CELLS.has(`${row},${col}`)) board = setCell(board, row, col, 1)
    }
  }
  for (const [row, col] of [...blocks, [R + 3, 4] as [number, number]]) board = setCell(board, row, col, 1)
  return board
}

function lockT(rows: number[], blocks: [number, number][], lastActionRotation: boolean, extra: Partial<GameState> = {}) {
  const base = playing()
  const state: GameState = {
    ...base,
    board: boardWith(rows, blocks),
    activePiece: T_PIECE,
    lastActionRotation,
    ...extra,
  }
  return updateGameState(state, [GameAction.HardDrop], 0)
}

const ALL_CORNERS: [number, number][] = [[R, 3], [R, 5], [R + 2, 3], [R + 2, 5]]
const TOP_CORNERS: [number, number][] = [[R, 3], [R, 5]]

describe('T-Spin scoring (level 1)', () => {
  it.each([
    [1, [R + 1], ALL_CORNERS, 800, 100],
    [2, [R + 1, R + 2], TOP_CORNERS, 1200, 300],
    [3, [R, R + 1, R + 2], [], 1600, 500],
  ] as const)('C1: %i lines: T-Spin vs normal', (count, rows, blocks, tSpinScore, normalScore) => {
    const spin = lockT([...rows], [...blocks], true)
    expect(spin.state).toMatchObject({ lines: count, score: tSpinScore })
    const normal = lockT([...rows], [...blocks], false)
    expect(normal.state).toMatchObject({ lines: count, score: normalScore })
  })

  it('C3: T-Spin with no lines scores 400 and flags the lock event', () => {
    const { state, events } = lockT([], [[R, 3], [R, 5], [R + 2, 3]], true)
    expect(state.score).toBe(400)
    expect(state.lines).toBe(0)
    expect(events.find((e) => e.type === 'piece-lock')?.payload).toEqual({ tSpin: true })
  })

  it('needs 3 of 4 corners', () => {
    const { state, events } = lockT([], [[R, 3], [R + 2, 5]], true)
    expect(state.score).toBe(0)
    expect(events.find((e) => e.type === 'piece-lock')?.payload).toEqual({ tSpin: false })
  })

  it('walls and floor count as occupied corners', () => {
    // T against the left wall: two corners are outside the board, one is a block.
    const base = playing()
    const piece: ActivePiece = { type: 'T', rotation: 3, row: BOARD_ROWS - 3, col: 0 }
    const { state } = updateGameState(
      { ...base, board: setCell(base.board, BOARD_ROWS - 3, 1, 1), activePiece: piece, lastActionRotation: true },
      [GameAction.HardDrop],
      0
    )
    expect(state.score).toBe(400)
  })

  it('non-T pieces never T-Spin', () => {
    const base = playing()
    const piece: ActivePiece = { type: 'S', rotation: 0, row: BOARD_ROWS - 3, col: -1 }
    const { state } = updateGameState(
      { ...base, activePiece: piece, lastActionRotation: true },
      [GameAction.HardDrop],
      0
    )
    expect(state.score).toBe(0)
  })
})

describe('rotation must be the last action (C2)', () => {
  function tAt(extra: Partial<GameState> = {}): GameState {
    const base = playing()
    return { ...base, activePiece: { type: 'T', rotation: 0, row: 5, col: 4 }, ...extra }
  }

  it('a successful rotation sets the flag', () => {
    expect(updateGameState(tAt(), [GameAction.RotateCW], 0).state.lastActionRotation).toBe(true)
  })

  it('a lateral move clears the flag', () => {
    const s = updateGameState(tAt({ lastActionRotation: true }), [GameAction.MoveLeft], 0).state
    expect(s.lastActionRotation).toBe(false)
    const both = updateGameState(tAt(), [GameAction.RotateCW, GameAction.MoveRight], 0).state
    expect(both.lastActionRotation).toBe(false)
  })

  it('a gravity step or hard drop that moves the piece clears the flag', () => {
    const fall = updateGameState(tAt({ lastActionRotation: true }), [], 5000).state
    expect(fall.lastActionRotation).toBe(false)
    const hard = updateGameState(tAt({ lastActionRotation: true }), [GameAction.HardDrop], 0)
    expect(hard.state.score).toBe(0)
  })

  it('a rotation with no room leaves the flag as it was', () => {
    const s = updateGameState(tAt({ lastActionRotation: false }), [], 0).state
    expect(s.lastActionRotation).toBe(false)
  })

  it('a blocked move does not clear the flag', () => {
    const piece: ActivePiece = { type: 'T', rotation: 0, row: 5, col: 0 }
    const s = updateGameState(tAt({ activePiece: piece, lastActionRotation: true }), [GameAction.MoveLeft], 0).state
    expect(s.lastActionRotation).toBe(true)
  })
})

describe('Back-to-Back (C4, C5)', () => {
  /** Fill `rows` rows of an empty board except column 0, then drop a vertical I into it. */
  function well(state: GameState, rows: number): GameState {
    let board = state.board
    for (let row = BOARD_ROWS - rows; row < BOARD_ROWS; row++) {
      for (let col = 1; col < BOARD_COLS; col++) board = setCell(board, row, col, 1)
    }
    return { ...state, board, combo: 0, activePiece: { type: 'I', rotation: 1, row: 0, col: -2 } }
  }
  const play = (s: GameState, rows: number) => updateGameState(well(s, rows), [GameAction.HardDrop], 0).state
  const gain = (before: GameState, after: GameState) => after.score - before.score

  it('first difficult clear has no bonus; the second scores x1.5', () => {
    const start = playing()
    const first = play(start, 4)
    expect(gain(start, first)).toBe(800)
    expect(first.backToBack).toBe(true)
    const second = play(first, 4)
    expect(gain(first, second)).toBe(1200)
  })

  it('non-clearing locks do not break the chain', () => {
    const first = play(playing(), 4)
    const idle = updateGameState(
      { ...first, activePiece: { type: 'O', rotation: 0, row: 0, col: 4 } },
      [GameAction.HardDrop],
      0
    ).state
    expect(idle.backToBack).toBe(true)
    expect(gain(idle, play(idle, 4))).toBe(1200)
  })

  it.each([1, 2, 3])('a normal %i-line clear breaks the chain', (rows) => {
    const first = play(playing(), 4)
    const normal = play(first, rows)
    expect(normal.backToBack).toBe(false)
    expect(gain(normal, play(normal, 4))).toBe(800)
  })

  it('T-Spin with lines counts as difficult and chains with Tetris', () => {
    const tetris = play(playing(), 4)
    const spin = lockT([R + 1], ALL_CORNERS, true, { backToBack: true })
    expect(spin.state.score).toBe(1200) // 800 x 1.5
    expect(spin.events.find((e) => e.type === 'line-clear')?.payload).toMatchObject({ tSpin: true, backToBack: true })
    expect(gain(tetris, play({ ...tetris, backToBack: spin.state.backToBack }, 4))).toBe(1200)
  })

  it('T-Spin with no lines neither breaks nor extends the chain', () => {
    const after = lockT([], [[R, 3], [R, 5], [R + 2, 3]], true, { backToBack: true }).state
    expect(after.backToBack).toBe(true)
    const fresh = lockT([], [[R, 3], [R, 5], [R + 2, 3]], true, { backToBack: false }).state
    expect(fresh.backToBack).toBe(false)
  })

  it('a normal single T clear breaks the chain', () => {
    expect(lockT([R + 1], ALL_CORNERS, false, { backToBack: true }).state.backToBack).toBe(false)
  })
})
