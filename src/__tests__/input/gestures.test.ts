import { describe, expect, it } from 'vitest'
import { GestureRecognizer, attachGestures } from '../../input/gestures.js'
import { GameAction } from '../../engine/types.js'

const C = 30

describe('GestureRecognizer (C1/C3)', () => {
  it('tap rotates', () => {
    const g = new GestureRecognizer(C)
    g.down(100, 100, 0)
    expect(g.up(102, 101, 120)).toEqual([GameAction.RotateCW])
  })

  it('drag moves one column per cell travelled, both ways', () => {
    const g = new GestureRecognizer(C)
    g.down(100, 100, 0)
    expect(g.move(100 + C * 0.9 * 2 + 1, 102, 50)).toEqual([GameAction.MoveRight, GameAction.MoveRight])
    expect(g.move(100 + C * 0.9 * 1 + 1, 102, 80)).toEqual([GameAction.MoveLeft])
    expect(g.up(130, 102, 400)).toEqual([])
  })

  it('does not move on small jitter', () => {
    const g = new GestureRecognizer(C)
    g.down(100, 100, 0)
    expect(g.move(105, 103, 20)).toEqual([])
  })

  it('quick swipe down hard-drops; quick swipe up holds', () => {
    const g = new GestureRecognizer(C)
    g.down(100, 100, 0)
    g.move(100, 190, 80)
    expect(g.up(100, 190, 150)).toContain(GameAction.HardDrop)
    g.down(100, 200, 1000)
    g.move(100, 110, 1080)
    expect(g.up(100, 110, 1150)).toEqual([GameAction.Hold])
  })

  it('slow drag down soft-drops per cell and does not hard-drop', () => {
    const g = new GestureRecognizer(C)
    g.down(100, 100, 0)
    expect(g.move(100, 100 + C * 2 + 1, 600)).toEqual([GameAction.SoftDrop, GameAction.SoftDrop])
    expect(g.up(100, 100 + C * 2 + 1, 700)).toEqual([])
  })

  it('attachGestures only tracks touches inside the zone when enabled', () => {
    const listeners: Record<string, (e: PointerEvent) => void> = {}
    const target = {
      addEventListener: (t: string, l: (e: PointerEvent) => void) => { listeners[t] = l },
      removeEventListener: () => {},
    }
    const out: GameAction[] = []
    let enabled = true
    attachGestures(target, new GestureRecognizer(C), (_x, y) => y < 500, () => enabled, (a) => out.push(a))
    const ev = (x: number, y: number, t: number) => ({ clientX: x, clientY: y, pointerId: 1, timeStamp: t }) as PointerEvent
    listeners.pointerdown!(ev(50, 600, 0)); listeners.pointerup!(ev(50, 600, 50))
    enabled = false
    listeners.pointerdown!(ev(50, 100, 100)); listeners.pointerup!(ev(50, 100, 150))
    expect(out).toEqual([])
    enabled = true
    listeners.pointerdown!(ev(50, 100, 200)); listeners.pointerup!(ev(50, 100, 250))
    expect(out).toEqual([GameAction.RotateCW])
  })
})
