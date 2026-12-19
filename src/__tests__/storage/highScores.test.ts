import { describe, it, expect } from 'vitest'
import {
  STORAGE_KEY, loadScores, saveScores, qualifies, insertScore, sanitizeInitials, formatRecords,
  type StorageLike, type ScoreEntry,
} from '../../storage/highScores.js'

function fake(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => { data[k] = v },
  }
}
const e = (initials: string, score: number): ScoreEntry => ({ initials, score })

describe('persistence (C1)', () => {
  it('saved scores load back from a fresh read', () => {
    const s = fake()
    saveScores([e('AAA', 500), e('BBB', 100)], s)
    expect(loadScores(s)).toEqual([e('AAA', 500), e('BBB', 100)])
  })
})

describe('top 5 ordering (C2)', () => {
  it('caps at 5, sorted high to low, worst drops out', () => {
    let t: ScoreEntry[] = []
    for (const [i, sc] of [300, 100, 500, 200, 400, 250].entries()) t = insertScore(t, e('AAA', sc + i * 0))
    expect(t.map((x) => x.score)).toEqual([500, 400, 300, 250, 200])
  })
  it('tie keeps the old record above', () => {
    const t = insertScore([e('OLD', 100)], e('NEW', 100))
    expect(t.map((x) => x.initials)).toEqual(['OLD', 'NEW'])
  })
})

describe('qualifies (C4, C6)', () => {
  it('score 0 never qualifies', () => expect(qualifies([], 0)).toBe(false))
  it('any positive score qualifies when fewer than 5', () => expect(qualifies([e('AAA', 9)], 1)).toBe(true))
  const full = [e('AAA', 50), e('AAA', 40), e('AAA', 30), e('AAA', 20), e('AAA', 10)]
  it('beating the worst qualifies', () => expect(qualifies(full, 11)).toBe(true))
  it('tying or losing to the worst does not', () => {
    expect(qualifies(full, 10)).toBe(false)
    expect(qualifies(full, 5)).toBe(false)
  })
})

describe('initials (C5)', () => {
  it('uppercases, strips non A-Z, max 3', () => {
    expect(sanitizeInitials('a1b-c d')).toBe('ABC')
    expect(sanitizeInitials('ab')).toBe('AB')
  })
})

describe('empty / broken storage (C8, C9)', () => {
  it('empty table shows a clear message', () => expect(formatRecords([])).toMatch(/NO RECORDS/))
  it('null storage, corrupt JSON, wrong shapes → empty', () => {
    expect(loadScores(null)).toEqual([])
    expect(loadScores(fake({ [STORAGE_KEY]: '{not json' }))).toEqual([])
    expect(loadScores(fake({ [STORAGE_KEY]: '{"a":1}' }))).toEqual([])
    expect(loadScores(fake({ [STORAGE_KEY]: '[{"initials":"abc","score":"x"},5]' }))).toEqual([])
  })
  it('throwing storage does not throw', () => {
    const bad: StorageLike = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(loadScores(bad)).toEqual([])
    expect(saveScores([e('AAA', 1)], bad)).toBe(false)
  })
})
