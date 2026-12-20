/**
 * Sprint result overlay: shown when a Sprint ends (40 lines cleared, or top-out).
 * Final time, best time, record flag, and RETRY / MENU options
 * (keyboard: Enter = retry, Escape = menu).
 *
 * Lifecycle matches PauseModal/GameOverOverlay: not on stage until show().
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js'
import { formatTime } from '../storage/sprintTime.js'
import { SW, FONT_FAMILY as SW_FONT } from '../theme/synthwave.js'

const FONT_FAMILY = SW_FONT

export interface SprintResultInfo {
  /** Final time in ms, or null on top-out (no time). */
  timeMs: number | null
  bestMs: number | null
  isRecord: boolean
}

/** Text lines of the result (pure, for tests). */
export function formatSprintResult(info: SprintResultInfo): { title: string; lines: string[] } {
  if (info.timeMs === null) {
    return { title: 'TOP OUT', lines: [`BEST ${formatTime(info.bestMs)}`] }
  }
  const lines = [`TIME ${formatTime(info.timeMs)}`, `BEST ${formatTime(info.bestMs)}`]
  if (info.isRecord) lines.push('NEW RECORD!')
  return { title: 'SPRINT COMPLETE', lines }
}

export class SprintResultOverlay {
  onRetry: () => void = () => undefined
  onReturnToMenu: () => void = () => undefined

  private stage: Container
  private panelRoot = new Container()
  private background = new Graphics()
  private titleText: Text
  private bodyText: Text
  private retryButton: Container
  private menuButton: Container
  private visible = false
  private keyHandler: ((e: KeyboardEvent) => void) | null = null
  private w = 0
  private h = 0

  constructor(stage: Container) {
    this.stage = stage
    this.panelRoot.addChild(this.background)
    this.titleText = new Text({
      text: '',
      style: new TextStyle({ fontSize: 44, fontWeight: 'bold', fill: SW.magenta, fontFamily: FONT_FAMILY }),
    })
    this.titleText.anchor.set(0.5, 0)
    this.panelRoot.addChild(this.titleText)
    this.bodyText = new Text({
      text: '',
      style: new TextStyle({ fontSize: 26, fill: SW.cyan, fontFamily: FONT_FAMILY, align: 'center' }),
    })
    this.bodyText.anchor.set(0.5, 0)
    this.panelRoot.addChild(this.bodyText)
    this.retryButton = this.buildButton('RETRY')
    this.retryButton.on('pointerup', () => this.onRetry())
    this.panelRoot.addChild(this.retryButton)
    this.menuButton = this.buildButton('MENU')
    this.menuButton.on('pointerup', () => this.onReturnToMenu())
    this.panelRoot.addChild(this.menuButton)
  }

  show(info: SprintResultInfo): void {
    const f = formatSprintResult(info)
    this.titleText.text = f.title
    this.bodyText.text = f.lines.join('\n')
    this.layout()
    if (!this.visible) {
      this.stage.addChild(this.panelRoot)
      this.visible = true
      this.keyHandler = (e: KeyboardEvent): void => {
        if (e.code === 'Enter') {
          e.preventDefault()
          this.onRetry()
        } else if (e.code === 'Escape') {
          e.preventDefault()
          this.onReturnToMenu()
        }
      }
      window.addEventListener('keydown', this.keyHandler)
    }
  }

  hide(): void {
    if (this.visible) {
      this.stage.removeChild(this.panelRoot)
      this.visible = false
    }
    if (this.keyHandler !== null) {
      window.removeEventListener('keydown', this.keyHandler)
      this.keyHandler = null
    }
  }

  resize(w: number, h: number): void {
    this.w = w
    this.h = h
    this.layout()
  }

  private layout(): void {
    const { w, h } = this
    this.background.clear()
    this.background.rect(0, 0, w, h)
    this.background.fill({ color: SW.panelDark, alpha: 0.88 })
    this.titleText.x = w / 2
    this.titleText.y = h * 0.25
    this.bodyText.x = w / 2
    this.bodyText.y = h * 0.25 + 80
    this.placeButton(this.retryButton, w / 2, h * 0.62)
    this.placeButton(this.menuButton, w / 2, h * 0.62 + 70)
  }

  private buildButton(label: string): Container {
    const btn = new Container()
    btn.eventMode = 'static'
    btn.cursor = 'pointer'
    btn.addChild(new Graphics())
    const txt = new Text({
      text: label,
      style: new TextStyle({ fontSize: 22, fontWeight: 'bold', fill: SW.text, fontFamily: FONT_FAMILY }),
    })
    txt.anchor.set(0.5)
    btn.addChild(txt)
    return btn
  }

  private placeButton(btn: Container, x: number, y: number): void {
    const bg = btn.children[0] as Graphics
    const bw = Math.max(160, Math.min(300, this.w * 0.4))
    bg.clear()
    bg.roundRect(-bw / 2 - 2, -28, bw + 4, 56, 10)
    bg.fill({ color: SW.magenta, alpha: 0.9 })
    bg.roundRect(-bw / 2, -26, bw, 52, 8)
    bg.fill({ color: SW.panel, alpha: 0.95 })
    btn.x = x
    btn.y = y
  }
}
