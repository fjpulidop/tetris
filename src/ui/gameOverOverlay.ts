/**
 * Game-over overlay panel.
 *
 * Renders a full-viewport dark overlay with "GAME OVER" title, final score
 * and line count, and a "Return to Menu" button.
 *
 * Lifecycle (matches PauseModal pattern):
 *   - Construction does NOT add anything to the stage (hidden by default).
 *   - show(score, lines) adds panelRoot to stage and updates score text.
 *   - hide() removes panelRoot from stage.
 *   - Both show() and hide() are idempotent.
 *
 * Layer boundary: imports from pixi.js only.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js'
import type { PieceType } from '../engine/types.js'

const PIECE_ORDER: PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L']

/** Per-game summary shown below the score. */
export interface GameSummary {
  pieceCounts: Record<PieceType, number>
  /** Line-clear plays by lines cleared at once (1-4). */
  lineClears: Record<1 | 2 | 3 | 4, number>
}

/** Build the summary text lines (pieces row, plays row with total lines). */
export function formatSummary(summary: GameSummary, lines: number): string[] {
  const p = summary.pieceCounts
  const c = summary.lineClears
  return [
    'PIECES',
    PIECE_ORDER.slice(0, 4).map(t => `${t}:${p[t]}`).join('  '),
    PIECE_ORDER.slice(4).map(t => `${t}:${p[t]}`).join('  '),
    'PLAYS',
    `Single:${c[1]}  Double:${c[2]}`,
    `Triple:${c[3]}  Quad:${c[4]}`,
    `Total lines: ${lines}`,
  ]
}

const COLOR_TITLE = 0xffffff
const COLOR_SCORE = 0xaaaaff
const COLOR_BUTTON_TEXT = 0xffffff
const COLOR_BUTTON_BG = 0x1a1a3a
const COLOR_BACKGROUND = 0x0d0d1a
const BACKGROUND_ALPHA = 0.88
const FONT_FAMILY = 'monospace'

export class GameOverOverlay {
  /** Called when the "Return to Menu" button is tapped/clicked. Default is a no-op. */
  onReturnToMenu: () => void = () => undefined

  private stage: Container
  private panelRoot: Container
  private background: Graphics
  private titleText: Text
  private scoreText: Text
  private summaryText: Text
  private returnButton: Container
  /** Whether panelRoot is currently attached to the stage. */
  private visible = false

  constructor(stage: Container) {
    this.stage = stage

    // Build panel hierarchy — NOT added to stage here (hidden by default)
    this.panelRoot = new Container()

    // Full-viewport dark overlay
    this.background = new Graphics()
    this.panelRoot.addChild(this.background)

    // "GAME OVER" title
    const titleStyle = new TextStyle({
      fontSize: 48,
      fontWeight: 'bold',
      fill: COLOR_TITLE,
      fontFamily: FONT_FAMILY,
    })
    this.titleText = new Text({ text: 'GAME OVER', style: titleStyle })
    this.titleText.anchor.set(0.5, 0)
    this.panelRoot.addChild(this.titleText)

    // Score and lines display — populated in show()
    const scoreStyle = new TextStyle({
      fontSize: 22,
      fill: COLOR_SCORE,
      fontFamily: FONT_FAMILY,
    })
    this.scoreText = new Text({ text: '', style: scoreStyle })
    this.scoreText.anchor.set(0.5, 0)
    this.panelRoot.addChild(this.scoreText)

    // Summary (pieces by type, line-clear plays) — populated in show()
    const summaryStyle = new TextStyle({
      fontSize: 16,
      fill: COLOR_SCORE,
      fontFamily: FONT_FAMILY,
      align: 'center',
    })
    this.summaryText = new Text({ text: '', style: summaryStyle })
    this.summaryText.anchor.set(0.5, 0)
    this.panelRoot.addChild(this.summaryText)

    // Return to Menu button
    this.returnButton = this.buildButton('RETURN TO MENU')
    this.returnButton.on('pointerup', () => {
      this.onReturnToMenu()
    })
    this.panelRoot.addChild(this.returnButton)
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Build a pill-shaped interactive button container.
   * Dimensions are set in resize(); this method only establishes structure.
   */
  private buildButton(label: string): Container {
    const btn = new Container()
    btn.eventMode = 'static'
    btn.cursor = 'pointer'

    const bg = new Graphics()
    btn.addChild(bg)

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

  /**
   * Show the overlay with the given final score and line count.
   * Idempotent: calling show() when already visible does not add panelRoot twice
   * but does update the score text each time.
   */
  show(score: number, lines: number, summary?: GameSummary): void {
    this.scoreText.text = `Score: ${score}  Lines: ${lines}`
    this.summaryText.text = summary ? formatSummary(summary, lines).join('\n') : ''
    if (!this.visible) {
      this.stage.addChild(this.panelRoot)
      this.visible = true
    }
  }

  /**
   * Remove the overlay from the stage.
   * Idempotent: safe to call when already hidden.
   */
  hide(): void {
    if (this.visible) {
      this.stage.removeChild(this.panelRoot)
      this.visible = false
    }
  }

  /**
   * Reposition and resize the overlay to match the current viewport dimensions.
   * Should be called from main.ts handleResize() regardless of visibility.
   */
  resize(w: number, h: number): void {
    const buttonW = Math.max(160, Math.min(300, w * 0.4))
    const buttonH = 52

    // Redraw full-viewport background
    this.background.clear()
    this.background.rect(0, 0, w, h)
    this.background.fill({ color: COLOR_BACKGROUND, alpha: BACKGROUND_ALPHA })

    // Layout top-down so everything fits tall or short screens (mobile):
    // title, score, summary (scaled to fit), button pinned near the bottom.
    const margin = Math.max(8, h * 0.03)
    const titleSize = Math.max(24, Math.min(48, Math.floor(h * 0.08), Math.floor(w / 9)))
    this.titleText.style.fontSize = titleSize
    this.titleText.x = w / 2
    this.titleText.y = margin

    const scoreSize = Math.max(14, Math.min(22, Math.floor(w / 18)))
    this.scoreText.style.fontSize = scoreSize
    this.scoreText.x = w / 2
    this.scoreText.y = margin + titleSize * 1.3

    const buttonY = h - margin - buttonH / 2
    const summaryTop = this.scoreText.y + scoreSize * 1.6
    const summaryAvail = Math.max(40, buttonY - buttonH / 2 - margin - summaryTop)
    // 7 lines at ~1.25 line height; shrink font to fit available height
    const summarySize = Math.max(8, Math.min(18, Math.floor(summaryAvail / (7 * 1.25)), Math.floor(w / 24)))
    this.summaryText.style.fontSize = summarySize
    this.summaryText.style.lineHeight = summarySize * 1.25
    this.summaryText.x = w / 2
    this.summaryText.y = summaryTop

    // Redraw return button pill and reposition
    const bg = this.returnButton.children[0] as Graphics
    bg.clear()
    bg.roundRect(-buttonW / 2, -buttonH / 2, buttonW, buttonH, 8)
    bg.fill({ color: COLOR_BUTTON_BG, alpha: 0.9 })

    this.returnButton.x = w / 2
    this.returnButton.y = buttonY
  }
}
