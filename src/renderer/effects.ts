/**
 * Synthwave line-clear and piece-lock effects.
 *
 * Line clear (scales with the number of lines, see lineClearProfile):
 *   - neon beam sweeping out from the centre of each cleared row
 *   - expanding shock rings (more rings for bigger clears)
 *   - coloured spark particles (pooled sprites, additive blend)
 *   - full-board colour wash for triples / tetrises
 * Piece lock: a coloured pulse on each locked cell plus a burst of dust
 *   sparks along the landing edge.
 *
 * Everything runs on pooled sprites or short-lived Graphics that are only
 * transformed (never redrawn) per frame, to stay cheap on WebGL.
 */

import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { GameEvent } from '../engine/types.js'
import { BOARD_COLS, BOARD_ROWS } from '../engine/board.js'
import { PIECE_COLORS } from '../engine/pieces.js'
import type { PieceType } from '../engine/types.js'
import { PIECE_PALETTE, SW } from '../theme/synthwave.js'

/** Particle lifetime in ms. */
const PARTICLE_DURATION_MS = 600
/** Lock-pulse lifetime in ms. */
const LOCK_PULSE_MS = 220
/** Dust sparks per locked column on the landing edge. */
const LOCK_SPARKS_PER_CELL = 3

/** Total particle pool size: 4 rows x 66 sparks + lock dust + buffer. */
const PARTICLE_POOL_SIZE = 520

/** Neon colours cycled across cleared rows. */
const CLEAR_COLORS = [SW.cyan, SW.magenta, SW.violet, SW.sunTop] as const

/** How big the line-clear effect is for a given number of lines (1–4). */
export interface LineClearProfile {
  particlesPerRow: number
  rings: number
  beamMs: number
  /** Alpha of the board-wide colour wash (0 = none). */
  washAlpha: number
  /** Ring/beam brightness multiplier. */
  intensity: number
}

/** Effect strength for a clear of `count` lines. Monotonic in count. */
export function lineClearProfile(count: number, streak = 0): LineClearProfile {
  const n = Math.max(1, Math.min(4, Math.round(count)))
  const k = Math.max(0, Math.min(MAX_STREAK, Math.floor(streak)))
  return {
    particlesPerRow: 30 + (n - 1) * 12 + k * 6,
    rings: n + Math.min(2, k),
    beamMs: 260 + (n - 1) * 80 + k * 20,
    washAlpha: Math.min(0.7, (n >= 4 ? 0.55 : n === 3 ? 0.25 : 0) + (k > 0 ? 0.06 * k : 0)),
    intensity: 0.6 + (n - 1) * 0.13 + k * 0.05,
  }
}

/** Gentler profile for "reduce effects": fewer particles/rings, no full-board wash. */
export function reduceProfile(p: LineClearProfile): LineClearProfile {
  return {
    particlesPerRow: Math.ceil(p.particlesPerRow / 4),
    rings: Math.min(1, p.rings),
    beamMs: Math.min(p.beamMs, 200),
    washAlpha: 0,
    intensity: p.intensity * 0.7,
  }
}

/** Streak steps beyond which the effect stops growing. */
export const MAX_STREAK = 5

/** Neon colour for a piece type (never white). */
export function lockColor(type: PieceType): number {
  return PIECE_PALETTE[PIECE_COLORS[type]] ?? SW.cyan
}

interface Particle {
  sprite: Sprite
  vx: number
  vy: number
  life: number
  maxLife: number
}

/** Short-lived Graphics animated only through transforms. */
interface Fx {
  g: Graphics
  life: number
  maxLife: number
  kind: 'beam' | 'ring' | 'wash' | 'pulse'
  baseAlpha: number
  /** Beam/ring/pulse growth target scale. */
  grow: number
  delay: number
}

export class EffectsRenderer {
  private container: Container
  private particlePool: Particle[]
  private fx: Fx[] = []

  private reduced = false
  private accent: number | null = null
  private cellSize = 0
  private offsetX = 0
  private offsetY = 0

  constructor(stage: Container) {
    this.container = new Container()
    stage.addChild(this.container)

    this.particlePool = []
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const sprite = new Sprite(Texture.WHITE)
      sprite.anchor.set(0.5)
      sprite.width = 4
      sprite.height = 4
      sprite.visible = false
      sprite.blendMode = 'add'
      this.container.addChild(sprite)
      this.particlePool.push({ sprite, vx: 0, vy: 0, life: 0, maxLife: PARTICLE_DURATION_MS })
    }
  }

  resize(cellSize: number, offsetX: number, offsetY: number): void {
    this.cellSize = cellSize
    this.offsetX = offsetX
    this.offsetY = offsetY
    this.container.x = offsetX
    this.container.y = offsetY
  }

  /** Reduce effects: fewer particles, no full-board flash, no lock dust. */
  setReduced(on: boolean): void { this.reduced = on }
  isReduced(): boolean { return this.reduced }

  /** Chosen variant colour used for the first beam colour (null = default theme). */
  setAccent(color: number | null): void { this.accent = color }

  /** Number of active animated effects (beams, rings, washes, pulses). For tests. */
  get activeFxCount(): number {
    return this.fx.length
  }

  /** Number of visible particles. For tests. */
  get activeParticleCount(): number {
    let n = 0
    for (const p of this.particlePool) if (p.sprite.visible) n++
    return n
  }

  onEvents(events: GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'line-clear') {
        const p = event.payload as { rows?: number[]; count?: number; combo?: number } | undefined
        if (p && Array.isArray(p.rows)) {
          // Engine combo: 1 = isolated clear, 2+ = consecutive placements with clears.
          const streak = Math.max(0, (p.combo ?? 1) - 1)
          this.triggerLineClear(p.rows, p.count ?? p.rows.length, streak)
        }
      } else if (event.type === 'piece-lock') {
        if (event.lock) this.triggerLock(event.lock.pieceType, event.lock.cells)
      }
    }
  }

  private addFx(
    kind: Fx['kind'], g: Graphics, ms: number, grow: number, baseAlpha: number, delay = 0
  ): void {
    g.blendMode = 'add'
    g.alpha = 0
    this.container.addChild(g)
    this.fx.push({ g, life: ms, maxLife: ms, kind, baseAlpha, grow, delay })
  }

  private triggerLineClear(rows: number[], count: number, streak = 0): void {
    if (this.cellSize === 0) return
    const base = lineClearProfile(count, streak)
    const profile = this.reduced ? reduceProfile(base) : base
    const s = this.cellSize
    const width = BOARD_COLS * s

    rows.forEach((row, i) => {
      const color = i % CLEAR_COLORS.length === 0 && this.accent !== null ? this.accent : CLEAR_COLORS[i % CLEAR_COLORS.length]!
      const cy = (row + 0.5) * s

      // Beam: bright core + wide neon band, pivoted at the row centre.
      const beam = new Graphics()
      beam.rect(-width / 2, -s / 2, width, s)
      beam.fill({ color, alpha: 0.85 })
      beam.rect(-width / 2, -s * 0.15, width, s * 0.3)
      beam.fill({ color: 0xfff4ff, alpha: 0.9 })
      beam.position.set(width / 2, cy)
      this.addFx('beam', beam, profile.beamMs, 1, Math.min(1, profile.intensity + 0.3))

      // Rings expanding from the row centre, staggered.
      for (let r = 0; r < profile.rings; r++) {
        const ring = new Graphics()
        ring.circle(0, 0, s * 1.2)
        ring.stroke({ width: Math.max(2, s * 0.14), color: r % 2 === 0 ? color : SW.magenta, alpha: 1 })
        ring.position.set(width / 2, cy)
        this.addFx('ring', ring, 420 + r * 60, 2.5 + profile.rings * 0.9, profile.intensity, r * 70)
      }

      this.spawnSparks(profile.particlesPerRow, width, cy, color)
    })

    if (profile.washAlpha > 0) {
      const wash = new Graphics()
      wash.rect(0, 0, width, BOARD_ROWS * s)
      wash.fill({ color: count >= 4 ? SW.magenta : SW.cyan, alpha: 1 })
      this.addFx('wash', wash, count >= 4 ? 520 : 320, 1, profile.washAlpha)
    }
  }

  private spawnSparks(n: number, width: number, y: number, color: number): void {
    let activated = 0
    for (const p of this.particlePool) {
      if (activated >= n) break
      if (p.sprite.visible) continue
      p.sprite.visible = true
      p.sprite.alpha = 1
      p.sprite.tint = Math.random() < 0.3 ? SW.text : color
      p.sprite.x = Math.random() * width
      p.sprite.y = y
      p.sprite.scale.set(Math.random() * 0.6 + 0.5)
      p.vx = (Math.random() - 0.5) * 5
      p.vy = -(Math.random() * 3.5 + 1)
      p.life = PARTICLE_DURATION_MS
      p.maxLife = PARTICLE_DURATION_MS
      activated++
    }
  }

  private triggerLock(type: PieceType, cells: readonly [number, number][]): void {
    if (this.cellSize === 0) return
    const s = this.cellSize
    const color = lockColor(type)
    const occupied = new Set(cells.map(([r, c]) => `${r},${c}`))

    for (const [row, col] of cells) {
      if (row < 0 || row >= BOARD_ROWS || col < 0 || col >= BOARD_COLS) continue
      // Pulse: coloured square with a bright core, scaling out and fading.
      const g = new Graphics()
      g.roundRect(-s / 2, -s / 2, s, s, 3)
      g.fill({ color, alpha: 0.9 })
      g.roundRect(-s * 0.3, -s * 0.3, s * 0.6, s * 0.6, 2)
      g.fill({ color: 0xfff4ff, alpha: 0.9 })
      g.position.set((col + 0.5) * s, (row + 0.5) * s)
      this.addFx('pulse', g, LOCK_PULSE_MS, 1.7, 0.9)

      // Dust sparks from the landing edge (cells with nothing of the piece below).
      if (!this.reduced && !occupied.has(`${row + 1},${col}`)) {
        let activated = 0
        for (const p of this.particlePool) {
          if (activated >= LOCK_SPARKS_PER_CELL) break
          if (p.sprite.visible) continue
          p.sprite.visible = true
          p.sprite.alpha = 1
          p.sprite.tint = color
          p.sprite.x = (col + Math.random()) * s
          p.sprite.y = (row + 1) * s
          p.sprite.scale.set(Math.random() * 0.4 + 0.4)
          p.vx = (Math.random() - 0.5) * 3
          p.vy = -(Math.random() * 1.5 + 0.3)
          p.life = 320
          p.maxLife = 320
          activated++
        }
      }
    }
  }

  /** Advance all active effects by dtMs. Called every render frame. */
  tick(dtMs: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]!
      if (f.delay > 0) {
        f.delay -= dtMs
        continue
      }
      f.life -= dtMs
      if (f.life <= 0) {
        this.container.removeChild(f.g)
        f.g.destroy()
        this.fx.splice(i, 1)
        continue
      }
      const t = 1 - f.life / f.maxLife // 0 → 1
      const fade = 1 - t
      switch (f.kind) {
        case 'beam':
          f.g.scale.set(Math.min(1, t * 6), 1 - t * 0.7)
          f.g.alpha = f.baseAlpha * fade
          break
        case 'ring':
          f.g.scale.set(0.3 + t * f.grow)
          f.g.alpha = f.baseAlpha * fade
          break
        case 'pulse':
          f.g.scale.set(0.9 + t * (f.grow - 0.9))
          f.g.alpha = f.baseAlpha * fade * fade
          break
        case 'wash':
          f.g.alpha = f.baseAlpha * fade * fade
          break
      }
    }

    // Frame-rate independent particle step (velocities are px per 16.67ms frame).
    const k = dtMs / 16.667
    for (const p of this.particlePool) {
      if (!p.sprite.visible) continue
      p.life -= dtMs
      if (p.life <= 0) {
        p.sprite.visible = false
        continue
      }
      p.sprite.x += p.vx * k
      p.sprite.y += p.vy * k
      p.vy += 0.1 * k
      p.sprite.alpha = Math.max(0, p.life / p.maxLife)
    }
  }
}
