/**
 * Touch / virtual button input handler.
 * Renders virtual buttons using PixiJS Graphics inside a controls band
 * placed below the board (so thumbs never cover the falling piece).
 *
 * Layout (two rows of four):
 *   [ ↺ ] [ ⬇⬇ ] [ ↻ ] [ HOLD ]
 *   [ ← ] [ ↓  ] [ → ] [ ⏸ ]
 *
 * Left/right use the same DAS/ARR timing as the keyboard so a held thumb
 * moves one column at a time, then repeats at a controllable rate.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js'
import { GameAction } from '../engine/types.js'
import { ARR_MS, DAS_MS } from './keyboard.js'
import type { Rect } from '../layout/layout.js'

interface ButtonConfig {
  label: string
  action: GameAction
  held: boolean  // true = action repeats while held; false = tap only
}

/** Row-major, 4 columns. */
export const TOUCH_BUTTONS: ButtonConfig[] = [
  { label: '↺', action: GameAction.RotateCCW, held: false },
  { label: '⤓', action: GameAction.HardDrop, held: false },
  { label: '↻', action: GameAction.RotateCW, held: false },
  { label: 'HOLD', action: GameAction.Hold, held: false },
  { label: '←', action: GameAction.MoveLeft, held: true },
  { label: '↓', action: GameAction.SoftDrop, held: true },
  { label: '→', action: GameAction.MoveRight, held: true },
  { label: '⏸', action: GameAction.Pause, held: false },
]

const COLUMNS = 4
const GAP = 6

interface VirtualButton {
  container: Container
  graphics: Graphics
  config: ButtonConfig
  isHeld: boolean
  heldMs: number
  dasTriggered: boolean
  size: { w: number; h: number }
}

const isDas = (a: GameAction): boolean => a === GameAction.MoveLeft || a === GameAction.MoveRight

export class TouchInput {
  private stage: Container
  private container: Container
  private buffer: GameAction[] = []
  private buttons: VirtualButton[] = []
  private band: Rect

  constructor(stage: Container, band?: Rect) {
    this.stage = stage
    this.band = band ?? { x: 0, y: window.innerHeight - 130, width: window.innerWidth, height: 124 }

    this.container = new Container()
    stage.addChild(this.container)

    this.createButtons()
  }

  private createButtons(): void {
    const labelStyle = new TextStyle({ fill: 0xffffff, fontSize: 22, fontWeight: 'bold' })

    for (const config of TOUCH_BUTTONS) {
      const btnContainer = new Container()
      btnContainer.eventMode = 'static'
      btnContainer.cursor = 'pointer'

      const graphics = new Graphics()
      btnContainer.addChild(graphics)

      const label = new Text({ text: config.label, style: labelStyle })
      label.anchor.set(0.5)
      btnContainer.addChild(label)

      const vBtn: VirtualButton = {
        container: btnContainer,
        graphics,
        config,
        isHeld: false,
        heldMs: 0,
        dasTriggered: false,
        size: { w: 0, h: 0 },
      }

      btnContainer.on('pointerdown', (e: { stopPropagation(): void }) => {
        e.stopPropagation()
        this.press(vBtn)
      })
      const release = (): void => this.release(vBtn)
      btnContainer.on('pointerup', release)
      btnContainer.on('pointerupoutside', release)
      btnContainer.on('pointercancel', release)

      this.container.addChild(btnContainer)
      this.buttons.push(vBtn)
    }

    this.layoutButtons()
  }

  private press(btn: VirtualButton): void {
    if (btn.config.held) {
      btn.isHeld = true
      btn.heldMs = 0
      btn.dasTriggered = false
    }
    this.buffer.push(btn.config.action)
    this.draw(btn, true)
  }

  private release(btn: VirtualButton): void {
    btn.isHeld = false
    this.draw(btn, false)
  }

  private draw(btn: VirtualButton, pressed: boolean): void {
    const { w, h } = btn.size
    const g = btn.graphics
    g.clear()
    g.roundRect(0, 0, w, h, 10)
    g.fill({ color: pressed ? 0x6a22c4 : 0x2a0a5e, alpha: 0.9 })
    g.roundRect(0, 0, w, h, 10)
    g.stroke({ width: 2, color: 0x00f0ff })
  }

  private layoutButtons(): void {
    const rows = Math.ceil(TOUCH_BUTTONS.length / COLUMNS)
    const w = (this.band.width - GAP * (COLUMNS + 1)) / COLUMNS
    const h = (this.band.height - GAP * (rows + 1)) / rows

    this.buttons.forEach((btn, i) => {
      const col = i % COLUMNS
      const row = Math.floor(i / COLUMNS)
      btn.container.x = this.band.x + GAP + col * (w + GAP)
      btn.container.y = this.band.y + GAP + row * (h + GAP)
      btn.size = { w, h }
      this.draw(btn, btn.isHeld)

      const label = btn.container.children[1] as Text | undefined
      if (label) {
        label.x = w / 2
        label.y = h / 2
      }
      btn.container.hitArea = {
        contains: (x: number, y: number) => x >= 0 && x <= w && y >= 0 && y <= h,
      }
    })
  }

  /** Rectangles of the buttons in screen space (for tests and layout checks). */
  getButtonRects(): { action: GameAction; rect: Rect }[] {
    return this.buttons.map((b) => ({
      action: b.config.action,
      rect: { x: b.container.x, y: b.container.y, width: b.size.w, height: b.size.h },
    }))
  }

  resize(band: Rect): void {
    this.band = band
    this.layoutButtons()
  }

  /** Queue an action (used by board gestures). */
  enqueue(action: GameAction): void {
    this.buffer.push(action)
  }

  /** Return and clear the action buffer. */
  flush(): GameAction[] {
    const actions = this.buffer
    this.buffer = []
    return actions
  }

  /**
   * Actions for buttons currently held. Left/right use DAS/ARR (one step on
   * press, then repeat after DAS_MS every ARR_MS); soft drop fires every tick.
   */
  getHeldActions(deltaMs: number): GameAction[] {
    const actions: GameAction[] = []
    for (const btn of this.buttons) {
      if (!btn.isHeld || !btn.config.held) continue
      const action = btn.config.action
      if (!isDas(action)) {
        actions.push(action)
        continue
      }
      const before = btn.heldMs
      btn.heldMs += deltaMs
      if (btn.heldMs < DAS_MS) continue
      const sinceDas = btn.heldMs - DAS_MS
      const prevSince = Math.max(0, before - DAS_MS)
      const steps = btn.dasTriggered
        ? Math.floor(sinceDas / ARR_MS) - Math.floor(prevSince / ARR_MS)
        : 1 + Math.floor(sinceDas / ARR_MS)
      btn.dasTriggered = true
      for (let i = 0; i < steps; i++) actions.push(action)
    }
    return actions
  }

  /** Release every held button (e.g. when the game pauses). */
  releaseAll(): void {
    for (const btn of this.buttons) this.release(btn)
  }

  /** Show or hide touch controls. */
  setVisible(visible: boolean): void {
    this.container.visible = visible
    if (!visible) this.releaseAll()
  }

  destroy(): void {
    for (const btn of this.buttons) {
      btn.container.removeAllListeners()
    }
    this.stage.removeChild(this.container)
    this.container.destroy({ children: true })
  }
}
