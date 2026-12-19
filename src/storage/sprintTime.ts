/**
 * Sprint best time persisted in localStorage under its own key (separate from
 * the score table). Holds a single number of milliseconds as a string.
 * Missing, invalid (non-numeric, <= 0, NaN, Infinity) or unavailable storage
 * means "no record"; nothing here ever throws.
 *
 * Layer boundary: no imports.
 */

export const SPRINT_STORAGE_KEY = 'blockdrop.sprintBest.v1'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Best time in ms, or null when there is none (or it is invalid). */
export function loadBestTime(storage: StorageLike | null = defaultStorage()): number | null {
  if (storage === null) return null
  try {
    const raw = storage.getItem(SPRINT_STORAGE_KEY)
    if (raw === null || raw.trim() === '') return null
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

export interface SprintSubmit {
  /** True when this time is a new best and was saved. */
  isRecord: boolean
  /** Best time after the submission (null if none / storage unavailable). */
  best: number | null
}

/** Save `timeMs` if it beats the stored best (strictly lower). */
export function submitSprintTime(
  timeMs: number,
  storage: StorageLike | null = defaultStorage(),
): SprintSubmit {
  const best = loadBestTime(storage)
  if (storage === null || !Number.isFinite(timeMs) || timeMs <= 0) return { isRecord: false, best }
  if (best !== null && timeMs >= best) return { isRecord: false, best }
  try {
    storage.setItem(SPRINT_STORAGE_KEY, String(timeMs))
  } catch {
    return { isRecord: false, best }
  }
  return { isRecord: true, best: timeMs }
}

/** mm:ss.cc, truncated to hundredths (83456 ms -> "01:23.45"); null -> "--:--.--". */
export function formatTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '--:--.--'
  const cs = Math.floor(ms / 10)
  const minutes = Math.floor(cs / 6000)
  const seconds = Math.floor((cs % 6000) / 100)
  const hundredths = cs % 100
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(minutes)}:${pad(seconds)}.${pad(hundredths)}`
}
