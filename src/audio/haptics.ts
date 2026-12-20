/**
 * Haptics — vibration on line clears via the Vibration API.
 * Silent no-op where navigator.vibrate is missing or throws.
 */
import type { GameEvent } from '../engine/types.js'

export function clearPattern(count: number, streak: boolean): number[] {
  if (streak) return [40, 30, 40, 30, 80]
  if (count >= 4) return [120]
  if (count === 3) return [70]
  if (count === 2) return [45]
  return [25]
}

export class Haptics {
  constructor(private readonly nav: { vibrate?: (p: number | number[]) => boolean } | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined) {}

  isSupported(): boolean { return typeof this.nav?.vibrate === 'function' }

  vibrate(pattern: number[]): boolean {
    if (!this.isSupported()) return false
    try { return this.nav!.vibrate!(pattern) !== false } catch { return false }
  }

  onEvents(events: GameEvent[]): void {
    for (const e of events) {
      if (e.type !== 'line-clear') continue
      const p = e.payload as { count: number; combo?: number; backToBack?: boolean }
      this.vibrate(clearPattern(p.count, isStreak(p)))
    }
  }
}

export function isStreak(p: { combo?: number; backToBack?: boolean }): boolean {
  return (p.combo ?? 0) >= 2 || p.backToBack === true
}
