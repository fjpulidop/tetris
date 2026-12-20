/**
 * HUD overlay — score, level, lines, next-piece preview.
 * Uses PixiJS v8 Text API: new Text({ text, style }).
 * Only updates text when values change to avoid unnecessary redraws.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js'
import type { GameState } from '../engine/gameState.js'
import { PIECE_SHAPES } from '../engine/pieces.js'
import type { PieceType } from '../engine/types.js'
import { SPRINT_LINES } from '../engine/gameState.js'
import { formatTime } from '../storage/sprintTime.js'
import { CELL_COLORS } from '../renderer/boardRenderer.js'
import { drawBeveledCell } from '../renderer/cellStyle.js'
import { PIECE_COLORS } from '../engine/pieces.js'
import { SW, FONT_FAMILY as SW_FONT } from '../theme/synthwave.js'

const LABEL_COLOR = SW.cyan
const VALUE_COLOR = SW.text
const PANEL_BACKGROUND = SW.panel
const COMBO_NOTICE_MS = 1200
/** Lines needed per level (mirrors the engine rule: level = floor(lines / 10) + 1). */
export const LINES_PER_LEVEL = 10
const LEVEL_BAR_W = 72
const LEVEL_BAR_H = 6
const LEVEL_BAR_TRACK = 0x2a2a55
const LEVEL_BAR_FILL = 0x8888cc
/** T-SPIN / B2B notices stay visible this long (ms) after the latest activation. */
export const PLAY_NOTICE_MS = 2000

/** Width of the HUD panel in pixels (used for layout). */
const HUD_PANEL_WIDTH = 120

const COUNT_ORDER: PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L']
const COUNT_ROW_H = 16

function formatCountRow(type: PieceType, n: number): string {
  return `${type}  ${String(n).padStart(3, ' ')}`
}

const PIECE_BOX_BORDER = SW.violet
const PIECE_BOX_FILL = SW.panelDark
const PIECE_BOX_W = 72
const PIECE_BOX_H = 44
const PIECE_BOX_PAD = 4

/** A rectangle in HUD-container coordinates. */
export interface HudBox { x: number; y: number; width: number; height: number }

/** Layout of the piece boxes, for tests and consumers. */
export interface HudLayout {
  holdLabel: string
  nextLabel: string
  holdBox: HudBox
  nextBox: HudBox
}

export class HUD {
  private container: Container
  private panel: Graphics

  // Text elements
  private scoreLabel: Text
  private scoreValue: Text
  private levelLabel: Text
  private levelValue: Text
  private levelBar: Graphics
  private levelBarY = 0
  private lastBarFilled = -1
  private barVisible = true
  private linesLabel: Text
  private linesValue: Text
  private comboNotice: Text
  private tSpinNotice: Text
  private b2bNotice: Text
  private tSpinTimeout: ReturnType<typeof setTimeout> | undefined
  private b2bTimeout: ReturnType<typeof setTimeout> | undefined
  private holdLabel: Text
  private holdPreview: Graphics
  private nextLabel: Text
  private nextPreview: Graphics
  private countLabel: Text
  private countRows: Record<PieceType, Text>
  private muteButton: Text
  private timerText: Text
  private lastTimer = ''
  private _onMuteToggle: ((muted: boolean) => void) | null = null
  private _muted = false

  // Cached values for change detection
  private lastScore = -1
  private lastLevel = -1
  private lastLines = -1
  private lastMode = ''
  private lastCombo = 0
  private comboTimeout: ReturnType<typeof setTimeout> | undefined
  private lastNextPiece = ''
  private lastHoldPiece: string | null = ''
  private lastCounts: Record<PieceType, number> | null = null
  private holdBox: HudBox = { x: 0, y: 0, width: 0, height: 0 }
  private nextBox: HudBox = { x: 0, y: 0, width: 0, height: 0 }

  private boardOffsetX = 0
  private boardOffsetY = 0
  private cellSize = 0

  constructor(stage: Container) {
    this.container = new Container()
    stage.addChild(this.container)

    this.panel = new Graphics()
    this.container.addChild(this.panel)

    const labelStyle = new TextStyle({ fill: LABEL_COLOR, fontSize: 12, fontFamily: SW_FONT })
    const valueStyle = new TextStyle({ fill: VALUE_COLOR, fontSize: 18, fontFamily: SW_FONT, fontWeight: 'bold' })

    this.scoreLabel = new Text({ text: 'SCORE', style: labelStyle })
    this.scoreValue = new Text({ text: '0', style: valueStyle })
    this.levelLabel = new Text({ text: 'LEVEL', style: labelStyle })
    this.levelValue = new Text({ text: '1', style: valueStyle })
    this.levelBar = new Graphics()
    this.linesLabel = new Text({ text: 'LINES', style: labelStyle })
    this.linesValue = new Text({ text: '0', style: valueStyle })
    this.comboNotice = new Text({
      text: '',
      style: { fill: SW.accent, fontSize: 14, fontFamily: SW_FONT, fontWeight: 'bold' },
    })
    this.comboNotice.anchor.x = 1
    this.comboNotice.visible = false
    const playNoticeStyle = { fill: SW.accent, fontSize: 14, fontFamily: SW_FONT, fontWeight: 'bold' } as const
    this.tSpinNotice = new Text({ text: 'T-SPIN', style: playNoticeStyle })
    this.tSpinNotice.anchor.x = 1
    this.tSpinNotice.visible = false
    this.b2bNotice = new Text({ text: 'B2B', style: playNoticeStyle })
    this.b2bNotice.anchor.x = 1
    this.b2bNotice.visible = false
    this.holdLabel = new Text({ text: 'HOLD', style: labelStyle })
    this.holdPreview = new Graphics()
    this.nextLabel = new Text({ text: 'NEXT', style: labelStyle })
    this.nextPreview = new Graphics()

    this.countLabel = new Text({ text: 'PIECES', style: labelStyle })
    const rowStyle = new TextStyle({ fill: VALUE_COLOR, fontSize: 12, fontFamily: SW_FONT })
    this.countRows = {} as Record<PieceType, Text>
    for (const t of COUNT_ORDER) {
      this.countRows[t] = new Text({ text: formatCountRow(t, 0), style: rowStyle })
    }

    for (const elem of [
      this.countLabel,
      ...COUNT_ORDER.map((t) => this.countRows[t]),
      this.scoreLabel, this.scoreValue,
      this.levelLabel, this.levelValue,
      this.levelBar,
      this.linesLabel, this.linesValue,
      this.comboNotice,
      this.tSpinNotice,
      this.b2bNotice,
      this.holdLabel,
      this.holdPreview,
      this.nextLabel,
      this.nextPreview,
    ]) {
      this.container.addChild(elem)
    }

    const muteStyle = new TextStyle({ fill: SW.magenta, fontSize: 12, fontFamily: SW_FONT, fontWeight: 'bold' })
    this.muteButton = new Text({ text: '[M] MUTE', style: muteStyle })
    this.muteButton.eventMode = 'static'
    this.muteButton.cursor = 'pointer'
    this.muteButton.on('pointerup', () => {
      this._muted = !this._muted
      this.updateMuteLabel()
      this._onMuteToggle?.(this._muted)
    })
    this.container.addChild(this.muteButton)

    this.timerText = new Text({ text: formatTime(0), style: valueStyle })
    this.timerText.visible = false
    this.container.addChild(this.timerText)
  }

  /** Compact horizontal strip (portrait phones); null = side panel. */
  private strip: HudBox | null = null
  private previewCell = 14

  /** True when laid out as the compact portrait strip. */
  isCompact(): boolean {
    return this.strip !== null
  }

  resize(cellSize: number, boardOffsetX: number, boardOffsetY: number, strip: HudBox | null = null): void {
    this.cellSize = cellSize
    this.boardOffsetX = boardOffsetX
    this.boardOffsetY = boardOffsetY
    this.strip = strip
    this.previewCell = strip ? 9 : 14

    this.layoutElements()
    // Force redraw of next piece preview on resize
    this.lastNextPiece = ''
    this.lastHoldPiece = ''
  }

  private layoutCompact(strip: HudBox): void {
    this.container.x = strip.x
    this.container.y = strip.y
    const pad = 8
    const w = strip.width
    const boxW = 44
    const boxH = 30
    const showSide = [this.countLabel, ...COUNT_ORDER.map((t) => this.countRows[t])]
    for (const e of showSide) e.visible = false

    const colX = [pad, pad + Math.floor(w * 0.27), pad + Math.floor(w * 0.43)]
    const place = (label: Text, value: Text, x: number): void => {
      label.x = x; label.y = 4
      value.x = x; value.y = 18
    }
    place(this.scoreLabel, this.scoreValue, colX[0]!)
    place(this.levelLabel, this.levelValue, colX[1]!)
    place(this.linesLabel, this.linesValue, colX[2]!)
    this.levelBar.x = colX[1]!
    this.levelBar.y = 42
    this.levelBarY = 42

    this.nextBox = { x: w - pad - boxW, y: 20, width: boxW, height: boxH }
    this.holdBox = { x: w - pad * 2 - boxW * 2, y: 20, width: boxW, height: boxH }
    this.nextLabel.x = this.nextBox.x; this.nextLabel.y = 4
    this.holdLabel.x = this.holdBox.x; this.holdLabel.y = 4
    this.nextPreview.x = this.nextBox.x + 4; this.nextPreview.y = this.nextBox.y + 3
    this.holdPreview.x = this.holdBox.x + 4; this.holdPreview.y = this.holdBox.y + 3

    this.muteButton.x = pad
    this.muteButton.y = 42
    this.timerText.x = colX[2]!
    this.timerText.y = 36

    // Notices float over the top of the board
    this.comboNotice.x = this.boardOffsetX - strip.x + 10 * this.cellSize - 6
    this.comboNotice.y = this.boardOffsetY - strip.y + 4
    for (const [i, notice] of [this.tSpinNotice, this.b2bNotice].entries()) {
      notice.x = this.comboNotice.x
      notice.y = this.comboNotice.y + (i + 1) * 18
    }

    this.panel.clear()
    this.panel.roundRect(0, 0, w, strip.height, 8)
    this.panel.fill({ color: PANEL_BACKGROUND, alpha: 0.85 })
    for (const b of [this.holdBox, this.nextBox]) {
      this.panel.roundRect(b.x, b.y, b.width, b.height, 4)
      this.panel.fill({ color: PIECE_BOX_BORDER, alpha: 1 })
      this.panel.roundRect(b.x + 1, b.y + 1, b.width - 2, b.height - 2, 3)
      this.panel.fill({ color: PIECE_BOX_FILL, alpha: 1 })
    }
  }

  private layoutElements(): void {
    if (this.strip) {
      this.layoutCompact(this.strip)
      return
    }
    for (const e of [this.countLabel, ...COUNT_ORDER.map((t) => this.countRows[t])]) e.visible = true
    const boardWidth = 10 * this.cellSize
    // Position HUD to the right of the board
    const hudX = this.boardOffsetX + boardWidth + 12
    const hudY = 20

    this.container.x = hudX
    this.container.y = hudY
    this.comboNotice.x = this.boardOffsetX - hudX - 8
    this.comboNotice.y = this.boardOffsetY - hudY + this.cellSize
    for (const [i, notice] of [this.tSpinNotice, this.b2bNotice].entries()) {
      notice.x = this.comboNotice.x
      notice.y = this.comboNotice.y + (i + 1) * this.cellSize
    }

    // Draw panel background
    let y = 12
    const pad = 8

    this.scoreLabel.x = pad
    this.scoreLabel.y = y
    y += 18

    this.scoreValue.x = pad
    this.scoreValue.y = y
    y += 28

    this.levelLabel.x = pad
    this.levelLabel.y = y
    y += 18

    this.levelValue.x = pad
    this.levelValue.y = y
    y += 24

    this.levelBar.x = pad
    this.levelBar.y = y
    this.levelBarY = y
    y += LEVEL_BAR_H + 14

    this.linesLabel.x = pad
    this.linesLabel.y = y
    y += 18

    this.linesValue.x = pad
    this.linesValue.y = y
    y += 36

    // HOLD box sits above the NEXT box
    this.holdLabel.x = pad
    this.holdLabel.y = y
    y += 18
    this.holdBox = { x: pad, y, width: PIECE_BOX_W, height: PIECE_BOX_H }
    this.holdPreview.x = pad + PIECE_BOX_PAD
    this.holdPreview.y = y + PIECE_BOX_PAD
    y += PIECE_BOX_H + 14

    this.nextLabel.x = pad
    this.nextLabel.y = y
    y += 18
    this.nextBox = { x: pad, y, width: PIECE_BOX_W, height: PIECE_BOX_H }
    this.nextPreview.x = pad + PIECE_BOX_PAD
    this.nextPreview.y = y + PIECE_BOX_PAD
    y += PIECE_BOX_H + 14

    this.countLabel.x = pad
    this.countLabel.y = y
    y += 18
    for (const t of COUNT_ORDER) {
      this.countRows[t].x = pad
      this.countRows[t].y = y
      y += COUNT_ROW_H
    }
    y += 10

    this.panel.clear()
    this.panel.roundRect(0, 0, HUD_PANEL_WIDTH, y + 30, 8)
    this.panel.fill({ color: PANEL_BACKGROUND, alpha: 0.85 })

    for (const b of [this.holdBox, this.nextBox]) {
      this.panel.roundRect(b.x, b.y, b.width, b.height, 4)
      this.panel.fill({ color: PIECE_BOX_BORDER, alpha: 1 })
      this.panel.roundRect(b.x + 1, b.y + 1, b.width - 2, b.height - 2, 3)
      this.panel.fill({ color: PIECE_BOX_FILL, alpha: 1 })
    }
    this.muteButton.x = pad
    this.muteButton.y = y
    this.timerText.x = pad
    this.timerText.y = y + 26
  }

  update(state: GameState): void {
    if (this.cellSize === 0) return

    // Only update text that has changed
    if (state.score !== this.lastScore) {
      this.scoreValue.text = String(state.score)
      this.lastScore = state.score
    }

    if (state.level !== this.lastLevel) {
      this.levelValue.text = String(state.level)
      this.lastLevel = state.level
    }

    if (state.lines !== this.lastLines || state.mode !== this.lastMode) {
      this.lastMode = state.mode
      this.linesValue.text =
        state.mode === 'sprint' ? `${Math.min(state.lines, SPRINT_LINES)}/${SPRINT_LINES}` : String(state.lines)
      this.lastLines = state.lines
    }

    this.updateLevelBar(state)

    this.timerText.visible = state.mode === 'sprint'
    if (state.mode === 'sprint') {
      const t = formatTime(state.elapsedMs)
      if (t !== this.lastTimer) {
        this.timerText.text = t
        this.lastTimer = t
      }
    }

    if (state.nextPiece !== this.lastNextPiece) {
      this.drawPiecePreview(this.nextPreview, state.nextPiece)
      this.lastNextPiece = state.nextPiece
    }

    if (state.holdPiece !== this.lastHoldPiece) {
      this.drawPiecePreview(this.holdPreview, state.holdPiece)
      this.lastHoldPiece = state.holdPiece
    }

    const counts = state.pieceCounts
    for (const t of COUNT_ORDER) {
      if (this.lastCounts === null || this.lastCounts[t] !== counts[t]) {
        this.countRows[t].text = formatCountRow(t, counts[t])
      }
    }
    this.lastCounts = { ...counts }

    // Show game over overlay
    if (state.phase === 'gameover') {
      // Could show a game-over indicator — for now handled by main.ts
    }
  }

  /** Redraw the next-level progress bar; hidden in SPRINT (level is fixed). */
  private updateLevelBar(state: GameState): void {
    const show = state.mode !== 'sprint'
    this.levelBar.visible = show
    this.barVisible = show
    const filled = state.lines % LINES_PER_LEVEL
    if (filled === this.lastBarFilled) return
    this.lastBarFilled = filled
    const bar = this.levelBar
    bar.clear()
    bar.roundRect(0, 0, LEVEL_BAR_W, LEVEL_BAR_H, 2)
    bar.fill({ color: LEVEL_BAR_TRACK, alpha: 1 })
    if (filled > 0) {
      bar.roundRect(0, 0, (LEVEL_BAR_W * filled) / LINES_PER_LEVEL, LEVEL_BAR_H, 2)
      bar.fill({ color: LEVEL_BAR_FILL, alpha: 1 })
    }
  }

  /** Level progress for tests: lines into the current level, of the total needed. */
  getLevelProgress(): { filled: number; total: number; visible: boolean; y: number } {
    return { filled: Math.max(0, this.lastBarFilled), total: LINES_PER_LEVEL, visible: this.barVisible, y: this.levelBarY }
  }

  /** Current layout of the HOLD and NEXT boxes (container-local coordinates). */
  getLayout(): HudLayout {
    return {
      holdLabel: this.holdLabel.text,
      nextLabel: this.nextLabel.text,
      holdBox: { ...this.holdBox },
      nextBox: { ...this.nextBox },
    }
  }

  /** Text of the seven piece-count rows in I,O,T,S,Z,J,L order (for tests). */
  getCountTexts(): string[] {
    return COUNT_ORDER.map((t) => this.countRows[t].text)
  }

  updateCombo(combo: number): void {
    if (combo === this.lastCombo) return
    this.lastCombo = combo
    clearTimeout(this.comboTimeout)
    this.comboTimeout = undefined
    this.comboNotice.visible = combo >= 2
    if (combo >= 2) {
      this.comboNotice.text = `COMBO x${combo}`
      this.comboTimeout = setTimeout(() => {
        this.comboNotice.visible = false
        this.comboTimeout = undefined
      }, COMBO_NOTICE_MS)
    }
  }

  /** Show the T-SPIN notice beside the board; re-triggering restarts its timer. */
  showTSpin(): void {
    clearTimeout(this.tSpinTimeout)
    this.tSpinNotice.visible = true
    this.tSpinTimeout = setTimeout(() => {
      this.tSpinNotice.visible = false
      this.tSpinTimeout = undefined
    }, PLAY_NOTICE_MS)
  }

  /** Show the B2B notice beside the board; re-triggering restarts its timer. */
  showBackToBack(): void {
    clearTimeout(this.b2bTimeout)
    this.b2bNotice.visible = true
    this.b2bTimeout = setTimeout(() => {
      this.b2bNotice.visible = false
      this.b2bTimeout = undefined
    }, PLAY_NOTICE_MS)
  }

  /** Show the notices a batch of engine events calls for. */
  showPlayNotices(events: readonly { type: string; payload?: unknown }[]): void {
    for (const e of events) {
      const p = e.payload as { tSpin?: boolean; backToBack?: boolean } | undefined
      if (e.type === 'piece-lock' && p?.tSpin) this.showTSpin()
      if (e.type === 'line-clear' && p?.backToBack) this.showBackToBack()
    }
  }

  setVisible(visible: boolean): void {
    this.container.visible = visible
  }

  /** Register callback invoked when the player clicks the mute button. */
  setOnMuteToggle(callback: (muted: boolean) => void): void {
    this._onMuteToggle = callback
  }

  /** Update the button label to reflect the current mute state. */
  setMuted(muted: boolean): void {
    this._muted = muted
    this.updateMuteLabel()
  }

  private updateMuteLabel(): void {
    this.muteButton.text = this._muted ? '[M] UNMUTE' : '[M] MUTE'
  }

  private drawPiecePreview(target: Graphics, pieceType: string | null): void {
    target.clear()
    if (pieceType === null) return

    const previewCellSize = this.previewCell
    const shapes = PIECE_SHAPES[pieceType as keyof typeof PIECE_SHAPES]
    if (!shapes) return
    const shape = shapes[0]
    if (!shape) return

    const colorIndex = PIECE_COLORS[pieceType as keyof typeof PIECE_COLORS] ?? 1
    const color = CELL_COLORS[colorIndex] ?? 0xffffff

    for (const [dr, dc] of shape) {
      const x = dc * previewCellSize
      const y = dr * previewCellSize
      drawBeveledCell(target, x, y, previewCellSize - 1, color)
    }
  }
}
