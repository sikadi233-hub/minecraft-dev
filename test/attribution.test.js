import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The attribution contract: a third-party component cannot enter the package
 * without a registry entry, a NOTICE section and a licence on the allowlist.
 * The suite has no dependencies, so the registry is parsed as the Markdown table
 * it is.
 */

const REPO = fileURLToPath(new URL('../', import.meta.url))
const read = file => readFileSync(join(REPO, file), 'utf8')

const ALLOWLIST = new Set([
  'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'MPL-2.0', 'CC0-1.0', 'Unlicense',
])
const REQUIRED_COLUMNS = ['Component', 'Upstream', 'Commit / Version', 'SPDX', 'Files', 'Changes', 'Retrieved']

/** Rows of the THIRD-PARTY table, skipping the header and the empty placeholder. */
function thirdPartyRows() {
  const lines = read('docs/THIRD-PARTY.md').split('\n')
  return lines
    .filter(line => line.trim().startsWith('|') && !line.includes('---') && !line.includes('Component'))
    .map(line => line.split('|').map(cell => cell.trim()).filter(Boolean))
    .filter(cells => cells.length > 0 && !cells[0].includes('当前无'))
}

test('NOTICE keeps the architectural claim and names the third-party section', () => {
  const notice = read('NOTICE')
  assert.match(notice, /Section 4\(d\) of the Apache License, Version 2\.0/)
  assert.match(notice, /Third-party components:/)
  assert.match(notice, /docs\/THIRD-PARTY\.md/)
})

test('the third-party registry declares its columns', () => {
  const text = read('docs/THIRD-PARTY.md')
  for (const column of REQUIRED_COLUMNS) {
    assert.ok(text.includes(column), `docs/THIRD-PARTY.md must declare the ${column} column`)
  }
})

test('every registered component carries an allowlisted licence', () => {
  for (const cells of thirdPartyRows()) {
    const spdx = cells[3]
    assert.ok(spdx && spdx !== '—', `component ${cells[0]} must name its SPDX licence`)
    assert.ok(ALLOWLIST.has(spdx), `component ${cells[0]} uses non-allowlisted licence ${spdx}`)
  }
})

test('no unregistered vendored code', () => {
  const registry = read('docs/THIRD-PARTY.md')
  for (const dir of ['vendor', 'lib/vendor']) {
    if (!existsSync(join(REPO, dir))) continue
    const walk = path => readdirSync(path, { withFileTypes: true }).flatMap(entry => {
      const full = join(path, entry.name)
      return entry.isDirectory() ? walk(full) : [relative(REPO, full).split('\\').join('/')]
    })
    for (const file of walk(join(REPO, dir))) {
      assert.ok(registry.includes(file), `${file} is vendored but not registered in docs/THIRD-PARTY.md`)
    }
  }
})

test('CONTRIBUTING states the inbound licence and the prior-art rule', () => {
  const text = read('CONTRIBUTING.md')
  assert.match(text, /Apache-2\.0/)
  assert.match(text, /入站许可|inbound/)
  assert.match(text, /prior-art|prior art|先查/)
  assert.match(text, /docs\/THIRD-PARTY\.md/)
})

test('AGENTS.md tells agents to search before implementing and to attribute reuse', () => {
  const text = read('AGENTS.md')
  assert.match(text, /prior art/i)
  assert.match(text, /docs\/prior-art\.md/)
  assert.match(text, /docs\/THIRD-PARTY\.md/)
  assert.match(text, /allowlist/i)
})

test('the prior-art ledger has a dated record for the current feature', () => {
  const text = read('docs/prior-art.md')
  assert.match(text, /### \d{4}-\d{2}-\d{2} · /)
  assert.match(text, /mc_network/)
  assert.match(text, /reimplement|adopt|wrap|port/)
})

test('the package ships the process documents', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.files.includes('CONTRIBUTING.md'), 'files must include CONTRIBUTING.md')
  assert.ok(pkg.files.includes('docs/THIRD-PARTY.md'), 'files must include docs/THIRD-PARTY.md')
})
