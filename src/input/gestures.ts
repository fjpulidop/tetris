/**
 * Touch gestures over the play area (thumb-friendly, precise on phones).
 *
 *  - Drag sideways: the piece follows the finger one column per cell travelled
 *    (relative to where the touch began, so the finger never has to sit on the piece).
 *  - Tap: rotate clockwise.
 *  - Quick swipe down: hard drop. Slow drag down: soft drop.
 *  - Quick swipe up: hold.
 *
 * `GestureRecognizer` is pure (positions and timestamps in, actions out).
 */

import { GameAction } from '../engine/types.js'

/** Max travel (px) and duration (ms) for a touch to count as a tap. */
export const TAP_MAX_MOVE_PX = 10
export const TAP_MAX_MS = 250
/** A vertical swipe must cover this many cells within SWIPE_MAX_MS to be a flick. */
export const FLICK_MIN_CELLS = 2.5
export const SWIPE_MAX_MS = 260

type Intent = 'undecided' | 'horizontal' | 'vertical'

export class GestureRecognizer {
  private active = false
  private startX = 0
  private startY = 0
  private startT = 0
  private movedCols = 0
  private softCells = 0
  private intent: Intent = 'undecided'

  constructor(private cellSize: number) {}

  setCellSize(cellSize: number): void {
    this.cellSize = cellSize
  }

  isActive(): boolean {
    return this.active
  }

  down(x: number, y: number, t: number): void {
    this.active = true
    this.startX = x
    this.startY = y
    this.startT = t
    this.movedCols = 0
    this.softCells = 0
    this.intent = 'undecided'
  }

  move(x: number, y: number, _t: number): GameAction[] {
    void _t
    if (!this.active) return []
    const dx = x - this.startX
    const dy = y - this.startY
    if (this.intent === 'undecided') {
      if (Math.hypot(dx, dy) < TAP_MAX_MOVE_PX) return []
      this.intent = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical'
    }
    const out: GameAction[] = []
    if (this.intent === 'horizontal') {
      const cols = Math.trunc(dx / (this.cellSize * 0.9))
      while (this.movedCols < cols) { out.push(GameAction.MoveRight); this.movedCols++ }
      while (this.movedCols > cols) { out.push(GameAction.MoveLeft); this.movedCols-- }
    } else if (dy > 0) {
      // slow drag down: one soft-drop step per cell; flicks are decided on release
      const cells = Math.floor(dy / this.cellSize)
      while (this.softCells < cells) { out.push(GameAction.SoftDrop); this.softCells++ }
    }
    return out
  }

  up(x: number, y: number, t: number): GameAction[] {
    if (!this.active) return []
    this.active = false
    const dx = x - this.startX
    const dy = y - this.startY
    const dt = t - this.startT
    const dist = Math.hypot(dx, dy)
    if (dist < TAP_MAX_MOVE_PX && dt <= TAP_MAX_MS) return [GameAction.RotateCW]
    if (this.intent === 'vertical' && dt <= SWIPE_MAX_MS && Math.abs(dy) >= this.cellSize * FLICK_MIN_CELLS) {
      return [dy > 0 ? GameAction.HardDrop : GameAction.Hold]
    }
    return []
  }

  cancel(): void {
    this.active = false
  }
}

export interface GestureTarget {
  addEventListener(type: string, listener: (e: PointerEvent) => void, opts?: unknown): void
  removeEventListener(type: string, listener: (e: PointerEvent) => void): void
}

/**
 * Wire a recognizer to pointer events on `target`. Only touches that begin
 * inside `inZone` (and while `enabled()`) are tracked. Returns a teardown.
 */
export function attachGestures(
  target: GestureTarget,
  recognizer: GestureRecognizer,
  inZone: (x: number, y: number) => boolean,
  enabled: () => boolean,
  emit: (a: GameAction) => void,
): () => void {
  let pointerId: number | null = null
  const onDown = (e: PointerEvent): void => {
    if (!enabled() || pointerId !== null || !inZone(e.clientX, e.clientY)) return
    pointerId = e.pointerId
    recognizer.down(e.clientX, e.clientY, e.timeStamp)
  }
  const onMove = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return
    for (const a of recognizer.move(e.clientX, e.clientY, e.timeStamp)) emit(a)
  }
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return
    pointerId = null
    for (const a of recognizer.up(e.clientX, e.clientY, e.timeStamp)) emit(a)
  }
  const onCancel = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return
    pointerId = null
    recognizer.cancel()
  }
  target.addEventListener('pointerdown', onDown)
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', onUp)
  target.addEventListener('pointercancel', onCancel)
  return () => {
    target.removeEventListener('pointerdown', onDown)
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', onUp)
    target.removeEventListener('pointercancel', onCancel)
  }
}
