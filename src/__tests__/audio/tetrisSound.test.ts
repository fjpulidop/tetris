import { describe, it, expect, vi } from 'vitest'
import { playTetrisSound, TETRIS_NOTES } from '../../audio/tetrisSound.js'

function fakeCtx() {
  const param = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  })
  const oscs: Array<{ start: ReturnType<typeof vi.fn> }> = []
  const sources: Array<{ start: ReturnType<typeof vi.fn>; buffer: { data: Float32Array } | null }> = []
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    createBuffer: (_c: number, len: number) => {
      const data = new Float32Array(len)
      return { data, getChannelData: () => data }
    },
    createBufferSource: () => {
      const s = { buffer: null, connect: vi.fn(), start: vi.fn() }
      sources.push(s)
      return s
    },
    createGain: () => ({ gain: param(), connect: vi.fn() }),
    createOscillator: () => {
      const o = { type: '', frequency: param(), connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      oscs.push(o)
      return o
    },
  }
  return { ctx, oscs, sources }
}

describe('playTetrisSound', () => {
  it('plays a non-silent noise burst and one oscillator per note, all started', () => {
    const { ctx, oscs, sources } = fakeCtx()
    playTetrisSound(ctx as never, {} as never)
    expect(sources).toHaveLength(1)
    expect(sources[0]!.start).toHaveBeenCalled()
    const data = (sources[0]!.buffer as unknown as { data: Float32Array }).data
    expect(data.some((v) => v !== 0)).toBe(true)
    expect(oscs).toHaveLength(TETRIS_NOTES.length)
    for (const o of oscs) expect(o.start).toHaveBeenCalled()
  })
})
