import { describe, it, expect } from 'vitest'
import { defaultCamera, project, screenToWell } from '../../renderer3d/camera.js'

const well = { width: 5, depth: 5, height: 12 }

describe('camera (C1 perspective)', () => {
  it('nearer points project larger than farther ones', () => {
    const cam = defaultCamera()
    const near = project([0, 0, 0], well, cam, 0, 0)
    const far = project([0, 0, 5], well, cam, 0, 0)
    expect(far.depth).toBeGreaterThan(near.depth)
    const wNear = Math.abs(project([1, 0, 0], well, cam, 0, 0).sx - near.sx)
    const wFar = Math.abs(project([1, 0, 5], well, cam, 0, 0).sx - far.sx)
    expect(wNear).toBeGreaterThan(wFar)
  })
  it('higher points appear higher on screen (smaller sy)', () => {
    const cam = defaultCamera()
    expect(project([2, 10, 2], well, cam, 0, 0).sy).toBeLessThan(project([2, 0, 2], well, cam, 0, 0).sy)
  })
  it('screen directions are opposite for left/right and rotate with the camera', () => {
    expect(screenToWell('right', 0)).toEqual([1, 0])
    expect(screenToWell('left', 0)).toEqual([-1, 0])
    expect(screenToWell('away', 0)).toEqual([0, 1])
    for (const q of [0, 1, 2, 3]) {
      const r = screenToWell('right', q)
      const l = screenToWell('left', q)
      expect([r[0] + l[0], r[1] + l[1]]).toEqual([0, 0])
      expect(Math.abs(r[0]) + Math.abs(r[1])).toBe(1)
    }
    expect(screenToWell('right', 1)).not.toEqual(screenToWell('right', 0))
  })
  it('screen direction matches the projected displacement for every yaw', () => {
    const origin = { width: 5, depth: 5, height: 12 }
    for (const q of [0, 1, 2, 3]) {
      const cam = { ...defaultCamera(), yawQuarter: q, pitch: 0 }
      const p0 = project([2.5, 5, 2.5], origin, cam, 0, 0)
      const move = (d: 'left' | 'right' | 'away' | 'toward') => {
        const [dx, dz] = screenToWell(d, q)
        return project([2.5 + dx, 5, 2.5 + dz], origin, cam, 0, 0)
      }
      expect(move('right').sx).toBeGreaterThan(p0.sx)
      expect(move('left').sx).toBeLessThan(p0.sx)
      expect(move('away').depth).toBeGreaterThan(p0.depth)
      expect(move('toward').depth).toBeLessThan(p0.depth)
      expect(Math.abs(move('away').sx - p0.sx)).toBeLessThan(1e-6)
    }
  })
})
