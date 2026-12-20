/**
 * Synth — procedural WebAudio sound: distinct SFX per action and a looping
 * electronic soundtrack whose intensity follows the game level.
 * No audio files are needed. The AudioContext is injected so tests can fake it.
 */

export type SfxName =
  | 'move' | 'rotate' | 'softDrop' | 'hardDrop' | 'lock'
  | 'clear1' | 'clear2' | 'clear3' | 'clear4' | 'streak'
  | 'levelUp' | 'gameOver'

export interface MusicIntensity {
  bpm: number
  /** 0 bass only, 1 + hats, 2 + off-beat chords, 3 + arpeggio lead */
  layers: number
}

/** Pure mapping level → soundtrack intensity. Monotonic non-decreasing. */
export function musicIntensity(level: number): MusicIntensity {
  const l = Math.max(1, Math.floor(level) || 1)
  const bpm = Math.min(170, 100 + (l - 1) * 7)
  const layers = l >= 7 ? 3 : l >= 4 ? 2 : l >= 2 ? 1 : 0
  return { bpm, layers }
}

interface Tone { f: number; t: number; d: number; type: OscillatorType; g: number; slideTo?: number }

const hz = (semi: number): number => 110 * Math.pow(2, semi / 12) // semi 0 = A2

/** Tone sequences per sound; each name yields a different pattern. */
export function sfxTones(name: SfxName): Tone[] {
  switch (name) {
    case 'move':     return [{ f: hz(12), t: 0, d: 0.03, type: 'square', g: 0.05 }]
    case 'rotate':   return [{ f: hz(19), t: 0, d: 0.06, type: 'triangle', g: 0.14, slideTo: hz(26) }]
    case 'softDrop': return [{ f: hz(5), t: 0, d: 0.03, type: 'square', g: 0.05 }]
    case 'hardDrop': return [{ f: hz(-5), t: 0, d: 0.14, type: 'sawtooth', g: 0.2, slideTo: hz(-24) }]
    case 'lock':     return [{ f: hz(-12), t: 0, d: 0.09, type: 'square', g: 0.16 }]
    case 'clear1':   return [{ f: hz(12), t: 0, d: 0.12, type: 'sine', g: 0.2 }, { f: hz(16), t: 0.08, d: 0.14, type: 'sine', g: 0.2 }]
    case 'clear2':   return [0, 4, 7].map((s, i) => ({ f: hz(12 + s), t: i * 0.07, d: 0.14, type: 'sine' as OscillatorType, g: 0.2 }))
    case 'clear3':   return [0, 4, 7, 12].map((s, i) => ({ f: hz(12 + s), t: i * 0.06, d: 0.15, type: 'triangle' as OscillatorType, g: 0.22 }))
    case 'clear4':   return [0, 4, 7, 12, 16, 19].map((s, i) => ({ f: hz(12 + s), t: i * 0.05, d: 0.2, type: 'sawtooth' as OscillatorType, g: 0.16 }))
    // Streak: bright fast two-octave rising run, then a held chord — unmistakable vs. plain clears.
    case 'streak':   return [0, 4, 7, 12, 16, 19, 24, 28].map((s, i) => ({ f: hz(24 + s), t: i * 0.04, d: 0.25, type: 'square' as OscillatorType, g: 0.12 }))
    case 'levelUp':  return [0, 7, 12].map((s, i) => ({ f: hz(19 + s), t: i * 0.1, d: 0.2, type: 'triangle' as OscillatorType, g: 0.2 }))
    case 'gameOver': return [12, 8, 5, 0, -7].map((s, i) => ({ f: hz(s), t: i * 0.22, d: 0.4, type: 'sawtooth' as OscillatorType, g: 0.18, slideTo: hz(s - 2) }))
  }
}

// Minimal structural types so a fake context works in tests.
type Ctx = AudioContext

const BASS = [0, 0, 7, 0, 5, 5, 3, 7] // semitones above A1-ish, one per 8th
const ARP = [12, 16, 19, 24, 19, 16, 12, 7]

export class Synth {
  private ctx: Ctx | null = null
  private master: GainNode | null = null
  private musicBus: GainNode | null = null
  private sfxBus: GainNode | null = null
  private musicVol = 1
  private sfxVol = 1
  private level = 1
  private timer: ReturnType<typeof setInterval> | null = null
  private nextTime = 0
  private step = 0
  private running = false

  constructor(private readonly factory: () => Ctx | null = defaultFactory) {}

  private ensure(): Ctx | null {
    if (this.ctx) return this.ctx
    try {
      const c = this.factory()
      if (!c) return null
      this.ctx = c
      this.master = c.createGain()
      this.master.connect(c.destination)
      this.musicBus = c.createGain()
      this.musicBus.gain.value = this.musicVol
      this.musicBus.connect(this.master)
      this.sfxBus = c.createGain()
      this.sfxBus.gain.value = this.sfxVol
      this.sfxBus.connect(this.master)
    } catch {
      this.ctx = null
    }
    return this.ctx
  }

  setMuted(on: boolean): void {
    const c = this.ensure()
    if (c && this.master) this.master.gain.value = on ? 0 : 1
  }

  /** Music and sound effects have separate volumes (0..1). */
  setMusicVolume(v: number): void {
    this.musicVol = Math.min(1, Math.max(0, v))
    if (this.musicBus) this.musicBus.gain.value = this.musicVol
  }

  setSfxVolume(v: number): void {
    this.sfxVol = Math.min(1, Math.max(0, v))
    if (this.sfxBus) this.sfxBus.gain.value = this.sfxVol
  }

  getMusicVolume(): number { return this.musicVol }
  getSfxVolume(): number { return this.sfxVol }

  setLevel(level: number): void { this.level = level }
  getLevel(): number { return this.level }
  isMusicRunning(): boolean { return this.running }

  sfx(name: SfxName): void {
    const c = this.ensure()
    if (!c || !this.master) return
    try {
      void c.resume?.()
      const t0 = c.currentTime
      for (const tone of sfxTones(name)) this.tone(tone.f, t0 + tone.t, tone.d, tone.type, tone.g, tone.slideTo, this.sfxBus)
    } catch { /* silent degradation */ }
  }

  startMusic(): void {
    const c = this.ensure()
    if (!c) return
    try { void c.resume?.() } catch { /* ignore */ }
    this.stopTimer()
    this.running = true
    this.nextTime = c.currentTime + 0.05
    this.pump()
    this.timer = setInterval(() => this.pump(), 50)
  }

  /** Pause: stops scheduling; resume continues from the same step. */
  pauseMusic(): void {
    this.stopTimer()
    this.running = false
  }

  resumeMusic(): void {
    if (this.running) return
    this.startMusic()
  }

  stopMusic(): void {
    this.pauseMusic()
    this.step = 0
  }

  private stopTimer(): void {
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null }
  }

  private pump(): void {
    const c = this.ctx
    if (!c || !this.running) return
    try {
      while (this.nextTime < c.currentTime + 0.2) {
        const { bpm, layers } = musicIntensity(this.level)
        const eighth = 60 / bpm / 2
        const i = this.step % 8
        const t = this.nextTime
        this.tone(hz(-12 + (BASS[i] ?? 0)), t, eighth * 0.9, 'sawtooth', 0.1, undefined, this.musicBus)
        if (layers >= 1 && i % 2 === 1) this.tone(hz(40), t, 0.03, 'square', 0.03, undefined, this.musicBus)
        if (layers >= 2 && i % 4 === 2) this.tone(hz(7 + (BASS[i] ?? 0)), t, eighth * 1.6, 'triangle', 0.07, undefined, this.musicBus)
        if (layers >= 3) this.tone(hz(ARP[i] ?? 12), t, eighth * 0.8, 'square', 0.04, undefined, this.musicBus)
        this.nextTime += eighth
        this.step++
      }
    } catch { /* silent degradation */ }
  }

  private tone(f: number, t: number, d: number, type: OscillatorType, g: number, slideTo?: number, bus: GainNode | null = this.master): void {
    const c = this.ctx
    if (!c || !this.master) return
    const out = bus ?? this.master
    const o = c.createOscillator()
    const gain = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (slideTo !== undefined) o.frequency.linearRampToValueAtTime(slideTo, t + d)
    gain.gain.setValueAtTime(g, t)
    gain.gain.linearRampToValueAtTime(0.0001, t + d)
    o.connect(gain)
    gain.connect(out)
    o.start(t)
    o.stop(t + d + 0.02)
  }
}

function defaultFactory(): Ctx | null {
  const w = globalThis as unknown as { AudioContext?: new () => Ctx; webkitAudioContext?: new () => Ctx }
  const Ctor = w.AudioContext ?? w.webkitAudioContext
  return Ctor ? new Ctor() : null
}
