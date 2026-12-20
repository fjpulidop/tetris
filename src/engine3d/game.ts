import { PIECES, PIECE_COUNT, rotateBlocks } from './pieces.js'
import type { ActivePiece, Axis, Game3D } from './types.js'
import { clearLayers, collides, createWell, lockPiece } from './well.js'

const LAYER_SCORE = [0, 100, 300, 600, 1000, 1500]

export function spawnPiece(game: Game3D, kind: number): ActivePiece {
  const blocks = PIECES[kind]!.blocks
  const maxY = Math.max(...blocks.map((b) => b[1]))
  const cx = Math.floor((game.well.width - 1) / 2)
  const cz = Math.floor((game.well.depth - 1) / 2)
  return { kind, blocks, pos: [cx, game.well.height - 1 - maxY, cz] }
}

function randomKind(rng: () => number): number {
  return Math.min(PIECE_COUNT - 1, Math.floor(rng() * PIECE_COUNT))
}

function spawnNext(game: Game3D): void {
  const piece = spawnPiece(game, game.nextKind)
  game.nextKind = randomKind(game.rng)
  if (collides(game.well, piece)) {
    game.piece = null
    game.over = true
  } else {
    game.piece = piece
  }
}

export function createGame(rng: () => number = Math.random): Game3D {
  const game: Game3D = {
    well: createWell(),
    piece: null,
    nextKind: randomKind(rng),
    score: 0,
    layersCleared: 0,
    over: false,
    rng,
  }
  spawnNext(game)
  return game
}

/** Move horizontally. Returns whether it moved. */
export function move(game: Game3D, dx: number, dz: number): boolean {
  const p = game.piece
  if (game.over || !p) return false
  const next: ActivePiece = { ...p, pos: [p.pos[0] + dx, p.pos[1], p.pos[2] + dz] }
  if (collides(game.well, next)) return false
  game.piece = next
  return true
}

/** Rotate 90° around an axis. Colliding rotation is not applied. */
export function rotate(game: Game3D, axis: Axis, dir: 1 | -1 = 1): boolean {
  const p = game.piece
  if (game.over || !p) return false
  const next: ActivePiece = { ...p, blocks: rotateBlocks(p.blocks, axis, dir) }
  if (collides(game.well, next)) return false
  game.piece = next
  return true
}

function settle(game: Game3D): void {
  const p = game.piece!
  const inside = lockPiece(game.well, p)
  game.piece = null
  if (!inside) {
    game.over = true
    return
  }
  const n = clearLayers(game.well)
  if (n > 0) {
    game.layersCleared += n
    game.score += LAYER_SCORE[Math.min(n, LAYER_SCORE.length - 1)]!
  }
  spawnNext(game)
}

/** One gravity step (or soft drop): descend one layer, or lock if resting. Returns true if it descended. */
export function step(game: Game3D): boolean {
  const p = game.piece
  if (game.over || !p) return false
  const next: ActivePiece = { ...p, pos: [p.pos[0], p.pos[1] - 1, p.pos[2]] }
  if (collides(game.well, next)) {
    settle(game)
    return false
  }
  game.piece = next
  return true
}

/** Drop to rest and lock. Returns rows fallen. */
export function hardDrop(game: Game3D): number {
  let n = 0
  // the final failing step() locks the piece and spawns the next one
  while (game.piece && !game.over && step(game)) n++
  return n
}
