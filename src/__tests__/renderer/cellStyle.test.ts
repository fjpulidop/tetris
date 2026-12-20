// @vitest-environment node
import { Container, Graphics } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { drawBeveledCell, shadeColor } from '../../renderer/cellStyle.js'
import { HUD } from '../../ui/hud.js'
import { createGameState } from '../../engine/gameState.js'
import { computeLayout } from '../../layout/layout.js'

describe('relief cells (C4)', () => {
  it('shadeColor lightens and darkens', () => {
    expect(shadeColor(0x808080, 1)).toBe(0xffffff)
    expect(shadeColor(0x808080, -1)).toBe(0x000000)
  })

  it('a block is the base color plus lit and shaded edges', () => {
    const g = new Graphics()
    drawBeveledCell(g, 0, 0, 24, 0x00f0ff)
    const fills = g.context.instructions.filter((i) => i.action === 'fill').map((i) => (i.data as { style: { color: number } }).style.color)
    expect(fills[0]).toBe(0x00f0ff)
    expect(new Set(fills).size).toBe(5)
    expect(fills.some((c) => c > 0x00f0ff)).toBe(true)
  })
})

describe('compact HUD (C2)', () => {
  it('score area and next/hold boxes sit inside the portrait strip', () => {
    const l = computeLayout(360, 640)
    const hud = new HUD(new Container())
    hud.resize(l.cellSize, l.offsetX, l.offsetY, l.hudStrip)
    expect(hud.isCompact()).toBe(true)
    const { nextBox, holdBox } = hud.getLayout()
    for (const b of [nextBox, holdBox]) {
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.x + b.width).toBeLessThanOrEqual(l.hudStrip!.width)
      expect(b.y + b.height).toBeLessThanOrEqual(l.hudStrip!.height)
    }
    expect(nextBox.x).toBeGreaterThanOrEqual(holdBox.x + holdBox.width)
  })
})

describe('glass cells (spec 20 C1)', () => {
  const ops = (g: Graphics) => g.context.instructions.map((i) => i.action)

  it('block adds glass sheen, luminous rim and dark keyline strokes', () => {
    const g = new Graphics()
    drawBeveledCell(g, 0, 0, 24, 0xff2bd6)
    expect(ops(g).filter((a) => a === 'stroke').length).toBeGreaterThanOrEqual(2)
    const alphas = g.context.instructions
      .filter((i) => i.action === 'fill')
      .map((i) => (i.data as { style: { alpha: number } }).style.alpha)
    expect(alphas.some((a) => a < 1)).toBe(true) // translucent glass
  })

  it('HUD next/hold previews use the same glass block', () => {
    const container = new Container()
    const hud = new HUD(container)
    const l = computeLayout(360, 640)
    hud.resize(l.cellSize, l.offsetX, l.offsetY, l.hudStrip)
    hud.update({ ...createGameState(), holdPiece: 'T' })
    const previews = container.children.flatMap((c) => c.children ?? []).filter((c) => c instanceof Graphics) as Graphics[]
    const withStroke = previews.filter((p) => p.context.instructions.some((i) => i.action === 'stroke'))
    expect(withStroke.length).toBeGreaterThan(0)
  })
})
