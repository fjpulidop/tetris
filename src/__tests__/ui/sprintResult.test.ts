import { describe, it, expect, vi } from 'vitest'
vi.mock('pixi.js', () => {
  class C {
    children: C[] = []
    x = 0
    y = 0
    eventMode = 'none'
    cursor = 'default'
    private l: Record<string, Array<() => void>> = {}
    addChild(c: C) { this.children.push(c); return c }
    removeChild(c: C) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c }
    on(e: string, h: () => void) { (this.l[e] ??= []).push(h); return this }
    emit(e: string) { for (const h of this.l[e] ?? []) h() }
  }
  class G extends C {
    clear() { return this }
    rect() { return this }
    roundRect() { return this }
    fill() { return this }
  }
  class T extends C {
    text: string
    anchor = { set: () => undefined }
    constructor(o: { text?: string }) { super(); this.text = o.text ?? '' }
  }
  class S { constructor(o: object) { Object.assign(this, o) } }
  return { Container: C, Graphics: G, Text: T, TextStyle: S }
})
import { Container } from 'pixi.js'
import { SprintResultOverlay, formatSprintResult } from '../../ui/sprintResult.js'

describe('Sprint result', () => {
  it('C12: shows final time, best time, record flag', () => {
    const f = formatSprintResult({ timeMs: 83456, bestMs: 83456, isRecord: true })
    expect(f.lines).toEqual(['TIME 01:23.45', 'BEST 01:23.45', 'NEW RECORD!'])
  })

  it('C17: no record line when not a record', () => {
    const f = formatSprintResult({ timeMs: 90000, bestMs: 83456, isRecord: false })
    expect(f.lines.join('\n')).not.toContain('RECORD')
    expect(f.lines[1]).toBe('BEST 01:23.45')
  })

  it('C7: top-out shows no time', () => {
    const f = formatSprintResult({ timeMs: null, bestMs: null, isRecord: false })
    expect(f.title).toBe('TOP OUT')
    expect(f.lines.join('\n')).not.toContain('TIME')
  })

  it('C12/C16: RETRY and MENU buttons and keys call their callbacks', () => {
    const stage = new Container()
    const o = new SprintResultOverlay(stage as never)
    const retry = vi.fn()
    const menu = vi.fn()
    o.onRetry = retry
    o.onReturnToMenu = menu
    o.show({ timeMs: 1000, bestMs: 1000, isRecord: true })
    const root = (stage as any).children[0]
    const btns = root.children.filter((c: any) => c.eventMode === 'static')
    expect(btns.map((b: any) => b.children[1].text)).toEqual(['RETRY', 'MENU'])
    btns[0].emit('pointerup')
    btns[1].emit('pointerup')
    expect(retry).toHaveBeenCalledTimes(1)
    expect(menu).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
    expect(retry).toHaveBeenCalledTimes(2)
    expect(menu).toHaveBeenCalledTimes(2)
    o.hide()
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }))
    expect(retry).toHaveBeenCalledTimes(2)
  })
})
