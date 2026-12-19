import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState, lockedPieceCount } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'

const TICK = 1000 / 60

function started(mode: 'normal' | 'sprint' = 'normal') {
  return updateGameState(createGameState(mode), [GameAction.Start], 0).state
}

describe('pause statistics (engine)', () => {
  it('starts at zero: 0 played, 0 locked pieces', () => {
    const s = started()
    expect(s.playedMs).toBe(0)
    expect(lockedPieceCount(s)).toBe(0)
  })

  it.each(['normal', 'sprint'] as const)('counts played time but not paused time (%s)', (mode) => {
    let s = started(mode)
    for (let i = 0; i < 60; i++) s = updateGameState(s, [], TICK).state
    const before = s.playedMs
    expect(before).toBeGreaterThan(900)
    s = updateGameState(s, [GameAction.Pause], TICK).state
    expect(s.phase).toBe('paused')
    for (let i = 0; i < 3600; i++) s = updateGameState(s, [], TICK).state // 1 minute paused
    expect(s.playedMs).toBe(before)
    s = updateGameState(s, [GameAction.Pause], TICK).state
    s = updateGameState(s, [], TICK).state
    expect(s.playedMs).toBeGreaterThan(before)
    expect(s.playedMs - before).toBeLessThan(100)
  })

  it('counts locked pieces after hard drops, excluding active and held', () => {
    let s = started()
    s = updateGameState(s, [GameAction.HardDrop], TICK).state
    expect(lockedPieceCount(s)).toBe(1)
    s = updateGameState(s, [GameAction.Hold], TICK).state
    expect(lockedPieceCount(s)).toBe(1)
    s = updateGameState(s, [GameAction.HardDrop], TICK).state
    expect(lockedPieceCount(s)).toBe(2)
  })

  it('a new game (restart) starts from zero', () => {
    const played = updateGameState(started(), [GameAction.HardDrop], TICK).state
    expect(lockedPieceCount(played)).toBe(1)
    const fresh = started()
    expect(fresh.playedMs).toBe(0)
    expect(lockedPieceCount(fresh)).toBe(0)
  })
})
