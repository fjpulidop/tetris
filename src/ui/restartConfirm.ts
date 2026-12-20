/**
 * Restart confirmation overlay.
 *
 * Shown when the player presses R during a game. Asks "RESTART GAME?" with
 * S (yes) / N (no). Visual style mirrors PauseModal: dark full-viewport
 * panel, white bold monospace title, yellow/grey options.
 *
 * Only S and N answer the prompt; every other key is ignored (see
 * restartConfirmAnswer), so a stray key never restarts or cancels.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js'

export type RestartAnswer = 'confirm' | 'cancel' | null

/** Map a keyboard event code to an answer. Only S confirms, only N cancels. */
export function restartConfirmAnswer(code: string): RestartAnswer {
  if (code === 'KeyS') return 'confirm'
  if (code === 'KeyN') return 'cancel'
  return null
}

/**
 * Pure transition for the R-restart flow. `open` is whether the prompt is
 * showing (the game loop freezes while it is). `restart` is true only when
 * S answers an open prompt, so R alone never restarts.
 */
export function restartConfirmStep(
  open: boolean,
  code: string,
  phase: string,
): { open: boolean; restart: boolean; handled: boolean } {
  if (open) {
    const answer = restartConfirmAnswer(code)
    if (answer === 'confirm') return { open: false, restart: true, handled: true }
    if (answer === 'cancel') return { open: false, restart: false, handled: true }
    return { open: true, restart: false, handled: false }
  }
  if (code === 'KeyR' && phase === 'playing') return { open: true, restart: false, handled: true }
  return { open: false, restart: false, handled: false }
}

const COLOR_TITLE = 0xffffff
const COLOR_OPTION = 0xf0f000
const COLOR_HINT = 0x888888
const COLOR_BACKGROUND = 0x0d0d1a
const BACKGROUND_ALPHA = 0.88
const FONT_FAMILY = 'monospace'

export class RestartConfirm {
  private stage: Container
  private panelRoot: Container
  private background: Graphics
  private titleText: Text
  private optionsText: Text
  private hintText: Text
  private visible = false

  constructor(stage: Container) {
    this.stage = stage
    this.panelRoot = new Container()
    this.background = new Graphics()
    this.panelRoot.addChild(this.background)

    this.titleText = new Text({
      text: 'RESTART GAME?',
      style: new TextStyle({
        fill: COLOR_TITLE,
        fontSize: 36,
        fontFamily: FONT_FAMILY,
        fontWeight: 'bold',
        letterSpacing: 6,
      }),
    })
    this.panelRoot.addChild(this.titleText)

    this.optionsText = new Text({
      text: 'S - YES     N - NO',
      style: new TextStyle({
        fill: COLOR_OPTION,
        fontSize: 24,
        fontFamily: FONT_FAMILY,
        fontWeight: 'bold',
      }),
    })
    this.panelRoot.addChild(this.optionsText)

    this.hintText = new Text({
      text: 'Current game will be lost',
      style: new TextStyle({ fill: COLOR_HINT, fontSize: 16, fontFamily: FONT_FAMILY }),
    })
    this.panelRoot.addChild(this.hintText)
  }

  /** Idempotent. */
  show(): void {
    if (!this.visible) {
      this.stage.addChild(this.panelRoot)
      this.visible = true
    }
  }

  /** Idempotent. */
  hide(): void {
    if (this.visible) {
      this.stage.removeChild(this.panelRoot)
      this.visible = false
    }
  }

  isVisible(): boolean {
    return this.visible
  }

  resize(w: number, h: number): void {
    this.background.clear()
    this.background.rect(0, 0, w, h)
    this.background.fill({ color: COLOR_BACKGROUND, alpha: BACKGROUND_ALPHA })

    this.titleText.x = Math.floor((w - this.titleText.width) / 2)
    this.titleText.y = Math.floor(h * 0.35)
    this.optionsText.x = Math.floor((w - this.optionsText.width) / 2)
    this.optionsText.y = Math.floor(h * 0.52)
    this.hintText.x = Math.floor((w - this.hintText.width) / 2)
    this.hintText.y = Math.floor(h * 0.52) + 52
  }
}
