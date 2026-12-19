import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState, SPRINT_LINES } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'
import { BOARD_COLS as COLS, BOARD_ROWS as ROWS, setCell } from '../../engine/board.js'

const TICK = 1000 / 60

function started(mode: 'normal' | 'sprint' = 'sprint'): GameState {
  return updateGameState(createGameState(mode), [GameAction.Start], 0).state
}

/** Sprint state with `lines` already cleared and `n` bottom rows full except column 0. */
function nearFinish(lines: number, n: number, elapsedMs = 5000): GameState {
  let s = started()
  let board = s.board
  for (let i = 0; i < n; i++) for (let c = 1; c < COLS; c++) board = setCell(board, ROWS - 1 - i, c, 1)
  s = {
    ...s,
    board,
    lines,
    elapsedMs,
    timerStarted: true,
    playedMs: 0,
    activePiece: { type: 'I', rotation: 1, row: 0, col: -1 } as never,
  }
  return s
}

/** Hard drop a vertical I over column 0 (searches the col that fills the gap). */
function dropInGap(s: GameState) {
  for (let col = -3; col < 4; col++) {
    const t = { ...s, activePiece: { ...s.activePiece!, col } }
    const r = updateGameState(t, [GameAction.HardDrop], TICK)
    if (r.state.lines > s.lines) return r
  }
  throw new Error('no clearing placement')
}

describe('Sprint engine', () => {
  it('C15: timer is 0 until the first move or fall, then advances', () => {
    let s = started()
    s = updateGameState(s, [], TICK).state
    expect(s.elapsedMs).toBe(0)
    expect(s.timerStarted).toBe(false)
    s = updateGameState(s, [GameAction.MoveLeft], TICK).state
    expect(s.timerStarted).toBe(true)
    const t1 = s.elapsedMs
    expect(t1).toBeGreaterThan(0)
    s = updateGameState(s, [], TICK).state
    expect(s.elapsedMs).toBeGreaterThan(t1)
  })

  it('C15: timer starts when the first piece falls on its own', () => {
    let s = started()
    for (let i = 0; i < 200 && !s.timerStarted; i++) s = updateGameState(s, [], TICK).state
    expect(s.timerStarted).toBe(true)
    expect(s.elapsedMs).toBeGreaterThan(0)
  })

  it('C15: pause freezes the timer and resume continues from it', () => {
    let s = updateGameState(started(), [GameAction.MoveLeft], TICK).state
    s = updateGameState(s, [], TICK).state
    const before = s.elapsedMs
    s = updateGameState(s, [GameAction.Pause], TICK).state
    expect(s.phase).toBe('paused')
    s = updateGameState(s, [], TICK * 10).state
    expect(s.elapsedMs).toBe(before)
    s = updateGameState(s, [GameAction.Pause], TICK).state
    expect(s.phase).toBe('playing')
    expect(s.elapsedMs).toBe(before)
    s = updateGameState(s, [], TICK).state
    expect(s.elapsedMs).toBeGreaterThan(before)
  })

  it('C11: level stays 1 after 10, 20 and 30 lines, with no level-up event', () => {
    for (const lines of [9, 19, 29]) {
      const r = dropInGap(nearFinish(lines, 1))
      expect(r.state.lines).toBe(lines + 1)
      expect(r.state.level).toBe(1)
      expect(r.events.some((e) => e.type === 'level-up')).toBe(false)
    }
    // normal mode still levels up
    let n = started('normal')
    let board = n.board
    for (let c = 1; c < COLS; c++) board = setCell(board, ROWS - 1, c, 1)
    n = { ...n, board, lines: 9, activePiece: { type: 'I', rotation: 1, row: 0, col: -1 } as never }
    for (let col = -3; col < 4; col++) {
      const r = updateGameState({ ...n, activePiece: { ...n.activePiece!, col } }, [GameAction.HardDrop], 0)
      if (r.state.lines > 9) { expect(r.state.level).toBe(2); break }
    }
  })

  it('C12/C18: reaching 40 ends the game at once, done flag set, clock stopped on that tick', () => {
    const r = dropInGap(nearFinish(39, 1, 12345))
    expect(r.state.phase).toBe('gameover')
    expect(r.state.sprintDone).toBe(true)
    expect(r.state.lines).toBe(SPRINT_LINES)
    expect(r.state.elapsedMs).toBeCloseTo(12345 + TICK, 5)
    expect(r.events.some((e) => e.type === 'game-over')).toBe(false)
    // frozen afterwards
    const after = updateGameState(r.state, [], TICK * 100).state
    expect(after.elapsedMs).toBe(r.state.elapsedMs)
  })

  it('C18: a single play from <40 to >40 also ends it', () => {
    const r = dropInGap(nearFinish(38, 4))
    expect(r.state.lines).toBeGreaterThanOrEqual(40)
    expect(r.state.phase).toBe('gameover')
    expect(r.state.sprintDone).toBe(true)
  })

  it('C7: top-out before 40 lines is not a completed sprint', () => {
    let s = started()
    let board = s.board
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (r < 4 && c !== 0) board = setCell(board, r, c, 1)
    s = { ...s, board, lines: 5 }
    for (let i = 0; i < 30 && s.phase === 'playing'; i++) s = updateGameState(s, [GameAction.HardDrop], TICK).state
    expect(s.phase).toBe('gameover')
    expect(s.sprintDone).toBe(false)
  })

  it('C8: normal mode never touches sprint fields', () => {
    let s = started('normal')
    s = updateGameState(s, [GameAction.MoveLeft], TICK * 5).state
    expect(s.mode).toBe('normal')
    expect(s.elapsedMs).toBe(0)
    expect(s.timerStarted).toBe(false)
    expect(createGameState().mode).toBe('normal')
  })

  it('C16: a new sprint state is clean', () => {
    const s = createGameState('sprint')
    expect(s.lines).toBe(0)
    expect(s.elapsedMs).toBe(0)
    expect(s.sprintDone).toBe(false)
    expect(s.holdPiece).toBeNull()
    expect(Array.from(s.board as ArrayLike<number>).every((c) => c === 0)).toBe(true)
  })
})
