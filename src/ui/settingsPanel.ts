/**
 * SettingsPanel — DOM overlay over the canvas: variant choice (only unlocked
 * ones are selectable), reduce-effects toggle, separate music / sound-effect
 * volumes. Every change is saved immediately (see storage/settings.ts) and
 * announced through `onChange`. Scrolls inside the viewport so no control is
 * clipped on short portrait screens.
 */

import { VARIANTS } from '../storage/dailyChallenge.js'
import type { StorageLike } from '../storage/dailyChallenge.js'
import { loadSettings, saveSettings, type Settings } from '../storage/settings.js'

export class SettingsPanel {
  onChange: (s: Settings) => void = () => undefined
  onClose: () => void = () => undefined

  private root: HTMLDivElement
  private unlocked: string[] = []
  private open = false

  /** `storage` undefined = the browser's localStorage. */
  constructor(
    private readonly doc: Document = document,
    private readonly storage?: StorageLike | null,
  ) {
    this.root = doc.createElement('div')
    this.root.id = 'settings-panel'
    this.root.hidden = true
    this.root.style.cssText =
      'position:fixed;inset:0;z-index:50;background:rgba(10,4,24,0.96);color:#e8e0ff;' +
      'font-family:monospace;overflow-y:auto;max-height:100dvh;box-sizing:border-box;padding:16px;' +
      'display:flex;flex-direction:column;align-items:center;gap:14px;'
    doc.body.appendChild(this.root)
  }

  private load(): Settings {
    return this.storage === undefined ? loadSettings() : loadSettings(this.storage)
  }

  private save(patch: Partial<Settings>): Settings {
    const s = this.storage === undefined ? saveSettings(patch) : saveSettings(patch, this.storage)
    this.onChange(s)
    return s
  }

  isOpen(): boolean {
    return this.open
  }

  /** Show the panel; `unlockedVariants` are the ids the player may choose. */
  show(unlockedVariants: readonly string[]): void {
    this.unlocked = [...unlockedVariants]
    this.open = true
    this.root.hidden = false
    this.render()
  }

  hide(): void {
    if (!this.open) return
    this.open = false
    this.root.hidden = true
    this.onClose()
  }

  destroy(): void {
    this.root.remove()
  }

  private row(label: string, control: HTMLElement): HTMLLabelElement {
    const l = this.doc.createElement('label')
    l.style.cssText = 'display:flex;flex-direction:column;gap:6px;width:min(100%,360px);font-size:16px;'
    l.append(label, control)
    return l
  }

  private render(): void {
    const s = this.load()
    this.root.replaceChildren()

    const title = this.doc.createElement('h2')
    title.textContent = 'SETTINGS'
    title.style.cssText = 'margin:0;color:#00f0ff;'
    this.root.append(title)

    // Variant: default + one button per variant; locked ones are disabled.
    const variants = this.doc.createElement('div')
    variants.setAttribute('role', 'group')
    variants.dataset.setting = 'variant'
    variants.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;'
    const options: { id: string | null; name: string }[] = [{ id: null, name: 'DEFAULT' }, ...VARIANTS]
    for (const v of options) {
      const b = this.doc.createElement('button')
      b.type = 'button'
      const locked = v.id !== null && !this.unlocked.includes(v.id)
      b.textContent = locked ? `${v.name} 🔒` : v.name
      b.dataset.variant = v.id ?? ''
      b.disabled = locked
      b.setAttribute('aria-pressed', String(s.variant === v.id))
      b.style.cssText =
        'min-height:44px;padding:0 12px;font:inherit;border-radius:8px;border:2px solid #ff2bd6;' +
        `background:${s.variant === v.id ? '#ff2bd6' : '#1a0b33'};color:#fff;opacity:${locked ? 0.4 : 1};`
      b.addEventListener('click', () => {
        if (b.disabled) return
        this.save({ variant: v.id })
        this.render()
      })
      variants.append(b)
    }
    this.root.append(this.row('VARIANT', variants))

    const reduce = this.doc.createElement('input')
    reduce.type = 'checkbox'
    reduce.dataset.setting = 'reduceEffects'
    reduce.checked = s.reduceEffects
    reduce.style.cssText = 'width:28px;height:28px;'
    reduce.addEventListener('change', () => this.save({ reduceEffects: reduce.checked }))
    this.root.append(this.row('REDUCE EFFECTS', reduce))

    const slider = (key: 'musicVolume' | 'sfxVolume', label: string): void => {
      const r = this.doc.createElement('input')
      r.type = 'range'
      r.min = '0'
      r.max = '100'
      r.value = String(Math.round(s[key] * 100))
      r.dataset.setting = key
      r.style.cssText = 'width:100%;min-height:32px;'
      r.addEventListener('input', () => this.save({ [key]: Number(r.value) / 100 }))
      this.root.append(this.row(label, r))
    }
    slider('musicVolume', 'MUSIC')
    slider('sfxVolume', 'SOUND EFFECTS')

    const close = this.doc.createElement('button')
    close.type = 'button'
    close.textContent = 'BACK'
    close.dataset.setting = 'close'
    close.style.cssText =
      'min-height:48px;width:min(100%,360px);font:bold 20px monospace;border-radius:8px;' +
      'border:2px solid #ff2bd6;background:#1a0b33;color:#fff;'
    close.addEventListener('click', () => this.hide())
    this.root.append(close)
  }
}
