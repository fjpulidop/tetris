/**
 * Relief ("3D") look for a block, drawn with plain Graphics: a lit top/left
 * edge, a shaded bottom/right edge and a slightly lighter inner face, so
 * pieces read as raised blocks on the frontal board.
 */

import type { Graphics } from 'pixi.js'

/** Blend `color` toward white (amount > 0) or black (amount < 0). */
export function shadeColor(color: number, amount: number): number {
  const target = amount >= 0 ? 255 : 0
  const a = Math.abs(amount)
  const ch = (v: number): number => Math.round(v + (target - v) * a)
  const r = ch((color >> 16) & 255)
  const g = ch((color >> 8) & 255)
  const b = ch(color & 255)
  return (r << 16) | (g << 8) | b
}

/** Draw a raised block into `g` at (x, y) with side `size`. */
export function drawBeveledCell(g: Graphics, x: number, y: number, size: number, color: number): void {
  const bevel = Math.max(2, Math.round(size * 0.18))
  const r = x + size
  const b = y + size
  // Base face in the piece color
  g.rect(x, y, size, size)
  g.fill({ color, alpha: 1 })
  // Lit top and left edges
  g.poly([x, y, r, y, r - bevel, y + bevel, x + bevel, y + bevel])
  g.fill({ color: shadeColor(color, 0.55), alpha: 1 })
  g.poly([x, y, x + bevel, y + bevel, x + bevel, b - bevel, x, b])
  g.fill({ color: shadeColor(color, 0.3), alpha: 1 })
  // Shaded bottom and right edges
  g.poly([x, b, x + bevel, b - bevel, r - bevel, b - bevel, r, b])
  g.fill({ color: shadeColor(color, -0.5), alpha: 1 })
  g.poly([r, y, r, b, r - bevel, b - bevel, r - bevel, y + bevel])
  g.fill({ color: shadeColor(color, -0.35), alpha: 1 })
  drawGlass(g, x, y, size, bevel, color)
}

/**
 * Glass layer over a beveled face: a translucent diagonal sheen on the upper
 * half, a luminous rim in the piece color and a dark outer keyline so
 * neighbouring cells of the same color keep a visible boundary.
 */
function drawGlass(g: Graphics, x: number, y: number, size: number, bevel: number, color: number): void {
  const inner = size - bevel * 2
  // Sheen: diagonal band across the inner face (re-uses the lit edge color)
  g.poly([x + bevel, y + bevel, x + bevel + inner * 0.8, y + bevel, x + bevel, y + bevel + inner * 0.8])
  g.fill({ color: shadeColor(color, 0.55), alpha: 0.35 })
  // Dark keyline around the cell
  g.rect(x, y, size, size)
  g.stroke({ width: 1, color: shadeColor(color, -0.8), alpha: 0.9, alignment: 1 })
  // Luminous rim just inside the keyline
  g.rect(x + 1.5, y + 1.5, size - 3, size - 3)
  g.stroke({ width: 1, color: shadeColor(color, 0.7), alpha: 0.85 })
  // Specular glint
  g.circle(x + bevel + 1.5, y + bevel + 1.5, Math.max(1, size * 0.06))
  g.fill({ color: shadeColor(color, 0.55), alpha: 0.9 })
}
