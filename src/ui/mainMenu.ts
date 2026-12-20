/**
 * Main menu screen displayed on game load and after returning from game-over.
 *
 * Renders the game title with a glow effect and pulsing animation, a Play
 * button (pushes GameAction.Start into a buffer), and an Exit button (invokes
 * the onExit callback). A fallback message is shown briefly when window.close()
 * is blocked by the browser.
 *
 * Layer boundary: imports from pixi.js, @pixi/filter-glow, and
 * ../engine/types.js (GameAction only). Same pattern as src/input/keyboard.ts.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js'
import type { Application, Filter, Ticker } from 'pixi.js'
import { GlowFilter } from '@pixi/filter-glow'
import { GameAction } from '../engine/types.js'
import { formatRecords, loadScores } from '../storage/highScores.js'
import { formatTime, loadBestTime } from '../storage/sprintTime.js'
import { activeVariantColor, formatDaily, loadDaily } from '../storage/dailyChallenge.js'
import { chosenVariantColor, loadSettings } from '../storage/settings.js'
import { SW, FONT_FAMILY as SW_FONT } from '../theme/synthwave.js'

/** The display title shown on the main menu. */
const GAME_TITLE = 'BLOCK DROP'

const COLOR_TITLE = SW.cyan
const COLOR_BUTTON_BG = SW.panel
const COLOR_BUTTON_TEXT = SW.text
const COLOR_FALLBACK = SW.textDim
const FONT_FAMILY = SW_FONT

/**
 * Vertical positions of `count` stacked buttons that must fit in `height`
 * (portrait phones included): the step shrinks so the last button, its
 * half-height and the margin stay on screen.
 */
export function menuButtonLayout(height: number, count: number): { startY: number; step: number } {
  const buttonH = 52
  const bottomMargin = 16
  const minStep = buttonH + 6
  // On short screens start higher so the minimum step still fits.
  const startY = Math.max(height * 0.3, Math.min(height * 0.5, height - bottomMargin - buttonH / 2 - (count - 1) * minStep))
  const room = height - bottomMargin - buttonH / 2 - startY
  const step = Math.max(minStep, Math.min(70, count > 1 ? room / (count - 1) : 70))
  return { startY, step }
}

export class MainMenu {
  /** Called when the Exit button is tapped/clicked. Default is a no-op. */
  onExit: () => void = () => undefined
  /** Called when the Settings button is tapped. */
  onOpenSettings: () => void = () => undefined

  private container: Container
  private titleText: Text
  private playButton: Container
  private exitButton: Container
  private fallbackText: Text
  private recordsButton: Container
  private recordsPanel: Container
  private recordsBackground: Graphics
  private recordsTitle: Text
  private recordsBody: Text
  private recordsBackButton: Container
  private recordsOpen = false
  private sprintButton: Container
  private settingsButton: Container
  private bestText: Text
  private dailyText: Text
  private sprintRequested = false
  private menuActionBuffer: GameAction[] = []
  private ticker: Ticker
  private _elapsed = 0
  private _fallbackTimer: ReturnType<typeof setTimeout> | null = null

  // PixiJS v8 TickerCallback receives a Ticker instance, not a raw number.
  // ticker.deltaTime is the dimensionless scalar (~1.0 at 60fps) used for
  // frame-independent animations, matching the splash screen pulse pattern.
  private onTick = (ticker: Ticker) => {
    this._elapsed += ticker.deltaTime
    this.titleText.alpha = 0.85 + 0.15 * Math.sin(this._elapsed * 0.04)
  }

  constructor(stage: Container, app: Application) {
    this.container = new Container()
    stage.addChild(this.container)

    // Store ticker reference so destroy() can remove the callback
    this.ticker = app.ticker

    // Title text
    const titleStyle = new TextStyle({
      fontSize: 64,
      fontWeight: 'bold',
      fill: COLOR_TITLE,
      fontFamily: FONT_FAMILY,
    })
    this.titleText = new Text({ text: GAME_TITLE, style: titleStyle })
    this.titleText.anchor.set(0.5)
    this.container.addChild(this.titleText)

    // Apply glow filter to title — wrapped in try/catch for Canvas 2D fallback
    try {
      this.titleText.filters = [
        new GlowFilter({ distance: 16, outerStrength: 2, color: SW.magenta }) as unknown as Filter,
      ]
    } catch (e) {
      // GlowFilter requires WebGL — continue without glow on Canvas 2D renderer
      console.warn('MainMenu: GlowFilter could not be applied:', e)
    }

    // Play button — pushes GameAction.Start into the action buffer
    this.playButton = this.buildButton('PLAY')
    this.playButton.on('pointerup', () => {
      this.menuActionBuffer.push(GameAction.Start)
    })
    this.container.addChild(this.playButton)

    // Exit button — invokes the onExit callback
    this.exitButton = this.buildButton('EXIT')
    this.exitButton.on('pointerup', () => {
      this.onExit()
    })
    this.container.addChild(this.exitButton)

    // Fallback text — hidden by default, shown after a blocked window.close()
    const fallbackStyle = new TextStyle({
      fontSize: 18,
      fill: COLOR_FALLBACK,
      fontFamily: FONT_FAMILY,
    })
    this.fallbackText = new Text({ text: 'Close this tab to exit', style: fallbackStyle })
    this.fallbackText.anchor.set(0.5)
    this.fallbackText.alpha = 0
    this.container.addChild(this.fallbackText)

    // Records button + panel (added after Play/Exit so their child order is unchanged)
    this.recordsButton = this.buildButton('RECORDS')
    this.recordsButton.on('pointerup', () => this.openRecords())
    this.container.addChild(this.recordsButton)

    this.recordsPanel = new Container()
    this.recordsPanel.visible = false
    this.recordsBackground = new Graphics()
    this.recordsPanel.addChild(this.recordsBackground)
    this.recordsTitle = new Text({
      text: 'RECORDS',
      style: new TextStyle({ fontSize: 40, fontWeight: 'bold', fill: COLOR_TITLE, fontFamily: FONT_FAMILY }),
    })
    this.recordsTitle.anchor.set(0.5, 0)
    this.recordsPanel.addChild(this.recordsTitle)
    this.recordsBody = new Text({
      text: '',
      style: new TextStyle({ fontSize: 22, fill: SW.textDim, fontFamily: FONT_FAMILY, align: 'center' }),
    })
    this.recordsBody.anchor.set(0.5, 0)
    this.recordsPanel.addChild(this.recordsBody)
    this.recordsBackButton = this.buildButton('BACK')
    this.recordsBackButton.on('pointerup', () => this.closeRecords())
    this.recordsPanel.addChild(this.recordsBackButton)
    this.container.addChild(this.recordsPanel)

    // Sprint button — added last so earlier button indices are unchanged.
    // Starts the game like PLAY, flagged as Sprint (see takeSprintRequest()).
    this.sprintButton = this.buildButton('SPRINT')
    this.sprintButton.on('pointerup', () => this.requestSprint())
    this.container.addChild(this.sprintButton)

    this.settingsButton = this.buildButton('SETTINGS')
    this.settingsButton.on('pointerup', () => this.onOpenSettings())
    this.container.addChild(this.settingsButton)

    this.bestText = new Text({
      text: '',
      style: new TextStyle({ fontSize: 16, fill: SW.textDim, fontFamily: FONT_FAMILY }),
    })
    this.bestText.anchor.set(0.5)
    this.container.addChild(this.bestText)
    this.refreshBest()

    this.dailyText = new Text({
      text: '',
      style: new TextStyle({ fontSize: 16, fill: SW.textDim, fontFamily: FONT_FAMILY }),
    })
    this.dailyText.anchor.set(0.5)
    this.container.addChild(this.dailyText)
    this.refreshDaily()

    // Register ticker for pulsing title animation
    app.ticker.add(this.onTick)

    // Initial layout
    this.resize(app.screen.width, app.screen.height)
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Build a pill-shaped button container.
   *
   * The pill background is a Graphics object drawn in resize() so the button
   * correctly adapts to viewport dimensions. The Text label is centered within
   * the pill.
   */
  private buildButton(label: string): Container {
    const btn = new Container()
    btn.eventMode = 'static'
    btn.cursor = 'pointer'

    // Graphics pill background — dimensions set in resize()
    const bg = new Graphics()
    btn.addChild(bg)

    // Text label centered within the pill
    const txtStyle = new TextStyle({
      fontSize: 22,
      fontWeight: 'bold',
      fill: COLOR_BUTTON_TEXT,
      fontFamily: FONT_FAMILY,
    })
    const txt = new Text({ text: label, style: txtStyle })
    txt.anchor.set(0.5)
    btn.addChild(txt)

    return btn
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Start a Sprint game (same path as PLAY, flagged as Sprint). */
  requestSprint(): void {
    this.sprintRequested = true
    this.menuActionBuffer.push(GameAction.Start)
  }

  /** True (once) if the pending Start was a Sprint request; clears the flag. */
  takeSprintRequest(): boolean {
    const r = this.sprintRequested
    this.sprintRequested = false
    return r
  }

  /** Re-read the best Sprint time from storage and show it. */
  refreshBest(): void {
    this.bestText.text = `SPRINT BEST ${formatTime(loadBestTime())}`
  }

  /** Re-read the daily challenge from storage and show it (tints title with the reward variant). */
  refreshDaily(): void {
    const s = loadDaily()
    this.dailyText.text = formatDaily(s)
    const c = chosenVariantColor(loadSettings(), s.variants) ?? activeVariantColor(s)
    ;(this.titleText.style as TextStyle).fill = c ?? COLOR_TITLE
  }

  /** Whether the records screen is currently shown over the menu. */
  isShowingRecords(): boolean {
    return this.recordsOpen
  }

  /** Show the records screen (reads the table fresh from storage). */
  openRecords(): void {
    this.recordsBody.text = formatRecords(loadScores())
    this.recordsPanel.visible = true
    this.recordsOpen = true
  }

  /** Hide the records screen and return to the menu. */
  closeRecords(): void {
    this.recordsPanel.visible = false
    this.recordsOpen = false
  }

  /**
   * Drain and return all queued actions accumulated since the last flush.
   * Called each tick by main.ts alongside keyboard.flush() and touchInput.flush().
   */
  flushActions(): GameAction[] {
    return this.menuActionBuffer.splice(0)
  }

  /**
   * Reposition and resize all child elements to match the current viewport.
   * Should be called from main.ts handleResize().
   */
  resize(width: number, height: number): void {
    const buttonW = Math.max(160, Math.min(300, width * 0.4))
    const buttonH = 52
    const fontSize = Math.max(18, Math.min(28, Math.floor(width * 0.055)))

    // Position title
    this.titleText.x = width / 2
    this.titleText.y = height * 0.35

    // Helper to redraw the button pill and reposition label
    const resizeButton = (btn: Container, centerX: number, centerY: number) => {
      const bg = btn.children[0] as Graphics
      const txt = btn.children[1] as Text

      bg.clear()
      bg.roundRect(-buttonW / 2 - 2, -buttonH / 2 - 2, buttonW + 4, buttonH + 4, 10)
      bg.fill({ color: SW.magenta, alpha: 0.9 })
      bg.roundRect(-buttonW / 2, -buttonH / 2, buttonW, buttonH, 8)
      bg.fill({ color: COLOR_BUTTON_BG, alpha: 0.95 })

      // Update font size to match viewport
      ;(txt.style as TextStyle).fontSize = fontSize

      btn.x = centerX
      btn.y = centerY
    }

    const { startY, step } = menuButtonLayout(height, 5)
    resizeButton(this.playButton, width / 2, startY)
    resizeButton(this.sprintButton, width / 2, startY + step)
    resizeButton(this.recordsButton, width / 2, startY + step * 2)
    resizeButton(this.settingsButton, width / 2, startY + step * 3)
    resizeButton(this.exitButton, width / 2, startY + step * 4)
    this.bestText.x = width / 2
    this.bestText.y = startY - 46
    this.dailyText.x = width / 2
    this.dailyText.y = startY - 72
    this.titleText.y = Math.min(height * 0.35, startY - 120)
    resizeButton(this.recordsBackButton, width / 2, height * 0.8)

    this.recordsBackground.clear()
    this.recordsBackground.rect(0, 0, width, height)
    this.recordsBackground.fill({ color: SW.panelDark, alpha: 1 })
    this.recordsTitle.x = width / 2
    this.recordsTitle.y = height * 0.15
    this.recordsBody.x = width / 2
    this.recordsBody.y = height * 0.15 + 80

    // Position fallback message below buttons
    this.fallbackText.x = width / 2
    this.fallbackText.y = Math.min(height - 12, startY + step * 4 + 50)
  }

  /**
   * Show the "Close this tab to exit" fallback text for 3 seconds, then hide it.
   * Called by main.ts handleExit() 50ms after window.close() — by which time
   * the browser would have acted if it could. Clears any in-progress timer so
   * repeated Exit clicks restart the 3-second countdown.
   */
  showExitFallback(): void {
    this.fallbackText.alpha = 1
    if (this._fallbackTimer !== null) {
      clearTimeout(this._fallbackTimer)
    }
    this._fallbackTimer = setTimeout(() => {
      this.fallbackText.alpha = 0
      this._fallbackTimer = null
    }, 3000)
  }

  /**
   * Clean up: remove ticker callback, cancel any pending fallback timer,
   * and destroy the container hierarchy.
   */
  destroy(): void {
    this.ticker.remove(this.onTick)
    if (this._fallbackTimer !== null) {
      clearTimeout(this._fallbackTimer)
      this._fallbackTimer = null
    }
    this.container.destroy({ children: true })
  }
}
