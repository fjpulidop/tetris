import { describe, it, expect } from 'vitest'
import { PIECES, PIECE_COUNT, rotateBlocks, rotateVec } from '../../engine3d/pieces.js'
import { clearLayers, collides, createWell, isLayerFull, lockPiece, pieceCells } from '../../engine3d/well.js'
import { createGame, hardDrop, move, rotate, spawnPiece, step } from '../../engine3d/game.js'
import type { ActivePiece, Axis, Vec3 } from '../../engine3d/types.js'

const fixed = (kind: number) => () => (kind + 0.5) / PIECE_COUNT
const key = (bs: readonly Vec3[]) => bs.map((b) => b.join(',')).sort().join('|')

describe('well (C1)', () => {
  it('has width, depth and height', () => {
    const w = createWell()
    expect([w.width, w.depth, w.height]).toEqual([5, 5, 12])
    expect(w.cells).toHaveLength(12)
    expect(w.cells[0]).toHaveLength(5)
    expect(w.cells[0]![0]).toHaveLength(5)
  })
})

describe('pieces & rotation (C4)', () => {
  it('has 8 distinct tetracubes of 4 cubes', () => {
    expect(PIECES).toHaveLength(8)
    for (const p of PIECES) expect(new Set(p.blocks.map((b) => b.join(','))).size).toBe(4)
  })
  it('four rotations about any axis return the original', () => {
    for (const axis of ['x', 'y', 'z'] as Axis[])
      for (const p of PIECES) {
        let b: readonly Vec3[] = p.blocks
        for (let i = 0; i < 4; i++) b = rotateBlocks(b, axis, 1)
        expect(key(b)).toBe(key(p.blocks))
      }
  })
  it('opposite rotations cancel', () => {
    for (const axis of ['x', 'y', 'z'] as Axis[]) {
      const v: Vec3 = [1, 2, 3]
      expect(rotateVec(rotateVec(v, axis, 1), axis, -1)).toEqual(v)
    }
  })
  it('each axis rotation leaves its own axis coordinate', () => {
    expect(rotateVec([1, 2, 3], 'x', 1)[0]).toBe(1)
    expect(rotateVec([1, 2, 3], 'y', 1)[1]).toBe(2)
    expect(rotateVec([1, 2, 3], 'z', 1)[2]).toBe(3)
  })
  it('screws are chiral: not reachable from each other by rotation', () => {
    const seen = new Set<string>()
    const walk = (b: readonly Vec3[]) => {
      const norm = (bs: readonly Vec3[]) => {
        const mx = Math.min(...bs.map((c) => c[0])), my = Math.min(...bs.map((c) => c[1])), mz = Math.min(...bs.map((c) => c[2]))
        return key(bs.map((c) => [c[0] - mx, c[1] - my, c[2] - mz] as Vec3))
      }
      const q: (readonly Vec3[])[] = [b]
      while (q.length) {
        const c = q.pop()!
        const k = norm(c)
        if (seen.has(k)) continue
        seen.add(k)
        for (const a of ['x', 'y', 'z'] as Axis[]) q.push(rotateBlocks(c, a, 1))
      }
    }
    walk(PIECES[5]!.blocks)
    const left = seen.size
    const normR = key(PIECES[6]!.blocks)
    expect(left).toBe(12) // screw has a 2-fold symmetry, so 12 orientations
    expect(seen.has(normR)).toBe(false)
  })
  it('rotation into a wall is not applied', () => {
    const g = createGame(fixed(0))
    // bar along z at z=0..3, x=0: rotating about y by -1 maps it to x=0..-3 (out of well)
    const bar: ActivePiece = { kind: 0, pos: [0, 5, 0], blocks: [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 3]] }
    g.piece = bar
    expect(rotate(g, 'y', -1)).toBe(false)
    expect(g.piece).toBe(bar)
    // the other direction fits
    expect(rotate(g, 'y', 1)).toBe(true)
    expect(g.piece).not.toBe(bar)
  })
  it('rotation into a locked block is not applied', () => {
    const g = createGame(fixed(0))
    g.piece = { kind: 0, pos: [2, 5, 2], blocks: PIECES[0]!.blocks }
    g.well.cells[6]![2]![2] = 1 // above pivot: vertical rotation would hit it
    const before = g.piece
    expect(rotate(g, 'z', 1)).toBe(false)
    expect(rotate(g, 'z', -1)).toBe(false)
    expect(g.piece).toBe(before)
  })
})

describe('gravity (C2)', () => {
  it('spawns at the top and falls to the floor, then locks and spawns next', () => {
    const g = createGame(fixed(1)) // O
    const top = Math.max(...pieceCells(g.piece!).map((c) => c[1]))
    expect(top).toBe(g.well.height - 1)
    let steps = 0
    while (g.piece && g.well.cells.flat(2).every((c) => c === 0) && steps < 50) {
      step(g)
      steps++
    }
    expect(steps).toBe(g.well.height - 1 + 1)
    expect(g.well.cells[0]!.flat().filter((c) => c !== 0)).toHaveLength(4)
    expect(g.piece).not.toBeNull()
  })
  it('rests on another piece', () => {
    const g = createGame(fixed(1))
    hardDrop(g)
    hardDrop(g) // second O lands on the first (same column)
    const occupied = g.well.cells.map((l) => l.flat().filter((c) => c !== 0).length)
    expect(occupied[0]).toBe(4)
    expect(occupied[1]).toBe(4)
  })
})

describe('movement (C3)', () => {
  it('moves in x and z, stops at walls', () => {
    const g = createGame(fixed(1))
    const [x0, , z0] = g.piece!.pos
    expect(move(g, 1, 0)).toBe(true)
    expect(move(g, 0, -1)).toBe(true)
    expect(g.piece!.pos[0]).toBe(x0 + 1)
    expect(g.piece!.pos[2]).toBe(z0 - 1)
    while (move(g, 1, 0));
    expect(move(g, 1, 0)).toBe(false)
    while (move(g, 0, 1));
    expect(move(g, 0, 1)).toBe(false)
    while (move(g, -1, 0));
    while (move(g, 0, -1));
    expect(move(g, -1, 0)).toBe(false)
    expect(move(g, 0, -1)).toBe(false)
  })
  it('cannot move into a block', () => {
    const g = createGame(fixed(1))
    const cells = pieceCells(g.piece!)
    const c = cells.find((cc) => cc[0] === Math.max(...cells.map((k) => k[0])))!
    g.well.cells[c[1]]![c[2]]![c[0] + 1] = 1
    expect(move(g, 1, 0)).toBe(false)
  })
  it('soft drop (step) descends one layer; hard drop falls to rest', () => {
    const g = createGame(fixed(1))
    const y0 = g.piece!.pos[1]
    expect(step(g)).toBe(true)
    expect(g.piece!.pos[1]).toBe(y0 - 1)
    const fallen = hardDrop(g)
    expect(fallen).toBe(y0 - 1)
  })
})

describe('layer clear (C5)', () => {
  const fill = (w: ReturnType<typeof createWell>, y: number) => {
    for (const row of w.cells[y]!) row.fill(1)
  }
  it('removes a full layer and drops what is above', () => {
    const w = createWell()
    fill(w, 0)
    w.cells[1]![2]![3] = 7
    expect(isLayerFull(w, 0)).toBe(true)
    expect(clearLayers(w)).toBe(1)
    expect(w.cells[0]![2]![3]).toBe(7)
    expect(w.cells[1]!.flat().every((c) => c === 0)).toBe(true)
    expect(w.cells).toHaveLength(12)
  })
  it('clears several non-adjacent layers', () => {
    const w = createWell()
    fill(w, 0)
    fill(w, 2)
    w.cells[1]![0]![0] = 3
    w.cells[3]![1]![1] = 4
    expect(clearLayers(w)).toBe(2)
    expect(w.cells[0]![0]![0]).toBe(3)
    expect(w.cells[1]![1]![1]).toBe(4)
  })
  it('does not clear a partial layer', () => {
    const w = createWell()
    fill(w, 0)
    w.cells[0]![4]![4] = 0
    expect(clearLayers(w)).toBe(0)
  })
  it('game clears a layer when a piece completes it and scores', () => {
    const g = createGame(fixed(1)) // O: occupies 2x2 at floor
    // fill layer 0 except the 2x2 at x 2..3, z 2..3 where O lands (pos 2,2)
    for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) g.well.cells[0]![z]![x] = 9
    for (const [x, z] of [[2, 2], [3, 2], [2, 3], [3, 3]] as const) g.well.cells[0]![z]![x] = 0
    // 4 holes only: O fills them
    hardDrop(g)
    expect(g.layersCleared).toBe(1)
    expect(g.score).toBe(100)
    expect(g.well.cells[0]!.flat().every((c) => c === 0)).toBe(true)
  })
})

describe('game over (C6)', () => {
  it('ends when a new piece does not fit', () => {
    const g = createGame(fixed(1))
    g.well.cells[g.well.height - 2]!.forEach((r) => r.fill(5))
    g.well.cells[g.well.height - 2]![0]![0] = 0 // keep layer incomplete so it is not cleared
    hardDrop(g) // lands on top of filled layer; next spawn collides
    expect(g.over).toBe(true)
    expect(g.piece).toBeNull()
    expect(move(g, 1, 0)).toBe(false)
    expect(rotate(g, 'x')).toBe(false)
    expect(step(g)).toBe(false)
  })
  it('ends when a piece locks above the top', () => {
    const g = createGame(fixed(0))
    g.piece = { kind: 0, pos: [2, 12, 2], blocks: PIECES[0]!.blocks }
    g.well.cells[11]![2]![2] = 1
    step(g)
    expect(g.over).toBe(true)
  })
  it('spawn collides with filled cell', () => {
    const g = createGame(fixed(1))
    const p: ActivePiece = spawnPiece(g, 1)
    expect(collides(g.well, p)).toBe(false)
    expect(lockPiece(g.well, p)).toBe(true)
    expect(collides(g.well, p)).toBe(true)
  })
})
