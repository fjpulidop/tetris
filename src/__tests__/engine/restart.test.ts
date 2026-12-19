import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import { freshGame, tickGame } from '../../engine/restart.js'
import { GameAction } from '../../engine/types.js'
import { restartConfirmStep } from '../../ui/restartConfirm.js'

function playedGame() {
  let s = updateGameState(createGameState(), [GameAction.Start], 0).state
  s = updateGameState(s, [GameAction.HardDrop], 16).state
  s = updateGameState(s, [GameAction.MoveLeft], 16).state
  return { ...s, score: 1234, lines: 7 }
}

describe('restart flow on engine state', () => {
  it('C2: while the prompt is open ticks and actions change nothing', () => {
    const s = playedGame()
    let cur = s
    for (let i = 0; i < 200; i++) {
      cur = tickGame(cur, [GameAction.MoveLeft, GameAction.HardDrop, GameAction.RotateCW], 16, true).state
    }
    expect(cur).toBe(s)
    // sanity: unfrozen, the same ticks do change the game
    const moved = tickGame(s, [GameAction.HardDrop], 16, false).state
    expect(moved).not.toEqual(s)
  })

  it('C3: R then S gives an empty board with score and lines at zero', () => {
    let s = playedGame()
    expect(s.board.some((c) => c !== 0)).toBe(true)
    let open = false
    let step = restartConfirmStep(open, 'KeyR', s.phase)
    open = step.open
    step = restartConfirmStep(open, 'KeyS', s.phase)
    expect(step.restart).toBe(true)
    s = freshGame(s.mode)
    expect(s.phase).toBe('playing')
    expect(s.score).toBe(0)
    expect(s.lines).toBe(0)
    expect(s.board.every((c) => c === 0)).toBe(true)
  })

  it('C3: sprint restart is a fresh sprint with the stopwatch at zero', () => {
    const s = freshGame('sprint')
    expect(s.mode).toBe('sprint')
    expect(s.elapsedMs).toBe(0)
  })

  it('C4: R then N leaves board, piece and score identical, and play resumes', () => {
    const before = playedGame()
    let step = restartConfirmStep(false, 'KeyR', before.phase)
    const frozen = tickGame(before, [GameAction.MoveRight], 16, step.open).state
    step = restartConfirmStep(step.open, 'KeyN', before.phase)
    expect(step.restart).toBe(false)
    expect(step.open).toBe(false)
    expect(frozen.board).toEqual(before.board)
    expect(frozen.activePiece).toEqual(before.activePiece)
    expect(frozen.score).toBe(1234)
    const after = tickGame(frozen, [GameAction.MoveRight], 16, step.open).state
    expect(after.activePiece).not.toEqual(before.activePiece)
  })
})
