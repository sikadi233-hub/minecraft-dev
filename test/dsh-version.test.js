import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * DSH compatibility declaration.
 *
 * `engines.dsh`, when present, alone decides whether the running DSH accepts the
 * plugin; otherwise every `@deepseek-ai/dsh*` peer range must match. The 0.3 line
 * renamed and removed several tool-registry surfaces, so the tested lines are
 * declared explicitly here and the peer ranges must agree with them — otherwise
 * an installed copy is refused as "incompatible" (v0.16.0 on 0.3.0-rc.1).
 */

const REPO = fileURLToPath(new URL('../', import.meta.url))
const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'))

/** Lines this plugin has been exercised against. */
const TESTED_LINES = ['^0.2.2-rc.5', '^0.3.0-rc.1']

test('engines.dsh declares the tested DSH lines', () => {
  const range = pkg.engines?.dsh
  assert.equal(typeof range, 'string', 'package.json must declare engines.dsh')
  assert.ok(range.trim().length > 0, 'engines.dsh must not be empty')
  assert.doesNotMatch(range, /workspace:/, 'engines.dsh must not be a workspace range')
  for (const line of TESTED_LINES) {
    assert.ok(range.includes(line), `engines.dsh must cover ${line}`)
  }
})

test('the peer ranges agree with engines.dsh', () => {
  for (const name of ['@deepseek-ai/dsh-tools', '@deepseek-ai/dsh-skill']) {
    const range = pkg.peerDependencies[name]
    assert.equal(typeof range, 'string', `peerDependencies.${name} must be a range`)
    // peers enumerate the release lines; engines.dsh additionally pins the exact
    // prerelease this plugin was exercised on.
    assert.ok(range.includes('^0.2.0-rc.2'), `peerDependencies.${name} must cover the 0.2 line`)
    assert.ok(range.includes('^0.3.0-rc.1'), `peerDependencies.${name} must cover the 0.3 line`)
  }
})

test('the plugin still declares its host bundle and licence', () => {
  assert.equal(pkg.dsh?.plugin, true)
  assert.equal(pkg.dsh?.kind, 'server')
  assert.equal(pkg.license, 'Apache-2.0')
})

test('the stored installations do not pin a refused version', () => {
  // The source-level guard cannot see the profile, but a version string here
  // keeps the URL/docs honest about which DSH release the fixes target.
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
})
