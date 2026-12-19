import { describe, it, expect } from 'vitest'
import { ScreenShake, SHAKE_DURATION_MS, SHAKE_AMPLITUDE_PX } from '../../renderer/screenShake.js'
import type { GameEvent } from '../../engine/types.js'

const clear = (count: number): GameEvent => ({ type: 'line-clear', payload: { count } }) as GameEvent

function make(enabled = true) {
  const target = { x: 10, y: 20 }
  let n = 0
  const rnd = () => (n++ % 2 === 0 ? 1 : 0) // alternates +amp / -amp
  return { target, shake: new ScreenShake(target, enabled, rnd) }
}

describe('ScreenShake', () => {
  it('a 4-line clear shakes, stays within amplitude, and ends by itself restoring position', () => {
    const { target, shake } = make()
    shake.onEvents([clear(4)])
    expect(shake.isShaking()).toBe(true)
    shake.tick(16)
    expect(target.x !== 10 || target.y !== 20).toBe(true)
    expect(Math.abs(target.x - 10)).toBeLessThanOrEqual(SHAKE_AMPLITUDE_PX)
    for (let t = 16; t < SHAKE_DURATION_MS + 50; t += 16) shake.tick(16)
    expect(shake.isShaking()).toBe(false)
    expect(target).toEqual({ x: 10, y: 20 })
  })

  it.each([1, 2, 3])('a %i-line clear does not shake', (count) => {
    const { target, shake } = make()
    shake.onEvents([clear(count)])
    shake.tick(16)
    expect(shake.isShaking()).toBe(false)
    expect(target).toEqual({ x: 10, y: 20 })
  })

  it('does not shake when disabled', () => {
    const { target, shake } = make(false)
    shake.onEvents([clear(4)])
    shake.tick(16)
    expect(shake.isShaking()).toBe(false)
    expect(target).toEqual({ x: 10, y: 20 })
  })

  it('disabling mid-shake stops it and restores position', () => {
    const { target, shake } = make()
    shake.onEvents([clear(4)])
    shake.tick(16)
    shake.setEnabled(false)
    expect(shake.isShaking()).toBe(false)
    expect(target).toEqual({ x: 10, y: 20 })
  })
})
