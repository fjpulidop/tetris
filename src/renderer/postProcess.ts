/**
 * Post-processing: a mild colour-preserving bloom on the board and piece
 * containers. Per-piece neon glow lives in neonGlow.ts (own colour per type),
 * so no single-colour GlowFilter is used here any more.
 *
 * Filters are skipped gracefully when running on Canvas 2D renderer.
 * HUD is NOT filtered.
 *
 * Note: @pixi/filter-bloom v5 is built for PixiJS v7 but works at runtime with
 * PixiJS v8; TypeScript types require casting.
 */

import { Container, RendererType } from 'pixi.js'
import type { Application, Filter } from 'pixi.js'
import { BloomFilter } from '@pixi/filter-bloom'

export function attachPostProcess(
  boardContainer: Container,
  pieceContainer: Container,
  app: Application
): void {
  if (app.renderer.type === RendererType.CANVAS) {
    return
  }

  try {
    boardContainer.filters = [new BloomFilter(1.0) as unknown as Filter]
    pieceContainer.filters = [new BloomFilter(1.2) as unknown as Filter]
  } catch (e) {
    console.warn('Post-processing filters could not be attached:', e)
  }
}
