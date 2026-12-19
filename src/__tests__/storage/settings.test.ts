import { describe, it, expect } from 'vitest'
import { loadShakeEnabled, saveShakeEnabled, SHAKE_STORAGE_KEY, type StorageLike } from '../../storage/settings.js'

function memStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  }
}

describe('shake setting storage', () => {
  it('defaults to ON when nothing is stored or storage is unavailable', () => {
    expect(loadShakeEnabled(memStorage())).toBe(true)
    expect(loadShakeEnabled(null)).toBe(true)
  })

  it('persists OFF and ON across a reload (fresh load from same storage)', () => {
    const s = memStorage()
    saveShakeEnabled(false, s)
    expect(s.data.get(SHAKE_STORAGE_KEY)).toBe('0')
    expect(loadShakeEnabled(s)).toBe(false)
    saveShakeEnabled(true, s)
    expect(loadShakeEnabled(s)).toBe(true)
  })

  it('never throws on broken storage', () => {
    const broken: StorageLike = {
      getItem: () => { throw new Error('x') },
      setItem: () => { throw new Error('x') },
    }
    expect(loadShakeEnabled(broken)).toBe(true)
    expect(() => saveShakeEnabled(false, broken)).not.toThrow()
  })
})
