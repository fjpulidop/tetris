/**
 * Brief decaying screen shake for a Tetris (4 lines cleared at once).
 *
 * Moves a target (any object with x/y, e.g. a PixiJS Container) by a small
 * random offset that decays linearly to zero, then restores the original
 * position. The shake ends by itself after SHAKE_DURATION_MS.
 *
 * Layer boundary: no imports (target is structural).
 */

import type { GameEvent } from '../engine/types.js'

export const SHAKE_DURATION_MS = 350
export const SHAKE_AMPLITUDE_PX = 8
/** Line count that triggers the shake. */
export const SHAKE_LINES = 4

export interface ShakeTarget {
  x: number
  y: number
}

export class ScreenShake {
  enabled: boolean
  private remainingMs = 0
  private baseX = 0
  private baseY = 0

  constructor(
    private readonly target: ShakeTarget,
    enabled = true,
    private readonly random: () => number = Math.random,
  ) {
    this.enabled = enabled
  }

  /** True while a shake is in progress. */
  isShaking(): boolean {
    return this.remainingMs > 0
  }

  /** Start a shake (no-op when disabled). */
  start(): void {
    if (!this.enabled) return
    if (this.remainingMs <= 0) {
      this.baseX = this.target.x
      this.baseY = this.target.y
    }
    this.remainingMs = SHAKE_DURATION_MS
  }

  /** Shake when the events contain a 4-line clear. */
  onEvents(events: GameEvent[]): void {
    for (const event of events) {
      if (event.type !== 'line-clear') continue
      const count = (event.payload as { count: number }).count
      if (count >= SHAKE_LINES) this.start()
    }
  }

  /** Disable (also cancels a running shake and restores position). */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) this.stop()
  }

  /** Advance by dtMs; call every render frame. */
  tick(dtMs: number): void {
    if (this.remainingMs <= 0) return
    this.remainingMs -= dtMs
    if (this.remainingMs <= 0) {
      this.stop()
      return
    }
    const amp = SHAKE_AMPLITUDE_PX * (this.remainingMs / SHAKE_DURATION_MS)
    this.target.x = this.baseX + (this.random() * 2 - 1) * amp
    this.target.y = this.baseY + (this.random() * 2 - 1) * amp
  }

  private stop(): void {
    if (this.remainingMs > 0 || this.target.x !== this.baseX || this.target.y !== this.baseY) {
      this.target.x = this.baseX
      this.target.y = this.baseY
    }
    this.remainingMs = 0
  }
}
