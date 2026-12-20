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

describe('background parallax vs fixed board (spec 20 C2)', () => {
  it('background sway moves over time', async () => {
    const { backgroundSway } = await import('../../renderer/background.js')
    expect(Math.abs(backgroundSway(0, 360) - backgroundSway(3000, 360))).toBeGreaterThan(1)
  })
  it('board position depends only on layout, never on time', async () => {
    const { computeLayout } = await import('../../layout/layout.js')
    expect(computeLayout(360, 640)).toEqual(computeLayout(360, 640))
  })
  it('board container stays put while background ticks', async () => {
    const { Container } = await import('pixi.js')
    const { BackgroundRenderer } = await import('../../renderer/background.js')
    const { BoardRenderer } = await import('../../renderer/boardRenderer.js')
    const stage = new Container()
    const bg = new BackgroundRenderer(stage)
    const board = new BoardRenderer(stage)
    bg.resize(360, 640)
    board.resize(24, 30, 40)
    const pos = (): number[] => stage.children[1]!.children.length ? [stage.children[1]!.x, stage.children[1]!.y] : []
    const before = pos()
    for (let i = 0; i < 50; i++) bg.tick(100)
    expect(pos()).toEqual(before)
    expect(before).toEqual([30, 40])
  })
})
