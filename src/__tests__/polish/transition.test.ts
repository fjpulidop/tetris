import { describe, it, expect } from 'vitest'
import { GameAction } from '../../engine/types.js'
import { TransitionGuard, FadeManager, fadeAlpha, TRANSITION_MS } from '../../ui/transition.js'
import { menuButtonLayout } from '../../ui/mainMenu.js'

describe('C1 transitions', () => {
  it('drops duplicate Start/Pause during a transition, keeps gameplay actions', () => {
    const g = new TransitionGuard()
    g.begin(1000)
    const acts = [GameAction.Start, GameAction.Pause, GameAction.MoveLeft, GameAction.HardDrop]
    expect(g.filter(acts, 1100)).toEqual([GameAction.MoveLeft, GameAction.HardDrop])
    expect(g.filter(acts, 1000 + TRANSITION_MS)).toEqual(acts)
  })

  it('fade is alpha-only, monotonic, ends at 1 and drops finished items', () => {
    expect(fadeAlpha(0)).toBe(0)
    expect(fadeAlpha(TRANSITION_MS / 2)).toBeCloseTo(0.5)
    expect(fadeAlpha(TRANSITION_MS * 5)).toBe(1)
    const t = { alpha: 1, x: 5, scale: 1 }
    const f = new FadeManager()
    f.fadeIn(t)
    expect(t.alpha).toBe(0)
    f.tick(TRANSITION_MS)
    expect(t.alpha).toBe(1)
    expect(t.x).toBe(5)
    expect(f.activeCount).toBe(0)
  })

  it.each([480, 568, 640, 740, 900])('menu buttons fit vertically at height %i', (h) => {
    const { startY, step } = menuButtonLayout(h, 5)
    const lastBottom = startY + step * 4 + 26
    expect(lastBottom).toBeLessThanOrEqual(h)
    expect(step).toBeGreaterThanOrEqual(58)
  })
})
