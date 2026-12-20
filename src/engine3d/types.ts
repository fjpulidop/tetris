export type Vec3 = readonly [number, number, number]
export type Axis = 'x' | 'y' | 'z'

export const WELL_WIDTH = 5
export const WELL_DEPTH = 5
export const WELL_HEIGHT = 12

/** Cell values: 0 empty, otherwise piece kind index + 1. y is up. */
export interface Well {
  readonly width: number
  readonly depth: number
  readonly height: number
  /** cells[y][z][x] */
  readonly cells: number[][][]
}

export interface ActivePiece {
  readonly kind: number
  readonly pos: Vec3
  readonly blocks: readonly Vec3[]
}

export interface Game3D {
  well: Well
  piece: ActivePiece | null
  nextKind: number
  score: number
  layersCleared: number
  over: boolean
  rng: () => number
}
