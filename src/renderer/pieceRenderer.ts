/**
 * Piece renderer — draws the active falling piece and its ghost (drop preview).
 *
 * Ghost piece: the piece's projected landing position, rendered at 30% opacity.
 * Ghost position is computed by dropping the piece until isCollision returns true.
 */

import { Container, Graphics } from 'pixi.js'
import { BOARD_COLS, BOARD_ROWS, isCollision } from '../engine/board.js'
import type { GameState } from '../engine/gameState.js'
import { getCells } from '../engine/rotation.js'
import type { ActivePiece } from '../engine/rotation.js'
import { PIECE_COLORS } from '../engine/pieces.js'
import { CELL_COLORS } from './boardRenderer.js'
import { drawBeveledCell } from './cellStyle.js'

/** Alpha for the column guide under the falling piece. */
const GUIDE_ALPHA = 0.14

/** Alpha for ghost piece. */
const GHOST_ALPHA = 0.3

export class PieceRenderer {
  private container: Container
  /** Column guides: shaft from the piece down to where it will land. */
  private guide: Graphics
  /** Graphics objects for active piece cells (4 cells). */
  private pieceCells: Graphics[]
  /** Graphics objects for ghost piece cells (4 cells). */
  private ghostCells: Graphics[]

  private cellSize = 0
  private offsetX = 0
  private offsetY = 0

  constructor(stage: Container) {
    this.container = new Container()
    stage.addChild(this.container)

    // The guide lives beside (not inside) the piece container, over the board.
    this.guide = new Graphics()
    this.guide.alpha = GUIDE_ALPHA
    stage.addChild(this.guide)

    // Add the ghost first so the active piece stays on top of shared cells.
    this.ghostCells = []
    for (let i = 0; i < 4; i++) {
      const g = new Graphics()
      g.alpha = GHOST_ALPHA
      this.container.addChild(g)
      this.ghostCells.push(g)
    }

    this.pieceCells = []
    for (let i = 0; i < 4; i++) {
      const g = new Graphics()
      this.container.addChild(g)
      this.pieceCells.push(g)
    }
  }

  resize(cellSize: number, offsetX: number, offsetY: number): void {
    this.cellSize = cellSize
    this.offsetX = offsetX
    this.offsetY = offsetY

    this.container.x = offsetX
    this.container.y = offsetY
    this.guide.x = offsetX
    this.guide.y = offsetY
  }

  update(state: GameState): void {
    if (this.cellSize === 0) return

    const piece = state.activePiece

    if (piece === null) {
      // Clear all cells when no active piece (game over)
      this.clearAll()
      return
    }

    const colorIndex = PIECE_COLORS[piece.type]
    const color = CELL_COLORS[colorIndex] ?? 0xffffff

    // Compute ghost position
    const ghostPiece = this.computeGhost(state.board, piece)

    const ghostCells = getCells(ghostPiece)
    const activeCells = getCells(piece)

    // Draw ghost piece (only if it's different from active piece position)
    const ghostDiffers = ghostPiece.row !== piece.row
    this.drawGuide(activeCells, ghostCells, color)
    for (let i = 0; i < 4; i++) {
      const g = this.ghostCells[i]!
      g.clear()

      if (ghostDiffers) {
        const cellCoords = ghostCells[i]
        if (cellCoords === undefined) continue
        const [row, col] = cellCoords
        if (row < 0 || row >= BOARD_ROWS || col < 0 || col >= BOARD_COLS) continue

        const x = col * this.cellSize + 1
        const y = row * this.cellSize + 1
        const size = this.cellSize - 2
        g.roundRect(x, y, size, size, 2)
        g.fill({ color, alpha: 1 })
      }
    }

    // Draw active piece
    for (let i = 0; i < 4; i++) {
      const g = this.pieceCells[i]!
      g.clear()

      const cellCoords = activeCells[i]
      if (cellCoords === undefined) continue
      const [row, col] = cellCoords

      // Clip to visible board area (piece spawns above row 0)
      if (row >= BOARD_ROWS || col < 0 || col >= BOARD_COLS) continue

      const x = col * this.cellSize + 1
      const y = row * this.cellSize + 1
      const size = this.cellSize - 2
      drawBeveledCell(g, x, y, size, color)
    }
  }

  /**
   * Vertical guide per occupied column, from the piece's lowest cell in that
   * column to its landing cell, so the target columns read at a glance.
   */
  private drawGuide(
    active: readonly (readonly [number, number])[],
    ghost: readonly (readonly [number, number])[],
    color: number,
  ): void {
    const g = this.guide
    g.clear()
    const lowest = new Map<number, number>()
    for (const [row, col] of active) {
      if (col < 0 || col >= BOARD_COLS) continue
      lowest.set(col, Math.max(lowest.get(col) ?? -Infinity, row))
    }
    const landing = new Map<number, number>()
    for (const [row, col] of ghost) landing.set(col, Math.max(landing.get(col) ?? -Infinity, row))
    for (const [col, row] of lowest) {
      const top = Math.max(0, row + 1)
      const bottom = landing.get(col) ?? top
      if (bottom < top) continue
      g.rect(col * this.cellSize, top * this.cellSize, this.cellSize, (bottom - top + 1) * this.cellSize)
      g.fill({ color, alpha: 1 })
    }
  }

  /**
   * Compute the ghost piece position by dropping until collision.
   * The ghost row is the last valid row (one above where collision occurs).
   */
  private computeGhost(board: Uint8Array, piece: ActivePiece): ActivePiece {
    let ghostRow = piece.row
    while (!isCollision(board, getCells({ ...piece, row: ghostRow + 1 }))) {
      ghostRow++
    }
    return { ...piece, row: ghostRow }
  }

  private clearAll(): void {
    for (const g of this.pieceCells) g.clear()
    for (const g of this.ghostCells) g.clear()
    this.guide.clear()
  }
}
