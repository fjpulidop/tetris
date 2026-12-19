import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'

const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const
const total = (s: GameState) => TYPES.reduce((a, t) => a + s.pieceCounts[t], 0)

describe('pieceCounts', () => {
  it('C1: has seven counters, one per type', () => {
    expect(Object.keys(createGameState().pieceCounts).sort()).toEqual([...TYPES].sort())
  })

  it('C2/C4: new game state has all counters at 0; Start counts the first piece', () => {
    const s = createGameState()
    expect(total(s)).toBe(0)
    for (const t of TYPES) expect(s.pieceCounts[t]).toBe(0)
    const started = updateGameState(s, [GameAction.Start], 0).state
    expect(total(started)).toBe(1)
    expect(started.pieceCounts[started.activePiece!.type]).toBe(1)
    // a new game resets after a long one
    let g = updateGameState(createGameState(), [GameAction.Start], 0).state
    for (let i = 0; i < 5 && g.phase === 'playing'; i++) g = updateGameState(g, [GameAction.HardDrop], 0).state
    expect(total(g)).toBeGreaterThan(1)
    expect(total(createGameState())).toBe(0)
  })

  it('C3: each new active piece bumps only its own type by 1', () => {
    let g = updateGameState(createGameState(), [GameAction.Start], 0).state
    for (let i = 0; i < 4 && g.phase === 'playing'; i++) {
      const upcoming = g.nextPiece
      const before = g.pieceCounts
      g = updateGameState(g, [GameAction.HardDrop], 0).state
      if (g.phase !== 'playing') break
      expect(g.activePiece!.type).toBe(upcoming)
      for (const t of TYPES) expect(g.pieceCounts[t]).toBe(before[t] + (t === upcoming ? 1 : 0))
    }
  })

  it('first hold counts the promoted NEXT; swapping held piece back does not count', () => {
    const s = updateGameState(createGameState(), [GameAction.Start], 0).state
    const h1 = updateGameState(s, [GameAction.Hold], 0).state
    expect(total(h1)).toBe(2)
    expect(h1.pieceCounts[s.nextPiece]).toBe(s.pieceCounts[s.nextPiece] + 1)
    const h2 = updateGameState({ ...h1, holdUsed: false }, [GameAction.Hold], 0).state
    expect(h2.pieceCounts).toEqual(h1.pieceCounts)
  })
})
