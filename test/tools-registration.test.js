import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Registration guard.
 *
 * The tools live inside `apply()` as `defineTool({ name: ... })` calls, and the
 * module cannot be imported without the dsh peers. Reading the source is the only
 * offline way to assert that a documented tool is actually registered — this
 * test exists because v0.15.0 shipped `lib/network-tool.js` and a README section
 * for `mc_network` while the `defineTool` block itself was never inserted.
 */

const REPO = fileURLToPath(new URL('../', import.meta.url))
const TOOLS = readFileSync(join(REPO, 'tools.js'), 'utf8')
const README = readFileSync(join(REPO, 'README.md'), 'utf8')

const EXPECTED = ['mc_scaffold', 'mc_gradle', 'mc_arbitrate', 'mc_network']

test('every documented tool has a defineTool registration', () => {
  for (const name of EXPECTED) {
    assert.match(TOOLS, new RegExp(`name: '${name}'`), `${name} is documented but not registered in tools.js`)
  }
})

test('each registration is inside apply() and has an execute function', () => {
  const registrations = TOOLS.split("ctx.tools.register(defineTool({").slice(1)
  assert.ok(registrations.length >= EXPECTED.length, `expected ${EXPECTED.length}+ registrations, found ${registrations.length}`)
  for (const block of registrations) {
    assert.match(block, /execute\(/, 'every registration needs an execute function')
    assert.match(block, /output: \{/, 'every registration needs an output contract')
  }
})

test('mc_network wires the network module instead of a stub', () => {
  assert.match(TOOLS, /import \{ ACTIONS as NETWORK_ACTIONS, ensureInitScript, mirrorGradleArgs, networkAction \} from '\.\/lib\/network-tool\.js'/)
  assert.match(TOOLS, /return networkAction\(args/)
  assert.match(TOOLS, /enum: \[\.\.\.NETWORK_ACTIONS\]/)
})

test('the README tool table lists every registered tool', () => {
  const rows = README.split('\n').filter(line => line.startsWith('| `mc_')).map(line => line.split('`')[1])
  for (const name of [...EXPECTED, 'mc_codex']) {
    assert.ok(rows.includes(name), `README does not mention ${name}`)
  }
})
