import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DIRECT_REPOSITORIES,
  MAVEN_MIRRORS,
  PROBE_HOSTS,
  classifyHost,
  renderDiagnoseTable,
  renderDiagnoseVerdict,
  renderHostsAdvice,
  renderInitScript,
} from '../lib/network-probe.js'

const row = (host, overrides = {}) => ({
  host,
  systemIps: ['1.1.1.1'],
  dohIps: ['1.1.1.1'],
  tcpMs: 12,
  status: 'ok',
  ...overrides,
})

test('classification names the failure mode instead of a generic error', () => {
  assert.equal(classifyHost({ systemIps: ['1.1.1.1'], dohIps: ['1.1.1.1'], tcp: 'ok', tls: 'ok', http: 'ok' }), 'ok')
  assert.equal(classifyHost({ systemIps: ['1.1.1.1'], dohIps: ['9.9.9.9'], tcp: 'ok', tls: 'ok', http: 'ok' }), 'dns-stale')
  assert.equal(classifyHost({ systemState: 'error' }), 'dns-failed')
  assert.equal(classifyHost({ dohState: 'error', tcp: 'ok', tls: 'ok', http: 'ok' }), 'ok', 'a blocked DoH must not flag a reachable host')
  assert.equal(classifyHost({ dohState: 'error', tcp: 'error' }), 'tcp-blocked')
  assert.equal(classifyHost({ systemIps: ['1.1.1.1'], dohIps: ['1.1.1.1'], tcp: 'error' }), 'tcp-blocked')
  assert.equal(classifyHost({ systemIps: ['1.1.1.1'], dohIps: ['1.1.1.1'], tcp: 'ok', tls: 'error' }), 'tls-intercepted')
  assert.equal(classifyHost({ systemIps: ['1.1.1.1'], dohIps: ['1.1.1.1'], tcp: 'ok', tls: 'ok', http: 'error' }), 'http-error')
})

test('an empty DoH answer never produces a false stale verdict', () => {
  assert.equal(classifyHost({ systemIps: ['1.1.1.1'], dohIps: [], tcp: 'ok', tls: 'ok', http: 'ok' }), 'ok')
})

test('the table lists both resolutions and the status', () => {
  const table = renderDiagnoseTable([
    row('github.com', { systemIps: ['1.1.1.1'], dohIps: ['2.2.2.2'], status: 'dns-stale' }),
    row('repo.papermc.io', { tcpMs: 40 }),
  ])
  assert.match(table, /\| 主机 \| 系统解析 \| DoH 解析 \| TCP \| 判定 \|/)
  assert.match(table, /github\.com.*1\.1\.1\.1.*2\.2\.2\.2.*dns-stale/)
  assert.match(table, /repo\.papermc\.io.*40ms.*ok/)
})

test('an unreachable DoH adds a caveat instead of flagging every host', () => {
  const verdict = renderDiagnoseVerdict([{ host: 'github.com', status: 'ok', dnsVerified: false }])
  assert.match(verdict, /公共 DNS（DoH）不可达/)
  assert.match(verdict, /全部可达/)
})

test('the verdict points at the flush command for stale DNS and at mirrors for blocked builds', () => {
  const stale = renderDiagnoseVerdict([row('github.com', { status: 'dns-stale' })])
  assert.match(stale, /flushdns|flush-caches/)
  const blocked = renderDiagnoseVerdict([row('repo.papermc\.io', { status: 'tcp-blocked' })])
  assert.match(blocked, /TCP 443 被拦/)
  const githubOnly = renderDiagnoseVerdict([
    row('github.com', { status: 'tcp-blocked' }),
    row('repo.papermc.io', { status: 'ok' }),
  ])
  assert.match(githubOnly, /npm 镜像|registry\.npmmirror\.com/)
  assert.equal(renderDiagnoseVerdict([row('github.com')]), '全部可达：网络与 DNS 正常，构建失败另有原因。')
})

test('hosts advice prints commands and never claims to modify the system', () => {
  const advice = renderHostsAdvice({
    rows: [row('github.com', { systemIps: ['1.1.1.1'], dohIps: ['2.2.2.2'] })],
    platform: 'win32',
  })
  assert.match(advice, /ipconfig \/flushdns/)
  assert.match(advice, /2\.2\.2\.2\s+github\.com/)
  assert.match(advice, /IP 会变/)
  assert.equal(renderHostsAdvice({ rows: [row('github.com')], platform: 'win32' }), '当前系统解析与公共 DNS 一致，无需修改 hosts。')
})

test('the init script mirrors Central and the plugin portal but keeps loader repos direct', () => {
  const script = renderInitScript({ generatedAt: 'test' })
  assert.match(script, /maven\.aliyun\.com\/repository\/public/)
  assert.match(script, /gradle-plugin/)
  assert.match(script, /beforeSettings/)
  assert.match(script, /pluginManagement\.repositories/)
  assert.match(script, /allprojects/)
  for (const direct of DIRECT_REPOSITORIES) {
    assert.equal(script.includes(direct), false, `${direct} must stay direct, not mirrored`)
  }
  assert.equal(MAVEN_MIRRORS.length >= 2, true)
  assert.equal(PROBE_HOSTS.includes('repo.papermc.io'), true)
})
