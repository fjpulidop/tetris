/** HUD layout/hold tests with a lightweight pixi mock. */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
vi.mock('pixi.js', () => {
  class MockContainer {
    children: MockContainer[] = []
    x = 0
    y = 0
    width = 0
    height = 0
    visible = true
    eventMode: string = 'none'
    cursor: string = 'default'
    private _listeners: Record<string, Array<() => void>> = {}

    addChild(child: MockContainer): MockContainer {
      this.children.push(child)
      return child
    }

    removeChild(child: MockContainer): MockContainer {
      const idx = this.children.indexOf(child)
      if (idx !== -1) this.children.splice(idx, 1)
      return child
    }

    on(event: string, handler: () => void): this {
      if (!this._listeners[event]) this._listeners[event] = []
      this._listeners[event]!.push(handler)
      return this
    }

    emit(event: string): void {
      for (const h of this._listeners[event] ?? []) h()
    }
  }

  class MockGraphics extends MockContainer {
    alpha = 1
    clear(): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    rect(...args: number[]): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    roundRect(...args: number[]): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fill(opts: unknown): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    poly(...args: unknown[]): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    circle(...args: number[]): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    stroke(opts?: unknown): this { return this }
  }

  class MockText extends MockContainer {
    text = ''
    anchor = { x: 0, y: 0 }
    style: Record<string, unknown> = {}
    constructor(opts: { text?: string; style?: Record<string, unknown> }) {
      super()
      this.text = opts.text ?? ''
      this.style = opts.style ?? {}
    }
  }

  class MockTextStyle {
    fill: unknown
    fontSize?: number
    fontFamily?: string
    fontWeight?: string
    letterSpacing?: number
    constructor(opts: Record<string, unknown>) { Object.assign(this, opts) }
  }

  return {
    Container: MockContainer,
    Graphics: MockGraphics,
    Text: MockText,
    TextStyle: MockTextStyle,
  }
})

import { Container, Text } from 'pixi.js'
import { HUD } from '../../ui/hud.js'
import { createGameState } from '../../engine/gameState.js'

function makeHud() {
  const hud = new HUD(new Container() as never)
  hud.resize(30, 10, 20)
  return hud
}

describe('HUD hold box', () => {
  it('C10: HOLD box is above NEXT box and labelled HOLD', () => {
    const l = makeHud().getLayout()
    expect(l.holdLabel).toBe('HOLD')
    expect(l.nextLabel).toBe('NEXT')
    expect(l.holdBox.y + l.holdBox.height).toBeLessThan(l.nextBox.y)
  })

  it('C11: empty hold renders without error and box exists', () => {
    const hud = makeHud()
    expect(() => hud.update(createGameState())).not.toThrow()
    expect(hud.getLayout().holdBox.height).toBeGreaterThan(0)
  })

  it('draws held piece when hold is set', () => {
    const hud = makeHud()
    expect(() => hud.update({ ...createGameState(), holdPiece: 'T' })).not.toThrow()
  })
})

describe('HUD piece counters', () => {
  it('C1/C2: seven rows I,O,T,S,Z,J,L, zero at start', () => {
    const hud = makeHud()
    hud.update(createGameState())
    const rows = hud.getCountTexts()
    expect(rows).toHaveLength(7)
    expect(rows.map((r) => r.trim().split(/\s+/))).toEqual(
      ['I', 'O', 'T', 'S', 'Z', 'J', 'L'].map((t) => [t, '0']),
    )
  })

  it('C3: row text follows the counts', () => {
    const hud = makeHud()
    hud.update({ ...createGameState(), pieceCounts: { I: 0, O: 0, T: 12, S: 0, Z: 0, J: 0, L: 0 } })
    expect(hud.getCountTexts()[2]!.trim()).toBe('T   12')
  })
})

describe('HUD sprint', () => {
  function texts(hud: HUD): string[] {
    const out: string[] = []
    const walk = (n: any) => { if (typeof n.text === 'string') out.push(n.text); (n.children ?? []).forEach(walk) }
    walk((hud as any).container)
    return out
  }

  it('C2/C14/C15: shows x/40 progress and an mm:ss.cc timer in sprint', () => {
    const hud = makeHud()
    hud.update({ ...createGameState('sprint'), lines: 7, elapsedMs: 83456 })
    const t = texts(hud)
    expect(t).toContain('7/40')
    expect(t).toContain('01:23.45')
    expect((hud as any).timerText.visible).toBe(true)
  })

  it('C18: counter never exceeds 40', () => {
    const hud = makeHud()
    hud.update({ ...createGameState('sprint'), lines: 43 })
    expect(texts(hud)).toContain('40/40')
  })

  it('C2: timer starts at 00:00.00', () => {
    const hud = makeHud()
    hud.update(createGameState('sprint'))
    expect(texts(hud)).toContain('00:00.00')
    expect(texts(hud)).toContain('0/40')
  })

  it('C8: normal mode HUD shows plain lines and no timer', () => {
    const hud = makeHud()
    hud.update({ ...createGameState(), lines: 7 })
    expect(texts(hud)).toContain('7')
    expect(texts(hud)).not.toContain('7/40')
    expect((hud as any).timerText.visible).toBe(false)
  })

  it('C16: switching mode with the same line count refreshes the label', () => {
    const hud = makeHud()
    hud.update(createGameState())
    hud.update(createGameState('sprint'))
    expect(texts(hud)).toContain('0/40')
  })
})

describe('HUD combo notice', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('C3: displays the combo beside the board and expires after the latest clear', () => {
    const stage = new Container()
    const hud = new HUD(stage)
    hud.resize(30, 150, 40)
    const [panel] = stage.children
    const notice = panel?.children.find(child => child instanceof Text && child.text === '')
    if (!panel || !(notice instanceof Text)) throw new Error('Expected the combo notice in the HUD panel')

    hud.updateCombo(1)
    expect(notice.visible).toBe(false)

    hud.updateCombo(2)
    expect(notice).toMatchObject({ text: 'COMBO x2', visible: true })
    expect(notice.anchor.x).toBe(1)
    expect(150 - (panel.x + notice.x)).toBe(8)
    expect(panel.y + notice.y).toBe(40 + 30)

    // Board layout at 390 × 844.
    hud.resize(10, 145, 322)
    expect(145 - (panel.x + notice.x)).toBe(8)
    expect(panel.y + notice.y).toBe(322 + 10)

    vi.advanceTimersByTime(900)

    hud.updateCombo(3)
    expect(notice).toMatchObject({ text: 'COMBO x3', visible: true })
    vi.advanceTimersByTime(1199)
    hud.updateCombo(3)
    expect(notice.visible).toBe(true)
    vi.advanceTimersByTime(1)
    expect(notice.visible).toBe(false)

    hud.updateCombo(4)
    expect(notice).toMatchObject({ text: 'COMBO x4', visible: true })
    hud.updateCombo(0)
    expect(notice.visible).toBe(false)
  })
})

describe('HUD T-SPIN / B2B notices', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function setup() {
    const stage = new Container()
    const hud = new HUD(stage)
    hud.resize(30, 150, 40)
    const [panel] = stage.children
    const find = (label: string) => {
      const n = panel?.children.find((c) => c instanceof Text && c.text === label)
      if (!(n instanceof Text)) throw new Error(`missing ${label}`)
      return n
    }
    return { hud, tSpin: find('T-SPIN'), b2b: find('B2B') }
  }

  it('C6: notices show together, vanish after ~2 s and restart when retriggered', () => {
    const { hud, tSpin, b2b } = setup()
    expect(tSpin.visible).toBe(false)
    expect(b2b.visible).toBe(false)

    hud.showPlayNotices([
      { type: 'piece-lock', payload: { tSpin: true } },
      { type: 'line-clear', payload: { count: 2, rows: [], tSpin: true, backToBack: true } },
    ])
    expect(tSpin.visible && b2b.visible).toBe(true)

    vi.advanceTimersByTime(1500)
    hud.showTSpin() // restarts only the T-SPIN timer
    vi.advanceTimersByTime(499)
    expect(tSpin.visible).toBe(true)
    expect(b2b.visible).toBe(true)
    vi.advanceTimersByTime(1)
    expect(b2b.visible).toBe(false)
    expect(tSpin.visible).toBe(true)
    vi.advanceTimersByTime(1500)
    expect(tSpin.visible).toBe(false)
  })

  it('ignores events without T-Spin or B2B', () => {
    const { hud, tSpin, b2b } = setup()
    hud.showPlayNotices([
      { type: 'piece-lock', payload: { tSpin: false } },
      { type: 'line-clear', payload: { count: 1, rows: [], tSpin: false, backToBack: false } },
    ])
    expect(tSpin.visible || b2b.visible).toBe(false)
  })

  it('stacks below the combo notice, right-aligned to the board', () => {
    const { tSpin, b2b } = setup()
    expect(tSpin.anchor.x).toBe(1)
    expect(b2b.y - tSpin.y).toBe(30)
    expect(tSpin.y).toBeGreaterThan(40)
  })
})

describe('HUD level progress bar', () => {
  const at = (lines: number, extra: Record<string, unknown> = {}) =>
    ({ ...createGameState(), lines, level: Math.floor(lines / 10) + 1, ...extra }) as ReturnType<typeof createGameState>

  it('C1: bar sits below LEVEL value and above LINES label', () => {
    const hud = makeHud() as any
    hud.update(createGameState())
    const p = hud.getLevelProgress()
    expect(p.visible).toBe(true)
    expect(p.y).toBeGreaterThan(hud.levelValue.y)
    expect(p.y + 6).toBeLessThan(hud.linesLabel.y)
  })

  it('C2: 0 lines empty, 3 lines is 3 of 10', () => {
    const hud = makeHud()
    hud.update(at(0))
    expect(hud.getLevelProgress()).toMatchObject({ filled: 0, total: 10 })
    hud.update(at(3))
    expect(hud.getLevelProgress()).toMatchObject({ filled: 3, total: 10 })
  })

  it('C3: line 10 levels up and empties the bar', () => {
    const hud = makeHud()
    hud.update(at(9))
    expect(hud.getLevelProgress().filled).toBe(9)
    hud.update(at(10))
    expect(hud.getLevelProgress().filled).toBe(0)
  })

  it('C4: 25 lines is level 3 with 5 of 10', () => {
    const hud = makeHud() as any
    const s = at(25)
    expect(s.level).toBe(3)
    hud.update(s)
    expect(hud.getLevelProgress().filled).toBe(5)
  })

  it('C5: new game empties the bar', () => {
    const hud = makeHud()
    hud.update(at(7))
    hud.update(createGameState())
    expect(hud.getLevelProgress().filled).toBe(0)
  })

  it('hidden in SPRINT', () => {
    const hud = makeHud()
    hud.update(at(3, { mode: 'sprint' }))
    expect(hud.getLevelProgress().visible).toBe(false)
    hud.update(at(3))
    expect(hud.getLevelProgress().visible).toBe(true)
  })
})
