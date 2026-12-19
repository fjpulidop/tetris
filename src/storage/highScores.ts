/**
 * High-score table (top 5) persisted in the browser's localStorage.
 *
 * Storage format: key `blockdrop.highScores.v1` holds a JSON array of
 * `{ initials: string, score: number }`, best first. Anything that does not
 * parse into that shape is treated as an empty table (never throws).
 *
 * Rules: max 5 entries; score 0 never qualifies; on a tie the older entry
 * stays above the new one.
 *
 * Layer boundary: no imports (pure + the Storage interface).
 */

export const STORAGE_KEY = 'blockdrop.highScores.v1'
export const MAX_ENTRIES = 5
export const INITIALS_LENGTH = 3

export interface ScoreEntry {
  initials: string
  score: number
}

/** Minimal Storage surface, so tests can inject a fake. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null // access itself can throw (privacy modes)
  }
}

function isEntry(v: unknown): v is ScoreEntry {
  if (typeof v !== 'object' || v === null) return false
  const e = v as Record<string, unknown>
  return (
    typeof e.initials === 'string' &&
    /^[A-Z]{3}$/.test(e.initials) &&
    typeof e.score === 'number' &&
    Number.isFinite(e.score) &&
    e.score > 0
  )
}

/** Load the table. Unavailable/corrupt storage yields []. */
export function loadScores(storage: StorageLike | null = defaultStorage()): ScoreEntry[] {
  if (storage === null) return []
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (raw === null) return []
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data)) return []
    return data
      .filter(isEntry)
      .map((e) => ({ initials: e.initials, score: e.score }))
      .sort((a, b) => b.score - a.score) // stable: ties keep stored order
      .slice(0, MAX_ENTRIES)
  } catch {
    return []
  }
}

/** Persist the table. Returns false if storage failed (game keeps going). */
export function saveScores(
  scores: ScoreEntry[],
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (storage === null) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(scores.slice(0, MAX_ENTRIES)))
    return true
  } catch {
    return false
  }
}

/** Would this score enter the table? */
export function qualifies(scores: ScoreEntry[], score: number): boolean {
  if (!(score > 0)) return false
  if (scores.length < MAX_ENTRIES) return true
  const worst = scores[scores.length - 1]!
  return score > worst.score // tie with the worst: old record stays
}

/** Pure insert: returns a new table (sorted, capped, old wins ties). */
export function insertScore(scores: ScoreEntry[], entry: ScoreEntry): ScoreEntry[] {
  const next = [...scores]
  let idx = next.findIndex((e) => entry.score > e.score)
  if (idx === -1) idx = next.length
  next.splice(idx, 0, entry)
  return next.slice(0, MAX_ENTRIES)
}

/** Keep only A-Z (uppercased), max 3 chars. */
export function sanitizeInitials(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, INITIALS_LENGTH)
}

/** Text body for the table, or a clear empty-state message. */
export function formatRecords(scores: ScoreEntry[]): string {
  if (scores.length === 0) return 'NO RECORDS YET'
  return scores
    .map((e, i) => `${i + 1}. ${e.initials}  ${String(e.score).padStart(8, ' ')}`)
    .join('\n')
}
