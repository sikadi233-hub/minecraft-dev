// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 sikadi233 (https://github.com/sikadi233-hub/minecraft-dev)

/**
 * I/O layer and orchestration for `mc_network`.
 *
 * `diagnose` answers "why can't this machine reach GitHub / the build
 * repositories": it compares the OS resolver (the path that honours the hosts
 * file and the DNS cache — the thing that goes stale) with an independent DoH
 * resolver, then probes TCP 443, TLS and HTTPS. `init` writes a Gradle mirror
 * script inside the project (`.mcdev/gradle/`), never into the user's
 * `~/.gradle`, and `hosts` only prints advice.
 *
 * Every dependency on the outside world is injectable (`resolveSystem`,
 * `resolveDoh`, `probeTcp`, `probeTls`, `probeHttp`), so the tests run offline.
 * @module minecraft-dev/lib/network-tool
 */

import { promises as dns } from 'node:dns'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { connect as netConnect } from 'node:net'
import path from 'node:path'
import { connect as tlsConnect } from 'node:tls'
import {
  INIT_SCRIPT_PATH,
  MAVEN_MIRRORS,
  PROBE_HOSTS,
  classifyHost,
  renderDiagnoseTable,
  renderDiagnoseVerdict,
  renderHostsAdvice,
  renderInitScript,
} from './network-probe.js'

/** Tool actions. */
export const ACTIONS = ['diagnose', 'hosts', 'mirrors', 'init']

const DEFAULT_TIMEOUT = 8_000

/** Time-box a promise; resolves `fallback` instead of hanging the tool. */
function withTimeout(promise, timeoutMs, fallback) {
  let timer
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(fallback), timeoutMs) })
  return Promise.race([promise.catch(() => fallback), timeout]).finally(() => clearTimeout(timer))
}

/**
 * OS resolver path (`dns.lookup` honours the hosts file and the system cache,
 * which `dns.resolve*` does not). Returns A records only.
 * @param {string} host
 * @returns {Promise<{state: 'ok'|'error', ips: string[]}>}
 */
export async function resolveSystemDefault(host) {
  try {
    const addresses = await dns.lookup(host, { all: true, verbatim: true })
    const ips = addresses.filter(address => address.family === 4 || address.family === 'IPv4').map(address => address.address)
    return { state: 'ok', ips }
  } catch {
    return { state: 'error', ips: [] }
  }
}

/** Parse a DoH JSON answer into A records. */
export function parseDohAnswer(payload) {
  const answers = Array.isArray(payload?.Answer) ? payload.Answer : []
  return answers.filter(answer => answer.type === 1 && typeof answer.data === 'string').map(answer => answer.data)
}

/**
 * Resolve through public DNS over HTTPS (Cloudflare, then Google).
 * @param {string} host
 * @param {object} [options]
 * @param {Function} [options.fetchImpl]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{state: 'ok'|'error', ips: string[]}>}
 */
export async function resolveDohDefault(host, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT
  // China-friendly endpoints first: Cloudflare/Google DoH are routinely blocked,
  // and a blocked DoH must not masquerade as a broken host.
  const endpoints = [
    `https://dns.alidns.com/resolve?name=${encodeURIComponent(host)}&type=A`,
    `https://doh.pub/dns-query?name=${encodeURIComponent(host)}&type=A`,
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
    `https://dns.google/resolve?name=${encodeURIComponent(host)}&type=A`,
  ]
  for (const url of endpoints) {
    try {
      const response = await fetchImpl(url, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(timeoutMs) })
      if (!response.ok) continue
      const ips = parseDohAnswer(await response.json())
      if (ips.length > 0) return { state: 'ok', ips }
    } catch { /* try the next endpoint */ }
  }
  return { state: 'error', ips: [] }
}

/** TCP 443 connect probe, returning the elapsed milliseconds. */
export function probeTcpDefault(host, timeoutMs = DEFAULT_TIMEOUT) {
  return new Promise(resolve => {
    const started = Date.now()
    const socket = netConnect({ host, port: 443 })
    const done = (ok) => {
      socket.destroy()
      resolve(ok ? { state: 'ok', ms: Date.now() - started } : { state: 'error', ms: null })
    }
    socket.setTimeout(timeoutMs, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

/** TLS handshake probe with certificate verification enabled. */
export function probeTlsDefault(host, timeoutMs = DEFAULT_TIMEOUT) {
  return new Promise(resolve => {
    const socket = tlsConnect({ host, port: 443, servername: host, rejectUnauthorized: true })
    const done = (ok) => {
      socket.destroy()
      resolve(ok ? 'ok' : 'error')
    }
    socket.setTimeout(timeoutMs, () => done(false))
    socket.once('secureConnect', () => done(true))
    socket.once('error', () => done(false))
  })
}

/** HTTPS reachability: any status below 500 means the endpoint answered. */
export async function probeHttpDefault(host, timeoutMs = DEFAULT_TIMEOUT) {
  try {
    const response = await fetch(`https://${host}/`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
    return response.status < 500 ? 'ok' : 'error'
  } catch {
    return 'error'
  }
}

/**
 * Probe one host.
 * @param {string} host
 * @param {object} internals - injectable probes (defaults are the real ones).
 * @returns {Promise<object>} the row consumed by the renderers.
 */
export async function probeHost(host, internals = {}) {
  const timeoutMs = internals.timeoutMs ?? DEFAULT_TIMEOUT
  const resolveSystem = internals.resolveSystem ?? resolveSystemDefault
  const resolveDoh = internals.resolveDoh ?? (target => resolveDohDefault(target, { fetchImpl: internals.fetchImpl, timeoutMs }))
  const probeTcp = internals.probeTcp ?? (target => probeTcpDefault(target, timeoutMs))
  const probeTls = internals.probeTls ?? (target => probeTlsDefault(target, timeoutMs))
  const probeHttp = internals.probeHttp ?? (target => probeHttpDefault(target, timeoutMs))

  const system = await withTimeout(resolveSystem(host), timeoutMs, { state: 'error', ips: [] })
  const doh = await withTimeout(resolveDoh(host), timeoutMs, { state: 'error', ips: [] })
  const tcp = await withTimeout(probeTcp(host), timeoutMs, { state: 'error', ms: null })
  const tls = await withTimeout(probeTls(host), timeoutMs, 'error')
  const http = await withTimeout(probeHttp(host), timeoutMs, 'error')

  return {
    host,
    systemIps: system.ips ?? [],
    dohIps: doh.ips ?? [],
    dnsVerified: doh.state === 'ok',
    tcpMs: tcp.ms ?? null,
    status: classifyHost({
      systemIps: system.ips ?? [],
      dohIps: doh.ips ?? [],
      systemState: system.state,
      dohState: doh.state,
      tcp: tcp.state,
      tls,
      http,
    }),
  }
}

/**
 * Diagnose every host (or the caller's subset) and build the summary text.
 * @param {object} options
 * @param {string[]} [options.hosts]
 * @param {number} [options.timeoutMs]
 * @param {object} [options.internals]
 * @returns {Promise<{rows: object[], summary: string}>}
 */
export async function diagnose({ hosts = PROBE_HOSTS, timeoutMs = DEFAULT_TIMEOUT, internals = {} } = {}) {
  const rows = []
  for (const host of hosts) rows.push(await probeHost(host, { ...internals, timeoutMs }))
  const table = renderDiagnoseTable(rows)
  const verdict = renderDiagnoseVerdict(rows)
  return { rows, summary: `${table}\n\n${verdict}` }
}

/** Absolute path of the generated init script for a project. */
export function initScriptPath(projectDir) {
  return path.join(projectDir, ...INIT_SCRIPT_PATH.split('/'))
}

/**
 * Write the mirror init script into the project (idempotent).
 * @param {string} projectDir
 * @param {object} [options]
 * @returns {Promise<string>} the written path.
 */
export async function ensureInitScript(projectDir, options = {}) {
  const file = initScriptPath(projectDir)
  await mkdir(path.dirname(file), { recursive: true })
  const script = renderInitScript({ generatedAt: new Date().toISOString().slice(0, 10), mirrors: options.mirrors ?? MAVEN_MIRRORS })
  await writeFile(file, script, 'utf8')
  return file
}

/** Read the script if it exists (mc_gradle uses it to confirm mirrors are set up). */
export async function readInitScript(projectDir) {
  try { return await readFile(initScriptPath(projectDir), 'utf8') } catch { return null }
}

/** Gradle arguments that apply the generated script. */
export function mirrorGradleArgs(projectDir) {
  return ['-I', initScriptPath(projectDir)]
}

/**
 * Run one `mc_network` action.
 * @param {object} args - tool arguments.
 * @param {object} [internals] - injectable probes.
 * @returns {Promise<{action: string, ok: boolean, summary: string, paths: string[]}>}
 */
export async function networkAction(args, internals = {}) {
  const action = args.action
  if (!ACTIONS.includes(action)) throw new Error(`unknown mc_network action ${JSON.stringify(action)}; supported: ${ACTIONS.join(', ')}`)
  const timeoutMs = args.timeoutMs ?? DEFAULT_TIMEOUT

  if (action === 'diagnose') {
    const { rows, summary } = await diagnose({ hosts: args.hosts, timeoutMs, internals })
    const bad = rows.filter(row => row.status !== 'ok').length
    return {
      action,
      ok: bad === 0,
      summary: `${summary}\n\n${bad === 0 ? '全部可达。' : `${bad} 个主机异常。`}`,
      paths: [],
    }
  }

  if (action === 'hosts') {
    const { rows } = await diagnose({ hosts: args.hosts, timeoutMs, internals })
    const advice = renderHostsAdvice({ rows })
    return { action, ok: true, summary: advice, paths: [] }
  }

  if (action === 'mirrors') {
    return {
      action,
      ok: true,
      summary: renderInitScript({ generatedAt: new Date().toISOString().slice(0, 10), mirrors: MAVEN_MIRRORS })
        + '\n# 应用到项目：mc_network init <projectDir>，然后 mc_gradle mirrors=true；或手动 gradle -I <脚本> ...',
      paths: [],
    }
  }

  // init
  if (!args.targetDir) throw new Error('mc_network init requires targetDir (the project root)')
  const file = await ensureInitScript(args.targetDir)
  return {
    action,
    ok: true,
    summary: `镜像脚本已写入 ${file}\n后续构建：mc_gradle mirrors=true（自动追加 -I），或手动 gradle ${mirrorGradleArgs(args.targetDir).join(' ')} build`,
    paths: [file],
  }
}
