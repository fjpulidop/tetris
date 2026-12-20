import type { ActivePiece, Vec3, Well } from './types.js'
import { WELL_DEPTH, WELL_HEIGHT, WELL_WIDTH } from './types.js'

export function createWell(width = WELL_WIDTH, depth = WELL_DEPTH, height = WELL_HEIGHT): Well {
  const cells = Array.from({ length: height }, () =>
    Array.from({ length: depth }, () => new Array<number>(width).fill(0)),
  )
  return { width, depth, height, cells }
}

export function pieceCells(piece: ActivePiece): Vec3[] {
  const [px, py, pz] = piece.pos
  return piece.blocks.map(([x, y, z]) => [px + x, py + y, pz + z] as Vec3)
}

/** Collision: outside side walls, below floor, or on a filled cell. Above the top is free. */
export function collides(well: Well, piece: ActivePiece): boolean {
  for (const [x, y, z] of pieceCells(piece)) {
    if (x < 0 || x >= well.width || z < 0 || z >= well.depth || y < 0) return true
    if (y < well.height && well.cells[y]![z]![x] !== 0) return true
  }
  return false
}

/** Writes piece into the well. Returns false if any block sits above the top. */
export function lockPiece(well: Well, piece: ActivePiece): boolean {
  let inside = true
  for (const [x, y, z] of pieceCells(piece)) {
    if (y >= well.height) inside = false
    else well.cells[y]![z]![x] = piece.kind + 1
  }
  return inside
}

export function isLayerFull(well: Well, y: number): boolean {
  return well.cells[y]!.every((row) => row.every((c) => c !== 0))
}

/** Removes full horizontal layers; everything above drops. Returns layers removed. */
export function clearLayers(well: Well): number {
  let cleared = 0
  let y = 0
  while (y < well.height) {
    if (isLayerFull(well, y)) {
      well.cells.splice(y, 1)
      well.cells.push(Array.from({ length: well.depth }, () => new Array<number>(well.width).fill(0)))
      cleared++
    } else {
      y++
    }
  }
  return cleared
}
