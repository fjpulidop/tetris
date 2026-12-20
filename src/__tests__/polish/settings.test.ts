import { describe, it, expect, vi } from 'vitest'
import { loadSettings, saveSettings, chosenVariantColor, DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY } from '../../storage/settings.js'
import { SettingsPanel } from '../../ui/settingsPanel.js'
import { Synth } from '../../audio/synth.js'
import { AudioManager } from '../../audio/audioManager.js'
import { reduceProfile, lineClearProfile } from '../../renderer/effects.js'

function mem() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('C2 settings persistence', () => {
  it('defaults when empty or corrupt', () => {
    expect(loadSettings(mem())).toEqual(DEFAULT_SETTINGS)
    const s = mem(); s.setItem(SETTINGS_STORAGE_KEY, '{bad')
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS)
  })

  it('persists across a reopen (new load from same storage)', () => {
    const s = mem()
    saveSettings({ variant: 'gold', reduceEffects: true, musicVolume: 0.3, sfxVolume: 0.8 }, s)
    expect(loadSettings(s)).toEqual({ variant: 'gold', reduceEffects: true, musicVolume: 0.3, sfxVolume: 0.8 })
    saveSettings({ musicVolume: 5 }, s)
    expect(loadSettings(s).musicVolume).toBe(1)
    expect(loadSettings(s).sfxVolume).toBe(0.8)
  })

  it('variant only applies if unlocked', () => {
    const st = { ...DEFAULT_SETTINGS, variant: 'gold' }
    expect(chosenVariantColor(st, ['neon'])).toBeNull()
    expect(chosenVariantColor(st, ['neon', 'gold'])).toBe(0xffd23f)
  })
})

describe('C2 settings panel', () => {
  it('locked variants disabled; controls save immediately and survive a new panel', () => {
    const s = mem()
    const p = new SettingsPanel(document, s)
    const seen: unknown[] = []
    p.onChange = (x) => seen.push(x)
    p.show(['neon'])
    const q = (sel: string) => document.querySelector(sel) as HTMLInputElement
    expect((q('[data-variant="sunset"]') as unknown as HTMLButtonElement).disabled).toBe(true)
    q('[data-variant="neon"]').click()
    const box = q('[data-setting="reduceEffects"]'); box.checked = true; box.dispatchEvent(new Event('change'))
    const m = q('[data-setting="musicVolume"]'); m.value = '20'; m.dispatchEvent(new Event('input'))
    const f = q('[data-setting="sfxVolume"]'); f.value = '70'; f.dispatchEvent(new Event('input'))
    expect(loadSettings(s)).toEqual({ variant: 'neon', reduceEffects: true, musicVolume: 0.2, sfxVolume: 0.7 })
    expect(seen.length).toBe(4)
    p.hide(); p.destroy()
    const p2 = new SettingsPanel(document, s)
    p2.show(['neon'])
    expect((document.querySelector('[data-setting="reduceEffects"]') as HTMLInputElement).checked).toBe(true)
    expect((document.querySelector('[data-setting="musicVolume"]') as HTMLInputElement).value).toBe('20')
    p2.destroy()
  })
})

describe('C2 separate volumes and reduced effects', () => {
  it('music and sfx use separate gain buses', () => {
    const gains: { gain: { value: number } }[] = []
    const ctx = {
      currentTime: 0, destination: {}, resume: vi.fn(),
      createGain: () => { const g = { gain: { value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn() }; gains.push(g); return g },
      createOscillator: () => ({ type: '', frequency: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
    } as unknown as AudioContext
    const synth = new Synth(() => ctx)
    const am = new AudioManager(synth)
    am.setVolumes(0.25, 0.75)
    synth.sfx('move') // creates the context
    expect(synth.getMusicVolume()).toBe(0.25)
    expect(synth.getSfxVolume()).toBe(0.75)
    const values = gains.map((g) => g.gain.value)
    expect(values).toContain(0.25)
    expect(values).toContain(0.75)
  })

  it('reduced profile is strictly lighter and has no wash', () => {
    for (let n = 1; n <= 4; n++) {
      const b = lineClearProfile(n, 3)
      const r = reduceProfile(b)
      expect(r.particlesPerRow).toBeLessThan(b.particlesPerRow)
      expect(r.rings).toBeLessThanOrEqual(1)
      expect(r.washAlpha).toBe(0)
    }
  })
})
