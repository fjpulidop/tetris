/**
 * Synthesised Tetris (4-line clear) sound effect — Web Audio, no files.
 *
 * A noise "impact" burst plus a rising square-wave arpeggio, clearly
 * different from the (1-3 line) clear sounds. Connected to `destination`
 * so the caller can route it through Howler's master gain (mute support).
 *
 * Layer boundary: no imports; context types are structural.
 */

/** Notes (Hz) of the rising arpeggio: C5 E5 G5 C6. */
export const TETRIS_NOTES = [523.25, 659.25, 783.99, 1046.5] as const

export function playTetrisSound(ctx: AudioContext, destination: AudioNode): void {
  const t0 = ctx.currentTime

  // Impact: short decaying white-noise burst
  const length = Math.floor(ctx.sampleRate * 0.25)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length)
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  const noiseGain = ctx.createGain()
  noiseGain.gain.setValueAtTime(0.5, t0)
  noiseGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25)
  noise.connect(noiseGain)
  noiseGain.connect(destination)
  noise.start(t0)

  // Arpeggio
  TETRIS_NOTES.forEach((freq, i) => {
    const start = t0 + i * 0.07
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.setValueAtTime(freq, start)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.linearRampToValueAtTime(0.25, start + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3)
    osc.connect(gain)
    gain.connect(destination)
    osc.start(start)
    osc.stop(start + 0.32)
  })
}
