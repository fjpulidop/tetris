import { describe, it, expect, vi } from 'vitest'

vi.mock('pixi.js', () => {
  class C {
    children: C[] = []
    x = 0
    y = 0
    width = 10
    addChild(c: C): C { this.children.push(c); return c }
    removeChild(c: C): C { this.children = this.children.filter((k) => k !== c); return c }
  }
  class G extends C {
    clear(): this { return this }
    rect(): this { return this }
    fill(): this { return this }
  }
  class T extends C {
    text: string
    constructor(o: { text: string }) { super(); this.text = o.text }
  }
  class S { constructor(o: object) { Object.assign(this, o) } }
  return { Container: C, Graphics: G, Text: T, TextStyle: S }
})

import { Container } from 'pixi.js'
import { RestartConfirm, restartConfirmStep } from '../../ui/restartConfirm.js'

describe('restart confirmation', () => {
  it('C1: R while playing opens the prompt with S and N options', () => {
    const stage = new Container()
    const rc = new RestartConfirm(stage)
    expect(rc.isVisible()).toBe(false)
    const step = restartConfirmStep(false, 'KeyR', 'playing')
    expect(step.open).toBe(true)
    rc.show()
    expect(rc.isVisible()).toBe(true)
    expect(stage.children.length).toBe(1)
    const texts = (stage.children[0] as unknown as { children: { text?: string }[] }).children
      .map((c) => c.text ?? '')
      .join('|')
    expect(texts).toContain('S - YES')
    expect(texts).toContain('N - NO')
  })

  it('R outside playing (pause, intro, gameover) does nothing', () => {
    for (const phase of ['paused', 'intro', 'gameover']) {
      expect(restartConfirmStep(false, 'KeyR', phase).open).toBe(false)
    }
  })

  it('C2: other keys keep the prompt open and unhandled (game stays frozen)', () => {
    for (const code of ['ArrowLeft', 'Space', 'Escape', 'KeyR', 'KeyY', 'Enter']) {
      const step = restartConfirmStep(true, code, 'playing')
      expect(step).toEqual({ open: true, restart: false, handled: false })
    }
  })

  it('C3: S restarts and closes the prompt', () => {
    expect(restartConfirmStep(true, 'KeyS', 'playing')).toEqual({
      open: false, restart: true, handled: true,
    })
  })

  it('C4: N closes the prompt without restarting', () => {
    expect(restartConfirmStep(true, 'KeyN', 'playing')).toEqual({
      open: false, restart: false, handled: true,
    })
  })

  it('C5: R alone never restarts; S without prompt does not restart', () => {
    expect(restartConfirmStep(false, 'KeyR', 'playing').restart).toBe(false)
    expect(restartConfirmStep(false, 'KeyS', 'playing').restart).toBe(false)
  })

  it('hide removes the overlay and is idempotent', () => {
    const stage = new Container()
    const rc = new RestartConfirm(stage)
    rc.show(); rc.show()
    expect(stage.children.length).toBe(1)
    rc.hide(); rc.hide()
    expect(stage.children.length).toBe(0)
  })
})
