/**
 * Neon glow layer: a soft halo in each piece's OWN colour behind locked cells,
 * the active piece and the ghost. Replaces the generic single-colour GlowFilter
 * (no filter pass => cheap, and every piece type glows differently).
 *
 * Halos are drawn with additive blending and only redrawn when something changes.
 */

import { Container, Graphics } from 'pixi.js'
import { BOARD_COLS, BOARD_ROWS } from '../engine/board.js'
import { PIECE_COLORS } from '../engine/pieces.js'
import { getCells } from '../engine/rotation.js'
import type { GameState } from '../engine/gameState.js'
import { PIECE_PALETTE } from '../theme/synthwave.js'

/** Glow colour for a piece colour index (never white). */
export function glowColorForIndex(index: number): number {
  return PIECE_PALETTE[index] ?? PIECE_PALETTE[1]!
}

/** A halo to draw: cell position, colour and strength. */
export interface Halo {
  row: number
  col: number
  color: number
  alpha: number
}

/** Halos for the locked board, active piece, in draw order. Pure. */
export function computeHalos(state: GameState): Halo[] {
  const halos: Halo[] = []
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const v = state.board[row * BOARD_COLS + col] ?? 0
      if (v !== 0) halos.push({ row, col, color: glowColorForIndex(v), alpha: 0.22 })
    }
  }
  const piece = state.activePiece
  if (piece) {
    const color = glowColorForIndex(PIECE_COLORS[piece.type])
    for (const [row, col] of getCells(piece)) {
      if (row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS) {
        halos.push({ row, col, color, alpha: 0.32 })
      }
    }
  }
  return halos
}

export class NeonGlow {
  private container: Container
  private g: Graphics
  private cellSize = 0
  private lastKey = ''

  /** @param layer parent container; the halo sits at index 0 so cells draw above it. */
  constructor(layer: Container) {
    this.container = new Container()
    this.g = new Graphics()
    this.g.blendMode = 'add'
    this.container.addChild(this.g)
    layer.addChildAt(this.container, 0)
  }

  resize(cellSize: number, offsetX: number, offsetY: number): void {
    this.cellSize = cellSize
    this.container.x = offsetX
    this.container.y = offsetY
    this.lastKey = ''
  }

  update(state: GameState): void {
    if (this.cellSize === 0) return
    const halos = computeHalos(state)
    const key = halos.map((h) => `${h.row},${h.col},${h.color}`).join('|')
    if (key === this.lastKey) return
    this.lastKey = key

    const g = this.g
    g.clear()
    const s = this.cellSize
    for (const h of halos) {
      // Two concentric rects approximate a soft falloff without a blur filter.
      g.roundRect(h.col * s - s * 0.35, h.row * s - s * 0.35, s * 1.7, s * 1.7, s * 0.5)
      g.fill({ color: h.color, alpha: h.alpha * 0.35 })
      g.roundRect(h.col * s - s * 0.15, h.row * s - s * 0.15, s * 1.3, s * 1.3, s * 0.35)
      g.fill({ color: h.color, alpha: h.alpha * 0.6 })
    }
  }
}
