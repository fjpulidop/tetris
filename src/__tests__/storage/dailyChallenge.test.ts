import { describe, it, expect } from 'vitest'
import {
  DAILY_GOAL,
  DAILY_STORAGE_KEY,
  addLines,
  dateKey,
  formatDaily,
  loadDaily,
} from '../../storage/dailyChallenge.js'

function fake() {
  const data: Record<string, string> = {}
  return {
    data,
    getItem: (k: string) => (k in data ? data[k]! : null),
    setItem: (k: string, v: string) => { data[k] = v },
  }
}

describe('daily challenge', () => {
  it('C1: progress accumulates across games and resets on a new local date', () => {
    const st = fake()
    addLines(4, st, '2026-03-01')
    addLines(3, st, '2026-03-01')
    expect(loadDaily(st, '2026-03-01').progress).toBe(7)
    expect(formatDaily(loadDaily(st, '2026-03-01'))).toContain(`7/${DAILY_GOAL}`)
    expect(loadDaily(st, '2026-03-02').progress).toBe(0)
  })

  it('C1: dateKey uses local date', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })

  it('C2: completing unlocks a variant and +1 streak only once', () => {
    const st = fake()
    const r = addLines(DAILY_GOAL, st, '2026-03-01')
    expect(r.completedNow).toBe(true)
    expect(r.state.streak).toBe(1)
    expect(r.state.variants).toHaveLength(1)
    const again = addLines(5, st, '2026-03-01')
    expect(again.completedNow).toBe(false)
    expect(again.state.streak).toBe(1)
    expect(again.state.variants).toHaveLength(1)
  })

  it('C2: consecutive days extend the streak, a skipped day resets it', () => {
    const st = fake()
    addLines(DAILY_GOAL, st, '2026-03-01')
    expect(addLines(DAILY_GOAL, st, '2026-03-02').state.streak).toBe(2)
    expect(loadDaily(st, '2026-03-04').streak).toBe(0)
    const r = addLines(DAILY_GOAL, st, '2026-03-04')
    expect(r.state.streak).toBe(1)
    expect(r.state.variants).toHaveLength(3)
  })

  it('C3: state survives a reload; corrupt storage is a fresh state', () => {
    const st = fake()
    addLines(DAILY_GOAL, st, '2026-03-01')
    addLines(2, st, '2026-03-02')
    const s = loadDaily(st, '2026-03-02')
    expect(s.streak).toBe(1)
    expect(s.progress).toBe(2)
    expect(s.variants).toHaveLength(1)
    st.data[DAILY_STORAGE_KEY] = '{broken'
    expect(loadDaily(st, '2026-03-02').streak).toBe(0)
    expect(loadDaily(null, '2026-03-02').progress).toBe(0)
  })
})
