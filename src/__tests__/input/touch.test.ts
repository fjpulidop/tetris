// @vitest-environment node
import { Container } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { TouchInput, TOUCH_BUTTONS } from '../../input/touch.js'
import { GameAction } from '../../engine/types.js'
import { ARR_MS, DAS_MS } from '../../input/keyboard.js'
import { computeLayout, fitsViewport, rectsOverlap } from '../../layout/layout.js'

function make() {
  const stage = new Container()
  const l = computeLayout(390, 844)
  const t = new TouchInput(stage, l.controls!)
  const root = stage.children[0] as Container
  const press = (i: number) => root.children[i]!.emit('pointerdown', { stopPropagation() {} } as never)
  const release = (i: number) => root.children[i]!.emit('pointerup', {} as never)
  return { t, press, release, l }
}

describe('TouchInput (C1)', () => {
  it('offers move, rotate, drop, hold and pause as touch buttons', () => {
    const actions = TOUCH_BUTTONS.map((b) => b.action)
    for (const a of [GameAction.MoveLeft, GameAction.MoveRight, GameAction.RotateCW, GameAction.RotateCCW,
      GameAction.HardDrop, GameAction.SoftDrop, GameAction.Hold, GameAction.Pause]) expect(actions).toContain(a)
  })

  it('buttons are thumb-sized and stay inside the controls band', () => {
    const { t, l } = make()
    for (const { rect } of t.getButtonRects()) {
      expect(rect.width).toBeGreaterThanOrEqual(44)
      expect(rect.height).toBeGreaterThanOrEqual(44)
      expect(fitsViewport(rect, 390, 844)).toBe(true)
      expect(rectsOverlap(rect, l.board)).toBe(false)
    }
  })

  it('a press fires once; held left repeats with DAS/ARR, not every tick', () => {
    const { t, press, release } = make()
    const left = TOUCH_BUTTONS.findIndex((b) => b.action === GameAction.MoveLeft)
    press(left)
    expect(t.flush()).toEqual([GameAction.MoveLeft])
    let n = 0
    for (let ms = 0; ms < DAS_MS - 20; ms += 16) n += t.getHeldActions(16).length
    expect(n).toBe(0)
    n = 0
    for (let ms = 0; ms < 1000; ms += 16) n += t.getHeldActions(16).length
    expect(n).toBeGreaterThan(5)
    expect(n).toBeLessThanOrEqual(Math.ceil(1000 / ARR_MS) + 2)
    release(left)
    expect(t.getHeldActions(16)).toEqual([])
  })

  it('pause button and gesture actions are buffered', () => {
    const { t, press } = make()
    press(TOUCH_BUTTONS.findIndex((b) => b.action === GameAction.Pause))
    t.enqueue(GameAction.HardDrop)
    expect(t.flush()).toEqual([GameAction.Pause, GameAction.HardDrop])
  })
})
