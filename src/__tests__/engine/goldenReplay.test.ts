import { describe, it, expect, vi, afterEach } from 'vitest'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'

/** Deterministic PRNG (mulberry32) replacing Math.random. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const A = GameAction
const SCRIPT: GameAction[][] = [
  [A.Start], [], [A.MoveLeft], [A.RotateCW], [A.HardDrop], [A.MoveRight], [A.HardDrop],
  [A.Pause], [], [A.Pause], [A.Hold], [A.HardDrop], [A.RotateCCW], [A.MoveLeft],
  [A.HardDrop], [A.Start], [A.Pause], [A.Pause], [A.HardDrop], [A.MoveRight], [A.HardDrop],
  [A.SoftDrop], [A.SoftDrop], [A.HardDrop], [A.MoveLeft], [A.MoveLeft], [A.HardDrop],
]

function runTrace(): string[] {
  vi.spyOn(Math, 'random').mockImplementation(seeded(12345))
  let state = createGameState()
  const trace: string[] = []
  for (const actions of SCRIPT) {
    state = updateGameState(state, actions, 16.667).state
    trace.push(
      [state.phase, state.score, state.level, state.lines, Array.from(state.board).join('')].join('|'),
    )
  }
  // fresh restart path (what R / restart does): new state + Start
  state = updateGameState(createGameState(), [A.Start], 0).state
  trace.push([state.phase, state.score, state.level, state.lines, Array.from(state.board).join('')].join('|'))
  return trace
}

function digest(trace: string[]): number {
  let h = 2166136261
  for (const ch of trace.join('\n')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  return h
}

describe('golden replay: gameplay unchanged by the synthwave redesign (C7)', () => {
  afterEach(() => { vi.restoreAllMocks() })
  it('seeded scripted run (pause/resume, restart) matches the pre-redesign engine', () => {
    const trace = runTrace()
    expect(trace).toHaveLength(SCRIPT.length + 1)
    expect(digest(trace)).toBe(GOLDEN)
  })
  it('is deterministic across runs', () => {
    expect(digest(runTrace())).toBe(digest(runTrace()))
  })
})

// Captured from the unmodified engine (src/engine untouched by this change).
const GOLDEN = 19926637
