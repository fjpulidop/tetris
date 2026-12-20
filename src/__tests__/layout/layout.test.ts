import { describe, expect, it } from 'vitest'
import { computeLayout, fitsViewport, rectsOverlap, BOARD_COLUMNS, BOARD_ROW_COUNT } from '../../layout/layout.js'

const PHONES: [number, number][] = [[320, 568], [360, 640], [375, 667], [390, 844], [412, 915], [430, 932]]

describe('portrait layout (C2)', () => {
  it.each(PHONES)('%ix%i: full board, HUD strip and controls fit without scrolling', (w, h) => {
    const l = computeLayout(w, h)
    expect(l.mode).toBe('portrait')
    expect(l.board.width).toBe(l.cellSize * BOARD_COLUMNS)
    expect(l.board.height).toBe(l.cellSize * BOARD_ROW_COUNT)
    for (const r of [l.board, l.hudStrip!, l.controls!]) expect(fitsViewport(r, w, h)).toBe(true)
    expect(rectsOverlap(l.board, l.hudStrip!)).toBe(false)
    expect(rectsOverlap(l.board, l.controls!)).toBe(false)
    expect(rectsOverlap(l.hudStrip!, l.controls!)).toBe(false)
  })

  it('uses the side layout on desktop', () => {
    const l = computeLayout(1280, 800)
    expect(l.mode).toBe('side')
    expect(l.controls).toBeNull()
    expect(fitsViewport(l.board, 1280, 800)).toBe(true)
  })

  it('gesture zone covers the board but not the controls', () => {
    const l = computeLayout(390, 844)
    expect(rectsOverlap(l.gestureZone!, l.controls!)).toBe(false)
    expect(l.gestureZone!.y).toBe(l.board.y)
  })
})
