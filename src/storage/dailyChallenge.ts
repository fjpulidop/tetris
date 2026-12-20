/**
 * Daily challenge: a line goal per local day, accumulated across games, with a
 * streak and unlocked visual variants. Persisted in localStorage under one key.
 * Nothing here throws; missing/corrupt storage means a fresh state.
 *
 * Layer boundary: no imports.
 */

export const DAILY_STORAGE_KEY = 'blockdrop.daily.v1'

/** Lines to clear in a day to complete the challenge. */
export const DAILY_GOAL = 10

/** Visual variants unlocked in order, one per completed day (cycles). */
export const VARIANTS: readonly { id: string; name: string; color: number }[] = [
  { id: 'neon', name: 'NEON', color: 0x00f0ff },
  { id: 'sunset', name: 'SUNSET', color: 0xff7a3d },
  { id: 'aurora', name: 'AURORA', color: 0x7dff9b },
  { id: 'violet', name: 'VIOLET', color: 0xb26bff },
  { id: 'gold', name: 'GOLD', color: 0xffd23f },
]

export interface DailyState {
  /** Local date key YYYY-MM-DD the progress belongs to. */
  date: string
  /** Lines cleared on `date`. */
  progress: number
  /** Consecutive completed days. */
  streak: number
  /** Date key (YYYY-MM-DD) of the last completed day, or null. */
  lastCompleted: string | null
  /** Ids of unlocked variants. */
  variants: string[]
  /** Variant earned today (shown in menu), or null. */
  activeVariant: string | null
}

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

/** Local-date key YYYY-MM-DD. */
export function dateKey(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Whole-day difference b - a between two date keys (calendar days, DST-safe). */
export function dayDiff(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number]
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number]
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000)
}

function fresh(today: string): DailyState {
  return { date: today, progress: 0, streak: 0, lastCompleted: null, variants: [], activeVariant: null }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parse(raw: string | null, today: string): DailyState {
  if (raw === null) return fresh(today)
  try {
    const o = JSON.parse(raw) as Partial<DailyState>
    if (typeof o !== 'object' || o === null || typeof o.date !== 'string' || !DATE_RE.test(o.date)) {
      return fresh(today)
    }
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    const last = typeof o.lastCompleted === 'string' && DATE_RE.test(o.lastCompleted) ? o.lastCompleted : null
    const variants = Array.isArray(o.variants)
      ? o.variants.filter((v): v is string => typeof v === 'string' && VARIANTS.some((x) => x.id === v))
      : []
    const active = typeof o.activeVariant === 'string' && variants.includes(o.activeVariant) ? o.activeVariant : null
    return { date: o.date, progress: num(o.progress), streak: num(o.streak), lastCompleted: last, variants, activeVariant: active }
  } catch {
    return fresh(today)
  }
}

/** Roll the state over to `today`: reset daily progress, break a missed streak. */
export function rollover(s: DailyState, today: string): DailyState {
  let next = s
  if (s.date !== today) next = { ...s, date: today, progress: 0, activeVariant: null }
  if (next.lastCompleted !== null && dayDiff(next.lastCompleted, today) > 1) {
    next = { ...next, streak: 0 }
  }
  return next
}

/** Load the daily state for `today` (rolled over); never throws. */
export function loadDaily(
  storage: StorageLike | null = defaultStorage(),
  today: string = dateKey(),
): DailyState {
  if (storage === null) return fresh(today)
  let raw: string | null = null
  try {
    raw = storage.getItem(DAILY_STORAGE_KEY)
  } catch {
    raw = null
  }
  return rollover(parse(raw, today), today)
}

function save(storage: StorageLike | null, s: DailyState): void {
  if (storage === null) return
  try {
    storage.setItem(DAILY_STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* ignore */
  }
}

export interface DailyAddResult {
  state: DailyState
  /** True only when this call completed the goal (once per day). */
  completedNow: boolean
}

/** Add cleared lines to today's progress; completing the goal pays out once. */
export function addLines(
  lines: number,
  storage: StorageLike | null = defaultStorage(),
  today: string = dateKey(),
): DailyAddResult {
  let s = loadDaily(storage, today)
  const n = Number.isFinite(lines) && lines > 0 ? Math.floor(lines) : 0
  if (n === 0) return { state: s, completedNow: false }
  const wasDone = s.progress >= DAILY_GOAL
  s = { ...s, progress: s.progress + n }
  let completedNow = false
  if (!wasDone && s.progress >= DAILY_GOAL && s.lastCompleted !== today) {
    completedNow = true
    const streak = s.lastCompleted !== null && dayDiff(s.lastCompleted, today) === 1 ? s.streak + 1 : 1
    const variant = VARIANTS[s.variants.length % VARIANTS.length]!
    const variants = s.variants.includes(variant.id) ? s.variants : [...s.variants, variant.id]
    s = { ...s, streak, lastCompleted: today, variants, activeVariant: variant.id }
  }
  save(storage, s)
  return { state: s, completedNow }
}

/** Colour of the active variant (today's reward) or null. */
export function activeVariantColor(s: DailyState): number | null {
  return VARIANTS.find((v) => v.id === s.activeVariant)?.color ?? null
}

/** Menu text, e.g. "DAILY 3/10 · STREAK 2 · VARIANTS 1". */
export function formatDaily(s: DailyState): string {
  const done = s.progress >= DAILY_GOAL
  const prog = done ? 'DONE' : `${s.progress}/${DAILY_GOAL}`
  const variant = VARIANTS.find((v) => v.id === s.activeVariant)
  return `DAILY LINES ${prog}  ·  STREAK ${s.streak}  ·  VARIANTS ${s.variants.length}` +
    (variant ? `  ·  ${variant.name}` : '')
}
