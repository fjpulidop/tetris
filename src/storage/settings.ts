/**
 * Player settings: chosen visual variant, reduced effects, separate music and
 * sound-effect volumes. Persisted in localStorage under one key. Nothing here
 * throws; missing/corrupt storage means defaults.
 *
 * Layer boundary: only storage helpers (types) are imported.
 */

import { VARIANTS, type StorageLike } from './dailyChallenge.js'

export const SETTINGS_STORAGE_KEY = 'blockdrop.settings.v1'

export interface Settings {
  /** Chosen variant id (must be unlocked to apply), or null for the default theme. */
  variant: string | null
  /** Fewer particles, rings and washes; no full-board flashes. */
  reduceEffects: boolean
  /** 0..1 */
  musicVolume: number
  /** 0..1 */
  sfxVolume: number
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  variant: null,
  reduceEffects: false,
  musicVolume: 1,
  sfxVolume: 1,
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const vol = (v: unknown, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d

/** Load settings; never throws. */
export function loadSettings(storage: StorageLike | null = defaultStorage()): Settings {
  if (storage === null) return { ...DEFAULT_SETTINGS }
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY)
    if (raw === null) return { ...DEFAULT_SETTINGS }
    const o = JSON.parse(raw) as Partial<Settings> | null
    if (typeof o !== 'object' || o === null) return { ...DEFAULT_SETTINGS }
    return {
      variant: typeof o.variant === 'string' && VARIANTS.some((v) => v.id === o.variant) ? o.variant : null,
      reduceEffects: o.reduceEffects === true,
      musicVolume: vol(o.musicVolume, DEFAULT_SETTINGS.musicVolume),
      sfxVolume: vol(o.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

/** Merge `patch` into the stored settings, persist, and return the result. */
export function saveSettings(
  patch: Partial<Settings>,
  storage: StorageLike | null = defaultStorage(),
): Settings {
  const next: Settings = { ...loadSettings(storage), ...patch }
  next.musicVolume = vol(next.musicVolume, 1)
  next.sfxVolume = vol(next.sfxVolume, 1)
  if (storage !== null) {
    try {
      storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }
  return next
}

/** Colour of the chosen variant if it is unlocked, otherwise null (default theme). */
export function chosenVariantColor(s: Settings, unlocked: readonly string[]): number | null {
  if (s.variant === null || !unlocked.includes(s.variant)) return null
  return VARIANTS.find((v) => v.id === s.variant)?.color ?? null
}
