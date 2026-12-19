/**
 * T-Spin detection: a T piece that is locked right after a successful
 * rotation with at least 3 of the 4 corners around its centre occupied
 * (walls and floor count as occupied).
 */

import { isCollision } from './board.js'
import type { Board } from './board.js'
import type { ActivePiece } from './rotation.js'

/**
 * Centre of the T (the cell with three piece neighbours) per rotation, relative
 * to piece.row/col. The engine's T shapes are not centred in their 3x3 box.
 */
const T_CENTER: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 1],
  [1, 1],
  [1, 0],
]

const DIAGONALS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
]

/** True if the T piece (at its final resting position, not yet locked) sits in a T-Spin slot. */
export function isTSpin(board: Board, piece: ActivePiece): boolean {
  if (piece.type !== 'T') return false
  const [cr, cc] = T_CENTER[piece.rotation] ?? [1, 1]
  let occupied = 0
  for (const [dr, dc] of DIAGONALS) {
    if (isCollision(board, [[piece.row + cr + dr, piece.col + cc + dc]])) occupied++
  }
  return occupied >= 3
}
