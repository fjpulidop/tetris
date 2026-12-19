import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import { GRAVITY_TABLE, applyGravity } from '../../engine/gravity.js'
import { GameAction } from '../../engine/types.js'

describe('start level', () => {
  it('defaults to level 1', () => {
    expect(createGameState().level).toBe(1)
    expect(createGameState('normal').startLevel).toBe(1)
  })

  it.each([1, 2, 5, 10])('game created at level %i starts at that level and gravity', (n) => {
    const s = updateGameState(createGameState('normal', n), [GameAction.Start], 0).state
    expect(s.level).toBe(n)
    const piece = s.activePiece!
    const interval = GRAVITY_TABLE[n - 1]!
    // just under one interval: no drop; reaching it: exactly one row
    const before = applyGravity(s.gravityState, s.board, piece, interval - 1, s.level)
    expect(before.piece.row).toBe(piece.row)
    const after = applyGravity(s.gravityState, s.board, piece, interval, s.level)
    expect(after.piece.row).toBe(piece.row + 1)
  })

  it('clamps out-of-range values to 1..10', () => {
    expect(createGameState('normal', 0).level).toBe(1)
    expect(createGameState('normal', 99).level).toBe(10)
  })

  it('sprint ignores the start level', () => {
    const s = createGameState('sprint', 7)
    expect(s.level).toBe(1)
  })
})
