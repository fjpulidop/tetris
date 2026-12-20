/**
 * Animated synthwave background: gradient sky, striped sun and a perspective
 * horizon grid whose horizontal lines scroll toward the viewer over time.
 */

import { Container, Graphics } from 'pixi.js'
import { SW } from '../theme/synthwave.js'

/** Seconds for one full grid-row scroll cycle. */
export const GRID_CYCLE_S = 2

/** Number of horizontal grid lines in the floor. */
const FLOOR_LINES = 14

/**
 * Normalized depth positions (0 = horizon, 1 = bottom of screen) of the
 * floor's horizontal lines at time `timeMs`. Lines scroll toward the viewer.
 */
export function gridLinePositions(timeMs: number): number[] {
  const phase = (timeMs / 1000 / GRID_CYCLE_S) % 1
  const out: number[] = []
  for (let i = 0; i < FLOOR_LINES; i++) {
    const u = (i + phase) / FLOOR_LINES // 0..1 uniform in world depth
    out.push(u * u) // perspective: dense near the horizon
  }
  return out
}

/** Slow horizontal drift (px at width `w`) of the sky/sun/vanishing point: background-only parallax. */
export function backgroundSway(timeMs: number, w: number): number {
  return Math.sin(timeMs / 4000) * w * 0.06
}

export class BackgroundRenderer {
  private container = new Container()
  private g = new Graphics()
  private w = 0
  private h = 0
  private timeMs = 0

  constructor(stage: Container) {
    stage.addChild(this.container)
    this.container.addChild(this.g)
  }

  resize(w: number, h: number): void {
    this.w = w
    this.h = h
    this.draw()
  }

  /** Advance animation by `deltaMs` and redraw. */
  tick(deltaMs: number): void {
    this.timeMs += deltaMs
    this.draw()
  }

  getTimeMs(): number {
    return this.timeMs
  }

  private draw(): void {
    const { w, h, g } = this
    g.clear()
    if (w === 0 || h === 0) return
    const horizon = Math.floor(h * 0.62)
    const sway = backgroundSway(this.timeMs, w)

    // Sky gradient as bands
    const bands = 24
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1)
      const color = t < 0.5 ? lerp(SW.skyTop, SW.skyMid, t * 2) : lerp(SW.skyMid, SW.skyLow, (t - 0.5) * 2)
      g.rect(0, (horizon * i) / bands, w, horizon / bands + 1)
      g.fill({ color, alpha: 1 })
    }

    // Sun with stripe cut-outs
    const sunR = Math.min(w, h) * 0.22
    const sunX = w / 2 + sway
    const sunY = horizon - sunR * 0.25
    const slices = 14
    for (let i = 0; i < slices; i++) {
      const y0 = sunY - sunR + (2 * sunR * i) / slices
      const y1 = y0 + (2 * sunR) / slices
      const gap = i > slices * 0.45 ? ((i - slices * 0.45) / (slices * 0.55)) * 0.7 : 0
      const yTop = y0
      const yBot = y1 - (y1 - y0) * gap
      if (yBot <= yTop || yTop >= horizon) continue
      const yc = Math.min(yBot, horizon)
      const mid = (yTop + yc) / 2
      const dy = Math.abs(mid - sunY)
      const half = Math.sqrt(Math.max(0, sunR * sunR - dy * dy))
      g.rect(sunX - half, yTop, half * 2, yc - yTop)
      g.fill({ color: lerp(SW.sunTop, SW.sunBottom, (mid - (sunY - sunR)) / (2 * sunR)), alpha: 0.95 })
    }

    // Floor
    g.rect(0, horizon, w, h - horizon)
    g.fill({ color: SW.panelDark, alpha: 1 })

    // Horizon glow line
    g.rect(0, horizon - 1, w, 3)
    g.fill({ color: SW.magenta, alpha: 0.9 })

    // Horizontal scrolling lines
    const floorH = h - horizon
    for (const d of gridLinePositions(this.timeMs)) {
      const y = horizon + d * floorH
      g.moveTo(0, y)
      g.lineTo(w, y)
    }
    g.stroke({ width: 2, color: SW.magenta, alpha: 0.65 })

    // Vertical perspective lines converging to the vanishing point
    const cols = 24
    for (let i = -cols; i <= cols; i++) {
      g.moveTo(w / 2 + sway + i * 6, horizon)
      g.lineTo(w / 2 + sway * 0.4 + i * (w / cols) * 1.1, h)
    }
    g.stroke({ width: 1.5, color: SW.cyan, alpha: 0.45 })
  }
}

function lerp(a: number, b: number, t: number): number {
  const c = Math.max(0, Math.min(1, t))
  const r = Math.round(((a >> 16) & 255) * (1 - c) + ((b >> 16) & 255) * c)
  const gr = Math.round(((a >> 8) & 255) * (1 - c) + ((b >> 8) & 255) * c)
  const bl = Math.round((a & 255) * (1 - c) + (b & 255) * c)
  return (r << 16) | (gr << 8) | bl
}
