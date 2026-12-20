/**
 * Synthwave theme: palette and typography shared by the whole UI.
 * Pure constants — no pixi imports — so every layer can use it.
 */

export const SW = {
  /** Deep night sky (top of gradient). */
  skyTop: 0x0b0221,
  /** Violet mid sky. */
  skyMid: 0x2a0a5e,
  /** Magenta haze at the horizon. */
  skyLow: 0x7a1b8f,
  magenta: 0xff2bd6,
  cyan: 0x00f0ff,
  violet: 0x9d4dff,
  sunTop: 0xffe14d,
  sunBottom: 0xff2b8a,
  /** Panel/background fills. */
  panel: 0x120533,
  panelDark: 0x07011a,
  well: 0x0c0328,
  text: 0xf4eaff,
  textDim: 0xb08cff,
  accent: 0xffe14d,
} as const

/** Retro display font stack (falls back to the platform monospace). */
export const FONT_FAMILY = "'Courier New', Courier, monospace"

/** Neon piece palette, keyed by color index 1–7 (I,O,T,S,Z,J,L). */
export const PIECE_PALETTE: Record<number, number> = {
  1: 0x00f0ff, // I — neon cyan
  2: 0xffe14d, // O — sun yellow
  3: 0xb44dff, // T — electric violet
  4: 0x39ff9c, // S — mint neon
  5: 0xff2b6e, // Z — hot pink-red
  6: 0x4d7cff, // J — laser blue
  7: 0xff8a2b, // L — sunset orange
}
