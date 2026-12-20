/**
 * Screen transitions (menu ↔ game ↔ pause ↔ results).
 *
 * Fades are alpha-only: nothing moves or scales, so controls are never
 * clipped on small portrait screens. A guard drops duplicate navigation
 * actions (Start/Pause) while a transition is running, so a double tap or a
 * key repeat cannot fire the same navigation twice.
 */

import { GameAction } from '../engine/types.js'

/** Duration of a screen fade, ms. */
export const TRANSITION_MS = 220

/** Actions that navigate between screens; ignored while a transition runs. */
const NAV_ACTIONS: ReadonlySet<GameAction> = new Set([GameAction.Start, GameAction.Pause])

export class TransitionGuard {
  private until = 0

  /** Start a transition lasting `ms` from `now`. */
  begin(now: number, ms: number = TRANSITION_MS): void {
    this.until = Math.max(this.until, now + ms)
  }

  isActive(now: number): boolean {
    return now < this.until
  }

  /** Remove navigation actions while a transition is active; gameplay actions pass. */
  filter(actions: GameAction[], now: number): GameAction[] {
    if (!this.isActive(now)) return actions
    return actions.filter((a) => !NAV_ACTIONS.has(a))
  }
}

/** Alpha 0→1 over `ms`, clamped. */
export function fadeAlpha(elapsedMs: number, ms: number = TRANSITION_MS): number {
  if (ms <= 0) return 1
  return Math.min(1, Math.max(0, elapsedMs / ms))
}

interface FadeTarget { alpha: number }

/** Fades registered targets in from transparent; finished fades are dropped. */
export class FadeManager {
  private items: { target: FadeTarget; elapsed: number; ms: number }[] = []

  fadeIn(target: FadeTarget, ms: number = TRANSITION_MS): void {
    target.alpha = 0
    this.items = this.items.filter((i) => i.target !== target)
    this.items.push({ target, elapsed: 0, ms })
  }

  tick(deltaMs: number): void {
    for (const i of this.items) {
      i.elapsed += deltaMs
      i.target.alpha = fadeAlpha(i.elapsed, i.ms)
    }
    this.items = this.items.filter((i) => i.elapsed < i.ms)
  }

  get activeCount(): number {
    return this.items.length
  }
}
