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
 * It also shows the top-5 table. When the final score qualifies, the player
 * first types 3 initials (keyboard, or the on-screen up/down arrows for touch);
 * nothing is saved until they confirm with ENTER / OK.
 *
 * Layer boundary: imports from pixi.js and ../storage/highScores.js.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js'
import {
  INITIALS_LENGTH,
  formatRecords,
  insertScore,
  loadScores,
  qualifies,
  saveScores,
} from '../storage/highScores.js'
import type { PieceType } from '../engine/types.js'
import { SW, FONT_FAMILY as SW_FONT } from '../theme/synthwave.js'

const SUMMARY_LINES = 7
const MAX_RECORD_LINES = 5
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

const COLOR_TITLE = SW.magenta
const COLOR_SCORE = SW.cyan
const COLOR_BUTTON_TEXT = SW.text
const COLOR_BUTTON_BG = SW.panel
const COLOR_BACKGROUND = SW.panelDark
const BACKGROUND_ALPHA = 0.88
const COLOR_ACCENT = SW.accent
const FONT_FAMILY = SW_FONT
const EMPTY_SLOT = ' '
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export class GameOverOverlay {
  /** Called when the "Return to Menu" button is tapped/clicked. Default is a no-op. */
  onReturnToMenu: () => void = () => undefined
  /** Called with true when initials entry starts and false when it ends. */
  onEntryActiveChange: (active: boolean) => void = () => undefined

  private stage: Container
  private panelRoot: Container
  private background: Graphics
  private titleText: Text
  private scoreText: Text
  private summaryText: Text
  private returnButton: Container
  private recordsText: Text
  private entryRoot: Container
  private entryPrompt: Text
  private entryInitialsText: Text
  private entryHint: Text
  private upButtons: Container[] = []
  private downButtons: Container[] = []
  private okButton: Container
  private slots: string[] = []
  private pendingScore = 0
  private entryActive = false
  private keyHandler: ((e: KeyboardEvent) => void) | null = null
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
    this.summaryText = new Text({
      text: '',
      style: new TextStyle({ fontSize: 16, fill: COLOR_SCORE, fontFamily: FONT_FAMILY, align: 'center' }),
    })
    this.summaryText.anchor.set(0.5, 0)
    this.panelRoot.addChild(this.summaryText)

    // Return to Menu button
    this.returnButton = this.buildButton('RETURN TO MENU')
    this.returnButton.on('pointerup', () => {
      this.onReturnToMenu()
    })
    this.panelRoot.addChild(this.returnButton)

    // Records table (single monospace text block)
    this.recordsText = new Text({
      text: '',
      style: new TextStyle({ fontSize: 20, fill: COLOR_SCORE, fontFamily: FONT_FAMILY, align: 'center' }),
    })
    this.recordsText.anchor.set(0.5, 0)
    this.panelRoot.addChild(this.recordsText)

    // Initials entry block (hidden unless the score qualifies)
    this.entryRoot = new Container()
    this.entryPrompt = new Text({
      text: 'NEW RECORD! ENTER YOUR INITIALS',
      style: new TextStyle({ fontSize: 20, fontWeight: 'bold', fill: COLOR_ACCENT, fontFamily: FONT_FAMILY }),
    })
    this.entryPrompt.anchor.set(0.5, 0)
    this.entryRoot.addChild(this.entryPrompt)
    this.entryInitialsText = new Text({
      text: '',
      style: new TextStyle({ fontSize: 44, fontWeight: 'bold', fill: COLOR_TITLE, fontFamily: FONT_FAMILY, letterSpacing: 12 }),
    })
    this.entryInitialsText.anchor.set(0.5, 0)
    this.entryRoot.addChild(this.entryInitialsText)
    this.entryHint = new Text({
      text: 'TYPE 3 LETTERS - BACKSPACE - ENTER TO SAVE',
      style: new TextStyle({ fontSize: 14, fill: COLOR_SCORE, fontFamily: FONT_FAMILY }),
    })
    this.entryHint.anchor.set(0.5, 0)
    this.entryRoot.addChild(this.entryHint)
    for (let i = 0; i < INITIALS_LENGTH; i++) {
      const up = this.buildButton('^')
      up.on('pointerup', () => this.cycleSlot(i, 1))
      const down = this.buildButton('v')
      down.on('pointerup', () => this.cycleSlot(i, -1))
      this.upButtons.push(up)
      this.downButtons.push(down)
      this.entryRoot.addChild(up)
      this.entryRoot.addChild(down)
    }
    this.okButton = this.buildButton('OK')
    this.okButton.on('pointerup', () => this.confirmEntry())
    this.entryRoot.addChild(this.okButton)
  }

  // ---------------------------------------------------------------------------
  // Initials entry
  // ---------------------------------------------------------------------------

  private refreshEntry(): void {
    this.entryInitialsText.text = this.slots.map((c) => (c === EMPTY_SLOT ? '_' : c)).join('')
  }

  private cycleSlot(i: number, dir: 1 | -1): void {
    if (!this.entryActive) return
    const cur = this.slots[i]!
    const idx = cur === EMPTY_SLOT ? (dir === 1 ? -1 : 0) : LETTERS.indexOf(cur)
    this.slots[i] = LETTERS[(idx + dir + LETTERS.length) % LETTERS.length]!
    this.refreshEntry()
  }

  /**
   * Feed one key (KeyboardEvent.key value) to the initials entry.
   * Letters fill the first empty slot (uppercased); anything else is ignored
   * except Backspace (clear last letter) and Enter (confirm when complete).
   */
  handleKey(key: string): void {
    if (!this.entryActive) return
    if (/^[a-zA-Z]$/.test(key)) {
      const i = this.slots.indexOf(EMPTY_SLOT)
      if (i !== -1) this.slots[i] = key.toUpperCase()
    } else if (key === 'Backspace') {
      for (let i = this.slots.length - 1; i >= 0; i--) {
        if (this.slots[i] !== EMPTY_SLOT) {
          this.slots[i] = EMPTY_SLOT
          break
        }
      }
    } else if (key === 'Enter') {
      this.confirmEntry()
      return
    }
    this.refreshEntry()
  }

  /** Save the entry. Does nothing unless all 3 letters are filled. */
  confirmEntry(): void {
    if (!this.entryActive || this.slots.includes(EMPTY_SLOT)) return
    const table = insertScore(loadScores(), { initials: this.slots.join(''), score: this.pendingScore })
    saveScores(table)
    this.endEntry()
    this.recordsText.text = formatRecords(table)
  }

  private beginEntry(score: number): void {
    this.entryActive = true
    this.pendingScore = score
    this.slots = Array<string>(INITIALS_LENGTH).fill(EMPTY_SLOT)
    this.refreshEntry()
    this.panelRoot.addChild(this.entryRoot)
    this.returnButton.visible = false
    this.recordsText.visible = false
    this.summaryText.visible = false
    this.keyHandler = (e: KeyboardEvent) => {
      // Swallow everything so no other listener sees it as a game key.
      e.preventDefault()
      e.stopPropagation()
      this.handleKey(e.key)
    }
    window.addEventListener('keydown', this.keyHandler, true)
    this.onEntryActiveChange(true)
  }

  private endEntry(): void {
    if (!this.entryActive) return
    this.entryActive = false
    this.panelRoot.removeChild(this.entryRoot)
    this.returnButton.visible = true
    this.recordsText.visible = true
    this.summaryText.visible = true
    if (this.keyHandler !== null) {
      window.removeEventListener('keydown', this.keyHandler, true)
      this.keyHandler = null
    }
    this.onEntryActiveChange(false)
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
      const table = loadScores()
      this.recordsText.text = formatRecords(table)
      if (qualifies(table, score)) this.beginEntry(score)
    }
  }

  /**
   * Remove the overlay from the stage.
   * Idempotent: safe to call when already hidden.
   */
  hide(): void {
    if (this.visible) {
      this.endEntry()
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

    // Top-down layout that fits tall and short screens (mobile): title, score,
    // records table, summary (fonts scaled to the room left), button pinned at the bottom.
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
    const contentTop = this.scoreText.y + scoreSize * 1.6
    const contentAvail = Math.max(60, buttonY - buttonH / 2 - margin - contentTop)
    const LH = 1.25
    // Reserve the table's max height up front so show()/confirm never need a re-layout.
    const recordLines = MAX_RECORD_LINES
    const summaryLines = SUMMARY_LINES
    // Share the room between records and summary proportionally to line counts.
    const fs = Math.max(8, Math.min(18, Math.floor(contentAvail / ((recordLines + summaryLines + 1) * LH)), Math.floor(w / 24)))
    this.recordsText.style.fontSize = fs
    this.recordsText.style.lineHeight = fs * LH
    this.recordsText.x = w / 2
    this.recordsText.y = contentTop
    this.summaryText.style.fontSize = fs
    this.summaryText.style.lineHeight = fs * LH
    this.summaryText.x = w / 2
    this.summaryText.y = contentTop + (recordLines + 1) * fs * LH

    const ey = contentTop
    this.entryRoot.x = 0
    this.entryRoot.y = 0
    this.entryPrompt.x = w / 2
    this.entryPrompt.y = ey
    this.entryInitialsText.x = w / 2
    this.entryInitialsText.y = ey + 68
    this.entryHint.x = w / 2
    this.entryHint.y = ey + 172
    const smallW = 44
    const smallH = 36
    const drawSmall = (btn: Container, bw: number, bh: number, x: number, y: number) => {
      const g = btn.children[0] as Graphics
      g.clear()
      g.roundRect(-bw / 2 - 2, -bh / 2 - 2, bw + 4, bh + 4, 10)
      g.fill({ color: SW.magenta, alpha: 0.9 })
      g.roundRect(-bw / 2, -bh / 2, bw, bh, 8)
      g.fill({ color: COLOR_BUTTON_BG, alpha: 0.95 })
      btn.x = x
      btn.y = y
    }
    const slotGap = 54
    for (let i = 0; i < INITIALS_LENGTH; i++) {
      const x = w / 2 + (i - (INITIALS_LENGTH - 1) / 2) * slotGap
      drawSmall(this.upButtons[i]!, smallW, smallH, x, ey + 38)
      drawSmall(this.downButtons[i]!, smallW, smallH, x, ey + 145)
    }
    drawSmall(this.okButton, 90, smallH, w / 2, ey + 215)

    // Redraw return button pill and reposition
    const bg = this.returnButton.children[0] as Graphics
    bg.clear()
    bg.roundRect(-buttonW / 2 - 2, -buttonH / 2 - 2, buttonW + 4, buttonH + 4, 10)
    bg.fill({ color: SW.magenta, alpha: 0.9 })
    bg.roundRect(-buttonW / 2, -buttonH / 2, buttonW, buttonH, 8)
    bg.fill({ color: COLOR_BUTTON_BG, alpha: 0.95 })

    this.returnButton.x = w / 2
    this.returnButton.y = buttonY
  }
}
