import type { Axis, Vec3 } from './types.js'

/** The 8 free tetracubes (5 flat + 2 chiral screws + branch). Offsets from pivot. */
export const PIECES: readonly { name: string; blocks: readonly Vec3[] }[] = [
  { name: 'I', blocks: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0]] },
  { name: 'O', blocks: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]] },
  { name: 'L', blocks: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [1, 0, 1]] },
  { name: 'T', blocks: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [0, 0, 1]] },
  { name: 'S', blocks: [[-1, 0, 0], [0, 0, 0], [0, 0, 1], [1, 0, 1]] },
  { name: 'ScrewL', blocks: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 1]] },
  { name: 'ScrewR', blocks: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 1, 0]] },
  { name: 'Branch', blocks: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]] },
]

export const PIECE_COUNT = PIECES.length

/** Rotate an offset 90 degrees around an axis (dir 1 or -1). */
export function rotateVec(v: Vec3, axis: Axis, dir: 1 | -1): Vec3 {
  const [x, y, z] = v
  // normalise -0 to 0
  const n = (a: number): number => (a === 0 ? 0 : a)
  if (axis === 'x') return dir === 1 ? [x, n(-z), y] : [x, z, n(-y)]
  if (axis === 'y') return dir === 1 ? [z, y, n(-x)] : [n(-z), y, x]
  return dir === 1 ? [n(-y), x, z] : [y, n(-x), z]
}

export function rotateBlocks(blocks: readonly Vec3[], axis: Axis, dir: 1 | -1): Vec3[] {
  return blocks.map((b) => rotateVec(b, axis, dir))
}
