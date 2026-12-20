/**
 * Pure screen layout. Decides where the board, the HUD and the touch controls
 * go for a viewport, so that in portrait everything fits without scrolling.
 *
 * No pixi / DOM imports: it is unit-testable and shared by main.ts.
 */

export const BOARD_COLUMNS = 10
export const BOARD_ROW_COUNT = 20
/** Below this width the touch controls are shown. */
export const MOBILE_BREAKPOINT_PX = 768

export interface Rect { x: number; y: number; width: number; height: number }

export interface Layout {
  /** 'portrait': HUD strip above the board, controls below. 'side': HUD right of the board. */
  mode: 'portrait' | 'side'
  cellSize: number
  /** Board offset (top-left of the playfield). */
  offsetX: number
  offsetY: number
  board: Rect
  /** Compact HUD strip (portrait only). */
  hudStrip: Rect | null
  /** Touch controls band (portrait only). */
  controls: Rect | null
  /** Region where board gestures are recognised: board columns, full width, down to the controls. */
  gestureZone: Rect | null
}

const MARGIN = 6

/** True when the viewport should use the portrait (phone) layout. */
export function isPortraitLayout(width: number, height: number): boolean {
  return width < MOBILE_BREAKPOINT_PX && height >= width
}

export function computeLayout(width: number, height: number): Layout {
  if (!isPortraitLayout(width, height)) {
    const cellSize = Math.floor(Math.min(height * 0.9, width * 0.55) / BOARD_ROW_COUNT)
    const bw = cellSize * BOARD_COLUMNS
    const bh = cellSize * BOARD_ROW_COUNT
    const offsetX = Math.floor((width - bw) / 2)
    const offsetY = Math.floor((height - bh) / 2)
    return {
      mode: 'side',
      cellSize,
      offsetX,
      offsetY,
      board: { x: offsetX, y: offsetY, width: bw, height: bh },
      hudStrip: null,
      controls: null,
      gestureZone: null,
    }
  }

  const stripH = Math.max(58, Math.min(76, Math.floor(height * 0.1)))
  const rowH = Math.max(44, Math.min(58, Math.floor(height * 0.07)))
  const gap = 6
  const controlsH = rowH * 2 + gap * 3
  const availH = height - stripH - controlsH - MARGIN * 3
  const cellSize = Math.max(
    8,
    Math.floor(Math.min(availH / BOARD_ROW_COUNT, (width - MARGIN * 2) / BOARD_COLUMNS)),
  )
  const bw = cellSize * BOARD_COLUMNS
  const bh = cellSize * BOARD_ROW_COUNT
  const offsetX = Math.floor((width - bw) / 2)
  const hudStrip: Rect = { x: MARGIN, y: MARGIN, width: width - MARGIN * 2, height: stripH }
  const offsetY = hudStrip.y + stripH + MARGIN
  const controls: Rect = { x: 0, y: height - controlsH - MARGIN, width, height: controlsH }
  return {
    mode: 'portrait',
    cellSize,
    offsetX,
    offsetY,
    board: { x: offsetX, y: offsetY, width: bw, height: bh },
    hudStrip,
    controls,
    gestureZone: { x: 0, y: offsetY, width, height: controls.y - offsetY },
  }
}

/** True if `inner` lies fully inside the width x height viewport. */
export function fitsViewport(inner: Rect, width: number, height: number): boolean {
  return inner.x >= 0 && inner.y >= 0 && inner.x + inner.width <= width && inner.y + inner.height <= height
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

export function pointInRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height
}
