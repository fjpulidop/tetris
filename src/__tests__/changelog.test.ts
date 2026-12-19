import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('CHANGELOG.md', () => {
  it('has a player-facing line about the Tetris shake under "## Unreleased"', () => {
    const text = readFileSync(resolve(process.cwd(), 'CHANGELOG.md'), 'utf8')
    const section = text.split(/^## /m).find((s) => s.startsWith('Unreleased')) ?? ''
    const lines = section.split('\n').filter((l) => l.startsWith('- '))
    expect(lines.some((l) => /tetris/i.test(l) && /shake/i.test(l))).toBe(true)
  })
})
