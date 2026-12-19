import { describe, it, expect } from 'vitest'
import {
  SPRINT_STORAGE_KEY,
  formatTime,
  loadBestTime,
  submitSprintTime,
} from '../../storage/sprintTime.js'
import { STORAGE_KEY } from '../../storage/highScores.js'

function fake(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    data,
    getItem: (k: string) => (k in data ? data[k]! : null),
    setItem: (k: string, v: string) => { data[k] = v },
  }
}

describe('sprint best time storage', () => {
  it('C6: formats mm:ss.cc truncated; none -> --:--.--', () => {
    expect(formatTime(83456)).toBe('01:23.45')
    expect(formatTime(0)).toBe('00:00.00')
    expect(formatTime(9999)).toBe('00:09.99')
    expect(formatTime(null)).toBe('--:--.--')
    expect(formatTime(100 * 60 * 1000)).toBe('100:00.00')
  })

  it('C6: a saved time survives a reload (new read of the same storage)', () => {
    const st = fake()
    submitSprintTime(83456, st)
    expect(formatTime(loadBestTime(st))).toBe('01:23.45')
    expect(formatTime(loadBestTime(fake()))).toBe('--:--.--')
  })

  it('C13: first time and faster time are records; only one value is stored', () => {
    const st = fake()
    expect(submitSprintTime(60000, st)).toEqual({ isRecord: true, best: 60000 })
    expect(submitSprintTime(50000, st)).toEqual({ isRecord: true, best: 50000 })
    expect(Object.keys(st.data)).toEqual([SPRINT_STORAGE_KEY])
    expect(st.data[SPRINT_STORAGE_KEY]).toBe('50000')
  })

  it('C17: equal or slower time does not overwrite nor count as record', () => {
    const st = fake()
    submitSprintTime(50000, st)
    expect(submitSprintTime(50000, st)).toEqual({ isRecord: false, best: 50000 })
    expect(submitSprintTime(70000, st)).toEqual({ isRecord: false, best: 50000 })
    expect(st.data[SPRINT_STORAGE_KEY]).toBe('50000')
  })

  it('C19: no storage -> no record, no error', () => {
    expect(loadBestTime(null)).toBeNull()
    expect(submitSprintTime(1000, null)).toEqual({ isRecord: false, best: null })
    const throwing = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
    }
    expect(loadBestTime(throwing)).toBeNull()
    expect(submitSprintTime(1000, throwing).isRecord).toBe(false)
  })

  it.each(['abc', '0', '-5', 'NaN', 'Infinity', ''])('C19: invalid stored value %j is no record and gets overwritten', (bad) => {
    const st = fake({ [SPRINT_STORAGE_KEY]: bad })
    expect(loadBestTime(st)).toBeNull()
    expect(submitSprintTime(90000, st)).toEqual({ isRecord: true, best: 90000 })
  })

  it('uses its own key, apart from the score table', () => {
    expect(SPRINT_STORAGE_KEY).not.toBe(STORAGE_KEY)
    const st = fake()
    submitSprintTime(1234, st)
    expect(STORAGE_KEY in st.data).toBe(false)
  })
})
