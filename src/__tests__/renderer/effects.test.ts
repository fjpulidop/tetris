// @vitest-environment node

import { Container } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { emptyBoard } from '../../engine/board.js'
import { PIECE_COLORS } from '../../engine/pieces.js'
import type { PieceType } from '../../engine/types.js'
import { updateGameState } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'
import { initialGravityState } from '../../engine/gravity.js'
import { PIECE_PALETTE } from '../../theme/synthwave.js'
import { EffectsRenderer, lineClearProfile, lockColor } from '../../renderer/effects.js'
import { computeHalos, glowColorForIndex } from '../../renderer/neonGlow.js'

const TYPES: PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L']

function state(over: Partial<GameState> = {}): GameState {
  return {
    board: emptyBoard(), activePiece: { type: 'I', row: 0, col: 3, rotation: 0 }, nextPiece: 'O',
    score: 0, level: 1, lines: 0, combo: 0, backToBack: false, lastActionRotation: false,
    phase: 'playing', gravityState: initialGravityState(), pieceBag: ['T'], holdPiece: null,
    holdUsed: false, pieceCounts: { I: 0, O: 0, T: 0, S: 0, Z: 0, J: 0, L: 0 },
    lineClears: { 1: 0, 2: 0, 3: 0, 4: 0 }, mode: 'normal', elapsedMs: 0, timerStarted: false,
    sprintDone: false, ...over,
  } as GameState
}

function renderer() {
  const r = new EffectsRenderer(new Container())
  r.resize(24, 0, 0)
  return r
}

describe('C1 per-piece neon glow', () => {
  it('each piece type glows in its own distinct non-white colour', () => {
    const colors = TYPES.map((t) => lockColor(t))
    expect(new Set(colors).size).toBe(7)
    for (const t of TYPES) {
      expect(lockColor(t)).toBe(PIECE_PALETTE[PIECE_COLORS[t]])
      expect(glowColorForIndex(PIECE_COLORS[t])).not.toBe(0xffffff)
    }
  })

  it('halos use the colour of the active piece and locked cells', () => {
    const board = emptyBoard()
    board[19 * 10] = 5
    const halos = computeHalos(state({ board, activePiece: { type: 'T', row: 0, col: 3, rotation: 0 } }))
    expect(halos.some((h) => h.color === PIECE_PALETTE[5] && h.row === 19)).toBe(true)
    expect(halos.filter((h) => h.color === PIECE_PALETTE[3]).length).toBe(4)
  })
})

describe('C2 line-clear effect scales with lines', () => {
  it('profile grows monotonically from single to tetris', () => {
    const p = [1, 2, 3, 4].map(lineClearProfile)
    for (let i = 1; i < 4; i++) {
      expect(p[i]!.particlesPerRow).toBeGreaterThan(p[i - 1]!.particlesPerRow)
      expect(p[i]!.rings).toBeGreaterThan(p[i - 1]!.rings)
      expect(p[i]!.intensity).toBeGreaterThan(p[i - 1]!.intensity)
      expect(p[i]!.washAlpha).toBeGreaterThanOrEqual(p[i - 1]!.washAlpha)
    }
    expect(p[0]!.washAlpha).toBe(0)
    expect(p[3]!.washAlpha).toBeGreaterThan(0)
  })

  it('a tetris spawns more effects and particles than a single, and they expire', () => {
    const single = renderer()
    single.onEvents([{ type: 'line-clear', payload: { count: 1, rows: [19] } }])
    const tetris = renderer()
    tetris.onEvents([{ type: 'line-clear', payload: { count: 4, rows: [16, 17, 18, 19] } }])
    expect(single.activeFxCount).toBeGreaterThan(1)
    expect(tetris.activeFxCount).toBeGreaterThan(single.activeFxCount)
    expect(tetris.activeParticleCount).toBeGreaterThan(single.activeParticleCount)
    for (let i = 0; i < 100; i++) tetris.tick(16.7)
    expect(tetris.activeFxCount).toBe(0)
    expect(tetris.activeParticleCount).toBe(0)
  })
})

describe('C3 lock animation', () => {
  it('engine piece-lock event carries piece type and cells', () => {
    const { events } = updateGameState(state(), [GameAction.HardDrop], 0)
    const lock = events.find((e) => e.type === 'piece-lock')
    expect(lock?.lock?.pieceType).toBe('I')
    expect(lock?.lock?.cells).toHaveLength(4)
  })

  it('locking a piece triggers a visible pulse and dust, which then finish', () => {
    const r = renderer()
    const { events } = updateGameState(state(), [GameAction.HardDrop], 0)
    r.onEvents(events)
    expect(r.activeFxCount).toBe(4)
    expect(r.activeParticleCount).toBeGreaterThan(0)
    for (let i = 0; i < 60; i++) r.tick(16.7)
    expect(r.activeFxCount).toBe(0)
    expect(r.activeParticleCount).toBe(0)
  })
})

describe('streak effects', () => {
  it('profile intensifies with streak and a streak of 0 equals the base', () => {
    expect(lineClearProfile(1, 0)).toEqual(lineClearProfile(1))
    const a = lineClearProfile(1, 0), b = lineClearProfile(1, 1), c = lineClearProfile(1, 3)
    expect(b.particlesPerRow).toBeGreaterThan(a.particlesPerRow)
    expect(c.intensity).toBeGreaterThan(b.intensity)
    expect(c.rings).toBeGreaterThan(a.rings)
  })

  it('engine reports combo; consecutive clearing placements intensify, a miss resets', () => {
    const fill = (rows: number[]) => {
      const board = emptyBoard()
      for (const r of rows) for (let c = 0; c < 10; c++) board[r * 10 + c] = 1
      return board
    }
    // Row 19 full except cols 3-6; a flat I dropped there clears it.
    const clearState = (combo: number) => {
      const board = fill([19])
      for (let c = 3; c < 7; c++) board[19 * 10 + c] = 0
      return state({ board, combo, activePiece: { type: 'I', row: 0, col: 3, rotation: 0 } })
    }
    const first = updateGameState(clearState(0), [GameAction.HardDrop], 0)
    const ev1 = first.events.find((e) => e.type === 'line-clear')
    expect((ev1?.payload as { combo: number }).combo).toBe(1)
    const second = updateGameState(clearState(first.state.combo), [GameAction.HardDrop], 0)
    const ev2 = second.events.find((e) => e.type === 'line-clear')
    expect((ev2?.payload as { combo: number }).combo).toBe(2)

    const rows = [19]
    const r1 = renderer(); r1.onEvents([{ type: 'line-clear', payload: { count: 1, rows, combo: 1 } }])
    const r2 = renderer(); r2.onEvents([{ type: 'line-clear', payload: { count: 1, rows, combo: 3 } }])
    expect(r2.activeParticleCount).toBeGreaterThan(r1.activeParticleCount)
    expect(r2.activeFxCount).toBeGreaterThan(r1.activeFxCount)

    // A placement with no clear resets the engine combo, so the next clear is base intensity again.
    const miss = updateGameState(state({ combo: 2 }), [GameAction.HardDrop], 0)
    expect(miss.state.combo).toBe(0)
  })

  it('effects live outside input handling: renderer only exposes onEvents/tick (non-blocking)', () => {
    const r = renderer()
    r.onEvents([{ type: 'line-clear', payload: { count: 4, rows: [16, 17, 18, 19], combo: 6 } }])
    for (let i = 0; i < 120; i++) r.tick(16.7)
    expect(r.activeFxCount).toBe(0)
  })
})
