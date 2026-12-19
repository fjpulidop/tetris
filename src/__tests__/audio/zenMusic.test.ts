import { describe, it, expect, vi, afterEach } from 'vitest'
import { ZenMusic, ZEN_CHORDS, ZEN_CHORD_SECONDS, ZEN_VOICE_GAIN } from '../../audio/zenMusic.js'

function fakeCtx() {
  const oscs: { frequency: { value: number }; start: ReturnType<typeof vi.fn> }[] = []
  const node = () => ({
    gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  })
  const ctx = {
    currentTime: 0,
    resume: vi.fn(),
    createGain: vi.fn(node),
    createOscillator: vi.fn(() => {
      const o = { type: '', frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      oscs.push(o)
      return o
    }),
  }
  return { ctx, oscs }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('ZenMusic', () => {
  it('plays slow, quiet chords that loop and stops cleanly', () => {
    vi.useFakeTimers()
    const { ctx, oscs } = fakeCtx()
    const m = new ZenMusic(ctx as never, { } as never)
    m.start()
    expect(m.isPlaying()).toBe(true)
    expect(oscs).toHaveLength(ZEN_CHORDS[0]!.length)
    vi.advanceTimersByTime(ZEN_CHORD_SECONDS * 1000)
    expect(oscs).toHaveLength(ZEN_CHORDS[0]!.length + ZEN_CHORDS[1]!.length)
    m.stop()
    vi.advanceTimersByTime(ZEN_CHORD_SECONDS * 5000)
    expect(oscs).toHaveLength(ZEN_CHORDS[0]!.length + ZEN_CHORDS[1]!.length)
    expect(m.isPlaying()).toBe(false)
  })

  it('is calm: chords change no faster than every 6 s and voices stay quiet', () => {
    expect(ZEN_CHORD_SECONDS).toBeGreaterThanOrEqual(6)
    expect(ZEN_VOICE_GAIN).toBeLessThanOrEqual(0.05)
  })
})
