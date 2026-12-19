// CI only: a pull request must add a line to CHANGELOG.md under "Unreleased".
import { execFileSync } from 'node:child_process'

const base = process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : 'origin/main'
const diff = execFileSync('git', ['diff', `${base}...HEAD`, '--', 'CHANGELOG.md'], { encoding: 'utf8' })
const added = diff.split('\n').filter((line) => line.startsWith('+- '))
if (added.length === 0) {
  console.error('CHANGELOG.md: add a line under "## Unreleased" saying what this pull request changes for players.')
  process.exit(1)
}
console.log(`CHANGELOG.md: ${added.length} new line(s).`)
