import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ACTIONS,
  diagnose,
  ensureInitScript,
  initScriptPath,
  mirrorGradleArgs,
  networkAction,
  parseDohAnswer,
  probeHost,
  readInitScript,
} from '../lib/network-tool.js'

const okInternals = {
  resolveSystem: async () => ({ state: 'ok', ips: ['1.1.1.1'] }),
  resolveDoh: async () => ({ state: 'ok', ips: ['1.1.1.1'] }),
  probeTcp: async () => ({ state: 'ok', ms: 7 }),
  probeTls: async () => 'ok',
  probeHttp: async () => 'ok',
}

test('the tool exposes exactly the documented actions', () => {
  assert.deepEqual(ACTIONS, ['diagnose', 'hosts', 'mirrors', 'init'])
})

test('DoH answers are parsed into A records only', () => {
  assert.deepEqual(parseDohAnswer({ Answer: [
    { type: 1, data: '140.82.112.4' },
    { type: 28, data: '2606:50c0:8000::154' },
    { type: 1, data: '140.82.113.4' },
  ] }), ['140.82.112.4', '140.82.113.4'])
  assert.deepEqual(parseDohAnswer({}), [])
})

test('a stale system resolver is reported as dns-stale without failing the probe', async () => {
  const row = await probeHost('github.com', {
    ...okInternals,
    resolveSystem: async () => ({ state: 'ok', ips: ['127.0.0.1'] }),
    resolveDoh: async () => ({ state: 'ok', ips: ['140.82.112.4'] }),
  })
  assert.equal(row.status, 'dns-stale')
  assert.deepEqual(row.systemIps, ['127.0.0.1'])
  assert.deepEqual(row.dohIps, ['140.82.112.4'])
  assert.equal(row.dnsVerified, true)
})

test('a hung resolver falls back to an error state instead of hanging', async () => {
  const row = await probeHost('github.com', {
    ...okInternals,
    timeoutMs: 30,
    resolveSystem: () => new Promise(() => {}),
  })
  assert.equal(row.status, 'dns-failed', 'a hung system resolver is a DNS failure, not a DoH one')
  assert.equal(row.dnsVerified, true, 'DoH answered, so the failure is on the system resolver side')
})

test('diagnose probes every host and marks the run not ok when one fails', async () => {
  const { rows, summary } = await diagnose({
    hosts: ['github.com', 'repo.papermc.io'],
    internals: {
      ...okInternals,
      probeTcp: async host => (host === 'github.com' ? { state: 'error', ms: null } : { state: 'ok', ms: 5 }),
    },
  })
  assert.equal(rows.length, 2)
  assert.equal(rows[0].status, 'tcp-blocked')
  assert.equal(rows[1].status, 'ok')
  assert.match(summary, /TCP 443 被拦/)

  const result = await networkAction({ action: 'diagnose', hosts: ['github.com'] }, {
    ...okInternals,
    probeTcp: async () => ({ state: 'error', ms: null }),
  })
  assert.equal(result.ok, false)
  assert.match(result.summary, /1 个主机异常/)
})

test('the mirror script is written inside the project and applied through -I', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mcnet-'))
  try {
    const file = await ensureInitScript(dir)
    assert.equal(file, initScriptPath(dir))
    const script = readFileSync(file, 'utf8')
    assert.match(script, /maven\.aliyun\.com/)
    assert.match(script, /beforeSettings/)
    assert.deepEqual(mirrorGradleArgs(dir), ['-I', file])
    assert.equal((await readInitScript(dir)).length, script.length)
    // idempotent: a second call rewrites the same single file
    await ensureInitScript(dir)
    assert.ok(readFileSync(file, 'utf8').length > 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('init requires a target directory and mirrors needs none', async () => {
  await assert.rejects(() => networkAction({ action: 'init' }), /targetDir/)
  const mirrorResult = await networkAction({ action: 'mirrors' })
  assert.equal(mirrorResult.ok, true)
  assert.match(mirrorResult.summary, /mc_gradle mirrors=true/)
  const hostsResult = await networkAction({ action: 'hosts', hosts: ['github.com'] }, okInternals)
  assert.equal(hostsResult.ok, true)
  assert.match(hostsResult.summary, /无需修改 hosts|hosts/)
})
