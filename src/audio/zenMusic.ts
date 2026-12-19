/**
 * Zen background music: a slow, quiet ambient pad synthesised with Web Audio.
 * No audio file; each chord swells in and out over several seconds.
 *
 * The caller passes the AudioContext and the node to connect to (Howler's
 * master gain, so the global mute also silences this music).
 */

/** Chord loop (Hz): Cmaj9, Am9, Fmaj7, G6 — soft, slow, no tension. */
export const ZEN_CHORDS: readonly (readonly number[])[] = [
  [130.81, 196.0, 246.94, 329.63],
  [110.0, 164.81, 261.63, 329.63],
  [87.31, 130.81, 220.0, 329.63],
  [98.0, 146.83, 246.94, 329.63],
]

/** Seconds each chord lasts (slow: far calmer than the regular BGM). */
export const ZEN_CHORD_SECONDS = 8
/** Peak gain of a single voice; the whole mix stays very quiet. */
export const ZEN_VOICE_GAIN = 0.04

export class ZenMusic {
  private timer: ReturnType<typeof setInterval> | null = null
  private step = 0
  private master: GainNode | null = null

  constructor(private readonly ctx: AudioContext, private readonly dest: AudioNode) {}

  isPlaying(): boolean {
    return this.timer !== null
  }

  start(): void {
    if (this.timer !== null) return
    try {
      void this.ctx.resume?.()
      this.master = this.ctx.createGain()
      this.master.gain.value = 1
      this.master.connect(this.dest)
      this.playChord()
      this.timer = setInterval(() => this.playChord(), ZEN_CHORD_SECONDS * 1000)
    } catch (err) {
      console.warn('ZenMusic: start failed', err)
    }
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    this.step = 0
    try {
      this.master?.disconnect()
    } catch {
      /* already disconnected */
    }
    this.master = null
  }

  private playChord(): void {
    if (this.master === null) return
    const chord = ZEN_CHORDS[this.step % ZEN_CHORDS.length]!
    this.step++
    const t0 = this.ctx.currentTime
    const dur = ZEN_CHORD_SECONDS + 2
    for (const freq of chord) {
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, t0)
      gain.gain.linearRampToValueAtTime(ZEN_VOICE_GAIN, t0 + dur * 0.4)
      gain.gain.linearRampToValueAtTime(0, t0 + dur)
      osc.connect(gain)
      gain.connect(this.master)
      osc.start(t0)
      osc.stop(t0 + dur)
    }
  }
}
