import { PIECES } from '../engine3d/pieces.js'
import type { Game3D, Vec3 } from '../engine3d/types.js'
import { pieceCells } from '../engine3d/well.js'
import { project, type Camera } from './camera.js'

const COLORS = ['#00f0f0', '#f0f000', '#f0a000', '#a000f0', '#00f000', '#f00000', '#0000f0', '#ff40c0']

const CUBE_FACES: { idx: [number, number, number, number]; shade: number }[] = [
  { idx: [0, 1, 2, 3], shade: 0.6 }, // bottom
  { idx: [4, 5, 6, 7], shade: 1.0 }, // top
  { idx: [0, 1, 5, 4], shade: 0.8 },
  { idx: [1, 2, 6, 5], shade: 0.7 },
  { idx: [2, 3, 7, 6], shade: 0.8 },
  { idx: [3, 0, 4, 7], shade: 0.7 },
]

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16)
  const c = (v: number) => Math.round(v * f)
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`
}

export function renderGame(ctx: CanvasRenderingContext2D, game: Game3D, cam: Camera, w: number, h: number): void {
  const well = game.well
  const cx = w / 2
  const cy = h / 2
  const P = (p: Vec3) => project(p, well, cam, cx, cy)
  ctx.fillStyle = '#0b0221'
  ctx.fillRect(0, 0, w, h)

  const line = (a: Vec3, b: Vec3) => {
    const pa = P(a)
    const pb = P(b)
    ctx.moveTo(pa.sx, pa.sy)
    ctx.lineTo(pb.sx, pb.sy)
  }
  // floor grid and wall frame
  ctx.strokeStyle = 'rgba(120,80,255,0.55)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 0; i <= well.width; i++) line([i, 0, 0], [i, 0, well.depth])
  for (let i = 0; i <= well.depth; i++) line([0, 0, i], [well.width, 0, i])
  for (const [x, z] of [[0, 0], [well.width, 0], [0, well.depth], [well.width, well.depth]] as const) line([x, 0, z], [x, well.height, z])
  for (const y of [well.height]) {
    line([0, y, 0], [well.width, y, 0])
    line([well.width, y, 0], [well.width, y, well.depth])
    line([well.width, y, well.depth], [0, y, well.depth])
    line([0, y, well.depth], [0, y, 0])
  }
  ctx.stroke()

  // collect cubes (locked, ghost not shown, active)
  const cubes: { p: Vec3; color: string; active: boolean }[] = []
  for (let y = 0; y < well.height; y++)
    for (let z = 0; z < well.depth; z++)
      for (let x = 0; x < well.width; x++) {
        const c = well.cells[y]![z]![x]!
        if (c) cubes.push({ p: [x, y, z], color: COLORS[(c - 1) % COLORS.length]!, active: false })
      }
  if (game.piece) for (const p of pieceCells(game.piece)) if (p[1] < well.height) cubes.push({ p, color: COLORS[game.piece.kind]!, active: true })

  const depthOf = (c: { p: Vec3 }) => P([c.p[0] + 0.5, c.p[1] + 0.5, c.p[2] + 0.5]).depth
  cubes.sort((a, b) => depthOf(b) - depthOf(a))
  for (const cube of cubes) {
    const [x, y, z] = cube.p
    const corners = ([[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] as Vec3[]).map((o) =>
      P([x + o[0], y + o[1], z + o[2]]),
    )
    const faces = CUBE_FACES.map((f) => ({ f, d: f.idx.reduce((s, i) => s + corners[i]!.depth, 0) })).sort((a, b) => b.d - a.d)
    for (const { f } of faces.slice(2)) { // 3 nearest faces
      ctx.beginPath()
      f.idx.forEach((i, k) => (k ? ctx.lineTo(corners[i]!.sx, corners[i]!.sy) : ctx.moveTo(corners[i]!.sx, corners[i]!.sy)))
      ctx.closePath()
      ctx.fillStyle = shade(cube.color, f.shade)
      ctx.fill()
      ctx.strokeStyle = cube.active ? '#ffffff' : 'rgba(0,0,0,0.5)'
      ctx.stroke()
    }
  }

  // landing shadow of the active piece on the floor/stack for depth reading
  ctx.fillStyle = '#fff'
  ctx.font = '16px monospace'
  ctx.fillText(`Score ${game.score}   Layers ${game.layersCleared}   Next ${PIECES[game.nextKind]!.name}`, 12, 24)
  ctx.fillText('Flechas mover · Shift bajar · Espacio caída · A/D W/S Z/X rotar · Q/E cámara', 12, h - 12)
  if (game.over) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'
    ctx.fillRect(0, h / 2 - 40, w, 80)
    ctx.fillStyle = '#ff40c0'
    ctx.font = '36px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('GAME OVER — R reinicia', w / 2, h / 2 + 12)
    ctx.textAlign = 'left'
  }
}
