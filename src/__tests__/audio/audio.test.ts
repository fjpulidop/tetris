import { describe, it, expect, vi } from 'vitest'
import { Synth, musicIntensity, sfxTones, type SfxName } from '../../audio/synth.js'
import { AudioManager, clearSound } from '../../audio/audioManager.js'
import { Haptics, clearPattern } from '../../audio/haptics.js'
import { GameAction } from '../../engine/types.js'

function fakeCtx() {
  const oscs: { f: number; type: string }[] = []
  const param = () => ({ value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() })
  const ctx = {
    currentTime: 0,
    destination: {},
    resume: vi.fn(),
    createGain: () => ({ gain: param(), connect: vi.fn() }),
    createOscillator: () => {
      const o = { type: 'sine', frequency: param(), connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      oscs.push({ get f() { return o.frequency.setValueAtTime.mock.calls[0]?.[0] }, get type() { return o.type } } as never)
      return o
    },
  }
  return { ctx: ctx as unknown as AudioContext, raw: ctx, oscs }
}

describe('C1 sounds', () => {
  it('rotate, lock, clear and game over are different sounds', () => {
    const names: SfxName[] = ['rotate', 'lock', 'clear1', 'gameOver']
    const sigs = names.map((n) => JSON.stringify(sfxTones(n)))
    expect(new Set(sigs).size).toBe(names.length)
  })

  it('AudioManager plays a different sound per event', () => {
    const played: string[] = []
    const synth = { sfx: (n: string) => played.push(n), stopMusic: vi.fn(), setLevel: vi.fn(), setMuted: vi.fn() } as unknown as Synth
    const am = new AudioManager(synth)
    am.onAction(GameAction.RotateCW)
    am.onEvents([{ type: 'piece-lock' }])
    am.onEvents([{ type: 'line-clear', payload: { count: 1, combo: 1, backToBack: false } }])
    am.onEvents([{ type: 'game-over' }])
    expect(played).toEqual(['rotate', 'lock', 'clear1', 'gameOver'])
  })

  it('music intensity rises with level', () => {
    let prev = musicIntensity(1)
    for (let l = 2; l <= 15; l++) {
      const cur = musicIntensity(l)
      expect(cur.bpm).toBeGreaterThanOrEqual(prev.bpm)
      expect(cur.layers).toBeGreaterThanOrEqual(prev.layers)
      prev = cur
    }
    expect(musicIntensity(10).bpm).toBeGreaterThan(musicIntensity(1).bpm)
    expect(musicIntensity(10).layers).toBeGreaterThan(musicIntensity(1).layers)
  })

  it('level-up event raises soundtrack level', () => {
    const setLevel = vi.fn()
    const synth = { sfx: vi.fn(), setLevel } as unknown as Synth
    new AudioManager(synth).onEvents([{ type: 'level-up', payload: { level: 5 } }])
    expect(setLevel).toHaveBeenCalledWith(5)
  })

  it('music schedules notes, pauses with the game and resumes', () => {
    vi.useFakeTimers()
    const { ctx, raw, oscs } = fakeCtx()
    const am = new AudioManager(new Synth(() => ctx))
    am.onPhaseChange('playing')
    expect(oscs.length).toBeGreaterThan(0)
    raw.currentTime = 1
    vi.advanceTimersByTime(100)
    const running = oscs.length
    expect(running).toBeGreaterThan(0)
    am.onPhaseChange('paused')
    const atPause = oscs.length
    raw.currentTime = 5
    vi.advanceTimersByTime(1000)
    expect(oscs.length).toBe(atPause)
    am.onPhaseChange('playing')
    expect(oscs.length).toBeGreaterThan(atPause)
    vi.useRealTimers()
  })

  it('higher level schedules more voices per second of music', () => {
    const count = (level: number) => {
      vi.useFakeTimers()
      const { ctx, raw, oscs } = fakeCtx()
      const s = new Synth(() => ctx)
      s.setLevel(level)
      s.startMusic()
      for (let t = 0; t < 4; t += 0.05) { raw.currentTime = t; vi.advanceTimersByTime(50) }
      s.stopMusic()
      vi.useRealTimers()
      return oscs.length
    }
    expect(count(10)).toBeGreaterThan(count(1))
  })

  it('works without WebAudio', () => {
    const am = new AudioManager(new Synth(() => null))
    expect(() => {
      am.onAction(GameAction.RotateCW)
      am.onPhaseChange('playing')
      am.onEvents([{ type: 'game-over' }])
    }).not.toThrow()
  })
})

describe('C3 streak sound', () => {
  it('streak differs from simple clear', () => {
    expect(clearSound({ count: 1, combo: 1 })).toBe('clear1')
    expect(clearSound({ count: 1, combo: 2 })).toBe('streak')
    expect(clearSound({ count: 2, combo: 1, backToBack: true })).toBe('streak')
    expect(JSON.stringify(sfxTones('streak'))).not.toBe(JSON.stringify(sfxTones('clear1')))
  })
})

describe('C2 haptics', () => {
  it('vibrates on line clear', () => {
    const vibrate = vi.fn(() => true)
    new Haptics({ vibrate }).onEvents([{ type: 'line-clear', payload: { count: 2, combo: 1 } }])
    expect(vibrate).toHaveBeenCalledWith(clearPattern(2, false))
  })
  it('does not vibrate for other events', () => {
    const vibrate = vi.fn(() => true)
    new Haptics({ vibrate }).onEvents([{ type: 'piece-lock' }])
    expect(vibrate).not.toHaveBeenCalled()
  })
  it('no vibration API: play continues without error', () => {
    const h = new Haptics({})
    expect(h.isSupported()).toBe(false)
    expect(() => h.onEvents([{ type: 'line-clear', payload: { count: 4 } }])).not.toThrow()
    expect(() => new Haptics(undefined).onEvents([{ type: 'line-clear', payload: { count: 1 } }])).not.toThrow()
  })
  it('throwing vibrate is swallowed', () => {
    const h = new Haptics({ vibrate: () => { throw new Error('x') } })
    expect(() => h.onEvents([{ type: 'line-clear', payload: { count: 1 } }])).not.toThrow()
  })
})
