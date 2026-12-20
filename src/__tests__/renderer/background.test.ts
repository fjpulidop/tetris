import { describe, it, expect } from 'vitest'
import { gridLinePositions } from '../../renderer/background.js'

describe('synthwave background grid', () => {
  it('horizon grid lines sit at different positions 1 s apart (C2)', () => {
    for (const t0 of [0, 137, 5000]) {
      const a = gridLinePositions(t0)
      const b = gridLinePositions(t0 + 1000)
      expect(b.some((v, i) => Math.abs(v - a[i]!) > 1e-6)).toBe(true)
    }
  })
  it('positions stay within the floor (0..1)', () => {
    for (const v of gridLinePositions(1234)) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})
