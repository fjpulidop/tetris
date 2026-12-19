/**
 * Unit tests for GameOverOverlay.
 *
 * GameOverOverlay depends on PixiJS Container/Graphics/Text. We use a
 * lightweight manual mock so these tests run in jsdom without WebGL.
 *
 * vi.mock() factories are hoisted to the top of the file by Vitest, so all
 * mock class definitions MUST live inside the factory closure — not at module
 * scope.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// All mock classes are defined INSIDE the factory (hoisting requirement).
// ---------------------------------------------------------------------------
vi.mock('pixi.js', () => {
  class MockContainer {
    children: MockContainer[] = []
    x = 0
    y = 0
    width = 0
    height = 0
    alpha = 1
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
    clear(): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    rect(...args: number[]): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    roundRect(...args: number[]): this { return this }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fill(opts: unknown): this { return this }
  }

  class MockText extends MockContainer {
    text = ''
    style: Record<string, unknown> = {}
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    anchor = { set: (x: number, y?: number) => undefined }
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

// Import the mocked pixi.js so we can construct stages in tests.
import { Container as PixiContainer } from 'pixi.js'

// Import AFTER mock registration.
import { GameOverOverlay } from '../../ui/gameOverOverlay.js'

// ---------------------------------------------------------------------------
// Type-only interface for the mock container shape.
// ---------------------------------------------------------------------------
interface FakeContainer {
  children: FakeContainer[]
  x: number
  y: number
  width: number
  height: number
  alpha: number
  eventMode: string
  cursor: string
  text?: string
  style?: Record<string, unknown>
  addChild(c: FakeContainer): FakeContainer
  removeChild(c: FakeContainer): FakeContainer
  on(event: string, h: () => void): FakeContainer
  emit(event: string): void
}

function makeStage(): FakeContainer {
  return new PixiContainer() as unknown as FakeContainer
}

// ---------------------------------------------------------------------------
// Tree-walking helpers
// ---------------------------------------------------------------------------

/** Collect all nodes in the subtree that have eventMode === 'static'. */
function collectInteractives(root: FakeContainer): FakeContainer[] {
  const results: FakeContainer[] = []
  function walk(node: FakeContainer) {
    if (node.eventMode === 'static') results.push(node)
    for (const child of node.children) walk(child)
  }
  walk(root)
  return results
}

/** Collect all nodes that have a non-undefined text property (MockText nodes). */
function collectTexts(root: FakeContainer): FakeContainer[] {
  const results: FakeContainer[] = []
  function walk(node: FakeContainer) {
    if (node.text !== undefined) results.push(node)
    for (const child of node.children) walk(child)
  }
  walk(root)
  return results
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GameOverOverlay — construction', () => {
  it('does NOT add any child to stage on construction (hidden by default)', () => {
    const stage = makeStage()
    new GameOverOverlay(stage as never)
    expect(stage.children).toHaveLength(0)
  })
})

describe('GameOverOverlay — show / hide', () => {
  let stage: FakeContainer
  let overlay: GameOverOverlay

  beforeEach(() => {
    stage = makeStage()
    overlay = new GameOverOverlay(stage as never)
  })

  it('show() adds panelRoot to stage', () => {
    overlay.show(1000, 10)
    expect(stage.children).toHaveLength(1)
  })

  it('show() is idempotent — calling twice does not add panelRoot twice', () => {
    overlay.show(1000, 10)
    overlay.show(1000, 10)
    expect(stage.children).toHaveLength(1)
  })

  it('hide() after show() removes panelRoot from stage', () => {
    overlay.show(1000, 10)
    overlay.hide()
    expect(stage.children).toHaveLength(0)
  })

  it('hide() is idempotent — calling when already hidden does not throw', () => {
    expect(() => overlay.hide()).not.toThrow()
  })

  it('hide() before any show() does not throw', () => {
    const freshStage = makeStage()
    const freshOverlay = new GameOverOverlay(freshStage as never)
    expect(() => freshOverlay.hide()).not.toThrow()
  })
})

describe('GameOverOverlay — score text', () => {
  it('show(1500, 20) populates score text with score and lines values', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    overlay.show(1500, 20)

    // Walk the panelRoot subtree for text nodes
    const panelRoot = stage.children[0]!
    const texts = collectTexts(panelRoot)
    const scoreText = texts.find(t => t.text?.includes('1500'))
    expect(scoreText).toBeDefined()
    expect(scoreText!.text).toContain('20')
  })

  it('show(0, 0) sets score text to zero values', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    overlay.show(0, 0)

    const panelRoot = stage.children[0]!
    const texts = collectTexts(panelRoot)
    const scoreText = texts.find(t => t.text?.includes('Score:'))
    expect(scoreText).toBeDefined()
  })

  it('calling show() a second time updates the score text', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    overlay.show(100, 5)
    overlay.show(9999, 99)

    const panelRoot = stage.children[0]!
    const texts = collectTexts(panelRoot)
    const scoreText = texts.find(t => t.text?.includes('9999'))
    expect(scoreText).toBeDefined()
  })
})

describe('GameOverOverlay — onReturnToMenu callback', () => {
  it('invokes onReturnToMenu exactly once when Return button pointerup fires', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    overlay.show(1000, 10)

    const callback = vi.fn()
    overlay.onReturnToMenu = callback

    // panelRoot is the first child of stage after show()
    const panelRoot = stage.children[0]!
    const interactives = collectInteractives(panelRoot)
    interactives[0]?.emit('pointerup')

    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('onReturnToMenu is NOT invoked when overlay is constructed (no auto-fire)', () => {
    const stage = makeStage()
    const callback = vi.fn()
    const overlay = new GameOverOverlay(stage as never)
    overlay.onReturnToMenu = callback
    expect(callback).not.toHaveBeenCalled()
  })
})

describe('GameOverOverlay — resize', () => {
  it('resize(800, 600) does not throw when overlay is hidden', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    expect(() => overlay.resize(800, 600)).not.toThrow()
  })

  it('resize(320, 568) does not throw when overlay is visible', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    overlay.show(500, 8)
    expect(() => overlay.resize(320, 568)).not.toThrow()
  })

  it('resize(2560, 1440) does not throw', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    expect(() => overlay.resize(2560, 1440)).not.toThrow()
  })
})

describe('GameOverOverlay — "GAME OVER" title', () => {
  it('panelRoot subtree contains a text node with "GAME OVER"', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    overlay.show(0, 0)

    const panelRoot = stage.children[0]!
    const texts = collectTexts(panelRoot)
    const titleText = texts.find(t => t.text?.includes('GAME OVER'))
    expect(titleText).toBeDefined()
  })
})

describe('GameOverOverlay — summary vs records layout', () => {
  it('C5: resize before show (as main.ts does) with a full table: summary starts below all records and above the button', () => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v) },
    })
    data.set('blockdrop.highScores.v1', JSON.stringify([9e6, 8e6, 7e6, 6e6, 5e6].map(score => ({ initials: 'AAA', score }))))
    for (const [w, h] of [[320, 568], [1280, 720]]) {
      const stage = makeStage()
      const overlay = new GameOverOverlay(stage as never)
      overlay.resize(w!, h!)
      overlay.show(1, 1, {
        pieceCounts: { I: 1, O: 1, T: 1, S: 1, Z: 1, J: 1, L: 1 },
        lineClears: { 1: 1, 2: 1, 3: 1, 4: 1 },
      })
      const root = stage.children[0]!
      const texts = collectTexts(root)
      const rec = texts.find(t => t.text?.includes('1. AAA'))!
      const sum = texts.find(t => t.text?.includes('PIECES'))!
      const btn = collectInteractives(root)[0]!
      const recFs = (rec.style as { fontSize: number }).fontSize
      const sumFs = (sum.style as { fontSize: number }).fontSize
      expect(rec.text!.split('\n')).toHaveLength(5)
      expect(sum.y).toBeGreaterThanOrEqual(rec.y + recFs * 1.25 * 5)
      expect(sum.y + sumFs * 1.25 * 7).toBeLessThanOrEqual(btn.y - 26)
    }
  })
})

describe('GameOverOverlay — game summary', () => {
  const summary = {
    pieceCounts: { I: 3, O: 4, T: 5, S: 6, Z: 7, J: 8, L: 9 },
    lineClears: { 1: 11, 2: 12, 3: 13, 4: 14 } as Record<1 | 2 | 3 | 4, number>,
  }

  it('C1/C2: shows all seven piece counts, four play counts and total lines', () => {
    const stage = makeStage()
    const overlay = new GameOverOverlay(stage as never)
    overlay.show(100, 90, summary)
    const all = collectTexts(stage.children[0]!).map(t => t.text).join('\n')
    for (const [t, n] of Object.entries(summary.pieceCounts)) expect(all).toContain(`${t}:${n}`)
    expect(all).toContain('Single:11')
    expect(all).toContain('Double:12')
    expect(all).toContain('Triple:13')
    expect(all).toContain('Quad:14')
    expect(all).toContain('Total lines: 90')
  })

  it('C5: summary sits between score and button on small and large screens', () => {
    for (const [w, h] of [[320, 568], [1280, 720]]) {
      const stage = makeStage()
      const overlay = new GameOverOverlay(stage as never)
      overlay.show(1, 1, summary)
      overlay.resize(w!, h!)
      const root = stage.children[0]!
      const texts = collectTexts(root)
      const score = texts.find(t => t.text?.startsWith('Score'))!
      const sum = texts.find(t => t.text?.includes('PIECES'))!
      const btn = collectInteractives(root)[0]!
      expect(sum.y).toBeGreaterThan(score.y)
      const size = (sum.style as { fontSize: number }).fontSize
      expect(sum.y + size * 1.25 * 7).toBeLessThanOrEqual(btn.y - 26)
    }
  })
})

// ---------------------------------------------------------------------------
// High scores: table display and initials entry
// ---------------------------------------------------------------------------
describe('GameOverOverlay — records', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v) },
    })
  })

  const table = (stage: FakeContainer) => collectTexts(stage.children[0]!).map((t) => t.text ?? '').join('\n')

  it('asks for initials when score qualifies and does not save until confirmed', () => {
    const stage = makeStage()
    const o = new GameOverOverlay(stage as never)
    const active: boolean[] = []
    o.onEntryActiveChange = (a) => active.push(a)
    o.show(700, 3)
    expect(active).toEqual([true])
    o.handleKey('a'); o.handleKey('b')
    o.confirmEntry() // only 2 letters
    expect(localStorage.getItem('blockdrop.highScores.v1')).toBeNull()
    o.handleKey('1'); o.handleKey('Shift'); o.handleKey('c')
    o.handleKey('d') // full, ignored
    o.handleKey('Enter')
    expect(JSON.parse(localStorage.getItem('blockdrop.highScores.v1')!)).toEqual([{ initials: 'ABC', score: 700 }])
    expect(active).toEqual([true, false])
    expect(table(stage)).toContain('ABC')
  })

  it('Backspace removes the last letter', () => {
    const o = new GameOverOverlay(makeStage() as never)
    o.show(10, 1)
    o.handleKey('a'); o.handleKey('b'); o.handleKey('Backspace'); o.handleKey('c'); o.handleKey('d')
    o.handleKey('Enter')
    expect(JSON.parse(localStorage.getItem('blockdrop.highScores.v1')!)[0].initials).toBe('ACD')
  })

  it('typing initials keeps keydown away from other window listeners', () => {
    const o = new GameOverOverlay(makeStage() as never)
    o.show(10, 1)
    const seen = vi.fn()
    window.addEventListener('keydown', seen)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', cancelable: true }))
    window.removeEventListener('keydown', seen)
    o.hide()
    expect(seen).not.toHaveBeenCalled()
  })

  it('score 0 asks nothing and shows the empty state', () => {
    const stage = makeStage()
    const o = new GameOverOverlay(stage as never)
    const cb = vi.fn()
    o.onEntryActiveChange = cb
    o.show(0, 0)
    expect(cb).not.toHaveBeenCalled()
    expect(table(stage)).toContain('NO RECORDS YET')
  })

  it('score not beating a full table asks nothing and leaves the table unchanged', () => {
    const full = [50, 40, 30, 20, 10].map((score) => ({ initials: 'AAA', score }))
    localStorage.setItem('blockdrop.highScores.v1', JSON.stringify(full))
    const o = new GameOverOverlay(makeStage() as never)
    const cb = vi.fn()
    o.onEntryActiveChange = cb
    o.show(10, 1)
    expect(cb).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem('blockdrop.highScores.v1')!)).toEqual(full)
  })

  it('touch arrows can fill initials', () => {
    const stage = makeStage()
    const o = new GameOverOverlay(stage as never)
    o.show(10, 1)
    const ints = collectInteractives(stage.children[0]!)
    // [return, up0, down0, up1, down1, up2, down2, ok]
    ints[1]!.emit('pointerup'); ints[3]!.emit('pointerup'); ints[3]!.emit('pointerup'); ints[6]!.emit('pointerup')
    ints[7]!.emit('pointerup')
    expect(JSON.parse(localStorage.getItem('blockdrop.highScores.v1')!)[0].initials).toBe('ABZ')
  })
})
