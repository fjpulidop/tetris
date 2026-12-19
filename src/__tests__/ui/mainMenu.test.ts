/**
 * Unit tests for MainMenu.
 *
 * MainMenu depends on PixiJS Container/Graphics/Text and @pixi/filter-glow.
 * We use lightweight manual mocks so these tests run in jsdom without WebGL.
 *
 * vi.mock() factories are hoisted to the top of the file by Vitest, so all
 * mock class definitions MUST live inside the factory closure — not at module
 * scope. External references in vi.mock factories cause
 * "Cannot access '<name>' before initialization" errors.
 *
 * Additionally, @pixi/filter-glow is mocked to avoid WebGL dependency.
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

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    destroy(opts?: unknown): void {
      // no-op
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

vi.mock('@pixi/filter-glow', () => ({
  GlowFilter: class { constructor() {} },
}))

// Import the mocked pixi.js so we can construct stages in tests.
// Because vi.mock is hoisted, this import receives the mock implementations.
import { Container as PixiContainer } from 'pixi.js'

// Import AFTER mock registration.
import { MainMenu } from '../../ui/mainMenu.js'
import { GameAction } from '../../engine/types.js'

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
  destroy(opts?: unknown): void
}

interface FakeTicker {
  add: ReturnType<typeof vi.fn>
  remove: ReturnType<typeof vi.fn>
}

interface FakeApp {
  ticker: FakeTicker
  screen: { width: number; height: number }
}

function makeStage(): FakeContainer {
  return new PixiContainer() as unknown as FakeContainer
}

function makeApp(width = 800, height = 600): FakeApp {
  return {
    ticker: {
      add: vi.fn(),
      remove: vi.fn(),
    },
    screen: { width, height },
  }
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MainMenu — construction', () => {
  it('adds exactly one child to stage immediately', () => {
    const stage = makeStage()
    const app = makeApp()
    new MainMenu(stage as never, app as never)
    expect(stage.children).toHaveLength(1)
  })

  it('registers a ticker callback on construction', () => {
    const stage = makeStage()
    const app = makeApp()
    new MainMenu(stage as never, app as never)
    expect(app.ticker.add).toHaveBeenCalledTimes(1)
  })
})

describe('MainMenu — flushActions', () => {
  let stage: FakeContainer
  let app: FakeApp
  let menu: MainMenu

  beforeEach(() => {
    stage = makeStage()
    app = makeApp()
    menu = new MainMenu(stage as never, app as never)
  })

  it('returns empty array before any interaction', () => {
    expect(menu.flushActions()).toEqual([])
  })

  it('returns [GameAction.Start] after Play button pointerup', () => {
    // The main menu container is the single child of stage
    const menuContainer = stage.children[0]!
    const interactives = collectInteractives(menuContainer)
    // Play button is index 0 in depth-first traversal
    interactives[0]?.emit('pointerup')
    expect(menu.flushActions()).toEqual([GameAction.Start])
  })

  it('drains the buffer — second flushActions() returns []', () => {
    const menuContainer = stage.children[0]!
    const interactives = collectInteractives(menuContainer)
    interactives[0]?.emit('pointerup')
    menu.flushActions() // drain
    expect(menu.flushActions()).toEqual([])
  })

  it('accumulates multiple Play taps before flush', () => {
    const menuContainer = stage.children[0]!
    const interactives = collectInteractives(menuContainer)
    interactives[0]?.emit('pointerup')
    interactives[0]?.emit('pointerup')
    const actions = menu.flushActions()
    expect(actions).toEqual([GameAction.Start, GameAction.Start])
  })
})

describe('MainMenu — onExit callback', () => {
  it('invokes onExit exactly once when Exit button pointerup fires', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)

    const callback = vi.fn()
    menu.onExit = callback

    const menuContainer = stage.children[0]!
    const interactives = collectInteractives(menuContainer)
    // Exit button is index 1 in depth-first traversal
    interactives[1]?.emit('pointerup')

    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('does not invoke onExit when Play button fires', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)

    const callback = vi.fn()
    menu.onExit = callback

    const menuContainer = stage.children[0]!
    const interactives = collectInteractives(menuContainer)
    interactives[0]?.emit('pointerup')

    expect(callback).not.toHaveBeenCalled()
  })
})

describe('MainMenu — showExitFallback', () => {
  it('does not throw when called', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)
    expect(() => menu.showExitFallback()).not.toThrow()
  })

  it('calling showExitFallback twice does not throw', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)
    expect(() => {
      menu.showExitFallback()
      menu.showExitFallback()
    }).not.toThrow()
  })
})

describe('MainMenu — resize', () => {
  it('resize(800, 600) does not throw', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)
    expect(() => menu.resize(800, 600)).not.toThrow()
  })

  it('resize(320, 568) does not throw — minimum viewport', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)
    expect(() => menu.resize(320, 568)).not.toThrow()
  })

  it('resize with large dimensions does not throw', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)
    expect(() => menu.resize(2560, 1440)).not.toThrow()
  })
})

describe('MainMenu — destroy', () => {
  it('destroy() does not throw', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)
    expect(() => menu.destroy()).not.toThrow()
  })

  it('calls ticker.remove with the registered callback', () => {
    const stage = makeStage()
    const app = makeApp()
    new MainMenu(stage as never, app as never).destroy()
    // ticker.add was called with a callback; ticker.remove must be called with the same reference
    expect(app.ticker.remove).toHaveBeenCalledTimes(1)
    const addedCallback = app.ticker.add.mock.calls[0]?.[0]
    const removedCallback = app.ticker.remove.mock.calls[0]?.[0]
    expect(removedCallback).toBe(addedCallback)
  })

  it('destroy() clears any pending fallback timer without throwing', () => {
    const stage = makeStage()
    const app = makeApp()
    const menu = new MainMenu(stage as never, app as never)
    menu.showExitFallback() // arms the 3-second timer
    expect(() => menu.destroy()).not.toThrow()
  })
})

describe('MainMenu — RECORDS', () => {
  function build() {
    const stage = makeStage()
    const menu = new MainMenu(stage as never, makeApp() as never)
    const ints = collectInteractives(stage.children[0]!)
    return { stage, menu, ints }
  }
  function texts(root: FakeContainer): string[] {
    const out: string[] = []
    const walk = (n: FakeContainer) => { if (n.text !== undefined) out.push(n.text); n.children.forEach(walk) }
    walk(root)
    return out
  }

  it('has a RECORDS button that opens the table and a BACK button that returns', () => {
    const { menu, ints, stage } = build()
    expect(texts(stage.children[0]!)).toContain('RECORDS')
    expect(menu.isShowingRecords()).toBe(false)
    ints[2]!.emit('pointerup')
    expect(menu.isShowingRecords()).toBe(true)
    ints[3]!.emit('pointerup')
    expect(menu.isShowingRecords()).toBe(false)
  })

  it('shows the empty state with no saved scores or broken storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{broken', setItem: () => undefined })
    const { menu, stage } = build()
    menu.openRecords()
    expect(texts(stage.children[0]!)).toContain('NO RECORDS YET')
  })

  it('shows saved scores', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify([{ initials: 'XYZ', score: 1234 }]),
      setItem: () => undefined,
    })
    const { menu, stage } = build()
    menu.openRecords()
    expect(texts(stage.children[0]!).some((t) => t.includes('XYZ') && t.includes('1234'))).toBe(true)
  })
})


describe('MainMenu — Sprint', () => {
  function build() {
    const stage = makeStage()
    const menu = new MainMenu(stage as never, makeApp() as never)
    return { stage, menu }
  }
  function buttonByLabel(root: FakeContainer, label: string): FakeContainer {
    const found = collectInteractives(root).find((b) => b.children.some((c) => c.text === label))
    if (!found) throw new Error('no button ' + label)
    return found
  }

  it('C1: SPRINT button sits right below PLAY, above RECORDS and EXIT', () => {
    const { stage } = build()
    const root = stage.children[0]!
    const play = buttonByLabel(root, 'PLAY')
    const sprint = buttonByLabel(root, 'SPRINT')
    const records = buttonByLabel(root, 'RECORDS')
    const exit = buttonByLabel(root, 'EXIT')
    expect(sprint.y).toBeGreaterThan(play.y)
    expect(sprint.y).toBeLessThan(records.y)
    expect(sprint.y).toBeLessThan(exit.y)
    expect(sprint.eventMode).toBe('static')
    expect(sprint.cursor).toBe('pointer')
  })

  it('C1: PLAY still starts a normal game; SPRINT starts a sprint', () => {
    const { stage, menu } = build()
    const root = stage.children[0]!
    buttonByLabel(root, 'PLAY').emit('pointerup')
    expect(menu.flushActions()).toEqual([GameAction.Start])
    expect(menu.takeSprintRequest()).toBe(false)
    buttonByLabel(root, 'SPRINT').emit('pointerup')
    expect(menu.flushActions()).toEqual([GameAction.Start])
    expect(menu.takeSprintRequest()).toBe(true)
    expect(menu.takeSprintRequest()).toBe(false)
  })

  it('C6: shows --:--.-- with no record and the formatted best when stored', () => {
    const store: Record<string, string> = {}
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k in store ? store[k]! : null),
      setItem: (k: string, v: string) => { store[k] = v },
    })
    const empty = build()
    const all = (root: FakeContainer): string[] => {
      const out: string[] = []
      const walk = (n: FakeContainer) => { if (n.text !== undefined) out.push(n.text); n.children.forEach(walk) }
      walk(root)
      return out
    }
    expect(all(empty.stage.children[0]!).some((t) => t.includes('--:--.--'))).toBe(true)
    store['blockdrop.sprintBest.v1'] = '83456'
    const filled = build()
    expect(all(filled.stage.children[0]!).some((t) => t.includes('01:23.45'))).toBe(true)
    vi.unstubAllGlobals()
  })
})

describe('MainMenu — start level selector', () => {
  it('starts at 1 and clamps between 1 and 10', () => {
    const stage = makeStage()
    const menu = new MainMenu(stage as never, makeApp() as never)
    expect(menu.getStartLevel()).toBe(1)
    menu.changeStartLevel(-1)
    expect(menu.getStartLevel()).toBe(1)
    for (let i = 0; i < 15; i++) menu.changeStartLevel(1)
    expect(menu.getStartLevel()).toBe(10)
  })

  it('shows the current value and responds to arrow keys', () => {
    const stage = makeStage()
    const menu = new MainMenu(stage as never, makeApp() as never)
    const texts: string[] = []
    const walk = (n: FakeContainer) => {
      const t = (n as unknown as { text?: string }).text
      if (typeof t === 'string') texts.push(t)
      n.children.forEach(walk)
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(menu.getStartLevel()).toBe(2)
    walk(stage.children[0]!)
    expect(texts).toContain('LEVEL 2')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(menu.getStartLevel()).toBe(1)
    menu.destroy()
  })

  it('does not change SPRINT request or PLAY action', () => {
    const stage = makeStage()
    const menu = new MainMenu(stage as never, makeApp() as never)
    menu.changeStartLevel(4)
    menu.requestSprint()
    expect(menu.takeSprintRequest()).toBe(true)
  })
})
