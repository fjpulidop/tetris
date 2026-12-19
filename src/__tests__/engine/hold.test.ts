import { describe, it, expect } from 'vitest'
import { createGameState, updateGameState } from '../../engine/gameState.js'
import type { GameState } from '../../engine/gameState.js'
import { GameAction } from '../../engine/types.js'
import { getSpawnPosition } from '../../engine/pieces.js'

function playing(): GameState {
  return updateGameState(createGameState(), [GameAction.Start], 0).state
}

const hold = (s: GameState) => updateGameState(s, [GameAction.Hold], 0)

describe('hold', () => {
  it('C8: hold stores falling piece in HOLD and removes it from play', () => {
    const s = playing()
    const type = s.activePiece!.type
    const r = hold(s).state
    expect(r.holdPiece).toBe(type)
    expect(r.board).toEqual(s.board)
  })

  it('C11/C18: new game has empty hold and hold available', () => {
    const s = createGameState()
    expect(s.holdPiece).toBeNull()
    expect(s.holdUsed).toBe(false)
  })

  it('C12: first hold promotes NEXT and advances the queue', () => {
    const s = playing()
    const r = hold(s).state
    expect(r.activePiece!.type).toBe(s.nextPiece)
    expect(r.nextPiece).toBe(s.pieceBag[0] ?? r.nextPiece)
    expect(r.pieceBag.length).toBe(s.pieceBag.length === 0 ? 6 : s.pieceBag.length - 1)
  })

  it('C13: hold with stored piece swaps, queue untouched', () => {
    const s1 = hold(playing()).state
    const heldType = s1.holdPiece!
    const falling = s1.activePiece!.type
    const s2 = hold({ ...s1, holdUsed: false }).state
    expect(s2.activePiece!.type).toBe(heldType)
    expect(s2.holdPiece).toBe(falling)
    expect(s2.nextPiece).toBe(s1.nextPiece)
    expect(s2.pieceBag).toEqual(s1.pieceBag)
  })

  it('C14: second hold on same piece changes nothing', () => {
    const s1 = hold(playing()).state
    expect(hold(s1).state).toEqual(s1)
  })

  it('C15: hold available again after a piece locks', () => {
    const s1 = hold(playing()).state
    expect(s1.holdUsed).toBe(true)
    const s2 = updateGameState(s1, [GameAction.HardDrop], 0).state
    expect(s2.holdUsed).toBe(false)
    expect(hold(s2).state.holdUsed).toBe(true)
  })

  it('C15: hold available again after gravity lock', () => {
    let s = hold(playing()).state
    for (let i = 0; i < 400 && s.holdUsed; i++) s = updateGameState(s, [], 100).state
    expect(s.holdUsed).toBe(false)
  })

  it('C16: recovered piece spawns at rotation 0 and spawn coords', () => {
    const s = playing()
    const moved = updateGameState(s, [GameAction.RotateCW, GameAction.MoveLeft], 0).state
    const type = moved.activePiece!.type
    const s1 = hold(moved).state
    const s2 = hold({ ...s1, holdUsed: false }).state
    const spawn = getSpawnPosition(type)
    // swap back: original type returns, then swap again to recover it
    const s3 = hold({ ...s2, holdUsed: false }).state
    expect(s3.holdPiece).not.toBeNull()
    const recovered = [s2, s3].find(x => x.activePiece!.type === type)!.activePiece!
    expect(recovered.rotation).toBe(0)
    expect(recovered.row).toBe(spawn.row)
    expect(recovered.col).toBe(spawn.col)
  })

  it.each(['intro', 'paused', 'gameover'] as const)('C17: no hold in %s', phase => {
    const s: GameState = { ...playing(), phase }
    expect(updateGameState(s, [GameAction.Hold], 0).state).toEqual(s)
  })
})
