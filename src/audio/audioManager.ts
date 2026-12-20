/**
 * AudioManager — procedural SFX and dynamic soundtrack for the game.
 *
 * Wired exclusively through main.ts. Must not import from renderer/, input/
 * or ui/. Sound is synthesized with WebAudio (see synth.ts), so no audio
 * files are needed. Every call degrades silently if WebAudio is unavailable.
 */

import type { GameEvent, GameAction } from '../engine/types.js'
import { GameAction as GA } from '../engine/types.js'
import { Synth, type SfxName } from './synth.js'
import { isStreak } from './haptics.js'

export class AudioManager {
  private readonly synth: Synth
  private _muted = false
  /** Suppresses the lock SFX on the tick a hard drop was processed. */
  private _hardDropThisTick = false

  constructor(synth: Synth = new Synth()) {
    this.synth = synth
  }

  /** Player-intent actions that produce no engine event. Runs BEFORE the engine tick. */
  onAction(action: GameAction): void {
    if (this._muted) return
    switch (action) {
      case GA.MoveLeft:
      case GA.MoveRight:
        this.synth.sfx('move'); break
      case GA.RotateCW:
      case GA.RotateCCW:
        this.synth.sfx('rotate'); break
      case GA.SoftDrop:
        this.synth.sfx('softDrop'); break
      case GA.HardDrop:
        this._hardDropThisTick = true
        this.synth.sfx('hardDrop'); break
      default:
        break
    }
  }

  /** Engine events of one tick, AFTER the engine ran. */
  onEvents(events: GameEvent[]): void {
    const hadHardDrop = this._hardDropThisTick
    this._hardDropThisTick = false

    for (const event of events) {
      switch (event.type) {
        case 'piece-lock':
          if (!hadHardDrop && !this._muted) this.synth.sfx('lock')
          break
        case 'line-clear': {
          const p = event.payload as { count: number; combo?: number; backToBack?: boolean }
          if (this._muted) break
          this.synth.sfx(clearSound(p))
          break
        }
        case 'level-up': {
          const p = event.payload as { level?: number } | undefined
          if (p?.level !== undefined) this.synth.setLevel(p.level)
          if (!this._muted) this.synth.sfx('levelUp')
          break
        }
        case 'game-over':
          this.synth.stopMusic()
          if (!this._muted) this.synth.sfx('gameOver')
          break
        default:
          break
      }
    }
  }

  /** Set the level that drives soundtrack intensity (e.g. on restart: 1). */
  setLevel(level: number): void {
    this.synth.setLevel(level)
  }

  /**
   * Phase edges: playing → music runs (resumes after pause); paused → music
   * pauses; gameover / intro → music stops.
   */
  onPhaseChange(phase: string): void {
    switch (phase) {
      case 'playing':
        this.synth.startMusic(); break
      case 'paused':
        this.synth.pauseMusic(); break
      case 'gameover':
      case 'intro':
        this.synth.stopMusic()
        if (phase === 'intro') this.synth.setLevel(1)
        break
      default:
        break
    }
  }

  /** Separate volumes (0..1) for the soundtrack and the sound effects. */
  setVolumes(music: number, sfx: number): void {
    this.synth.setMusicVolume(music)
    this.synth.setSfxVolume(sfx)
  }

  mute(on: boolean): void {
    this._muted = on
    this.synth.setMuted(on)
  }

  isMuted(): boolean {
    return this._muted
  }
}

/** Streaks (combo ≥ 2 or back-to-back) get their own sound; otherwise by line count. */
export function clearSound(p: { count: number; combo?: number; backToBack?: boolean }): SfxName {
  if (isStreak(p)) return 'streak'
  if (p.count >= 4) return 'clear4'
  if (p.count === 3) return 'clear3'
  if (p.count === 2) return 'clear2'
  return 'clear1'
}
