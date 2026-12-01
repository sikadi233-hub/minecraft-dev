// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 sikadi233 (https://github.com/sikadi233-hub/minecraft-dev)

/**
 * Pure logic behind `mc_network`: host classification, the diagnose table, the
 * hosts advice and the Gradle mirror init script.
 *
 * The network I/O lives in `network-tool.js`; everything here is a pure
 * function over already-collected facts so the tests never touch the network.
 *
 * Prior art note (see docs/prior-art.md): the "stale DNS vs DoH" idea is
 * widely published (e.g. GitHub520). That project ships no licence, so no code
 * or data was copied — the classification below is written from first
 * principles, and mirror endpoints are cited facts, not code.
 *
 * @module minecraft-dev/lib/network-probe
 */

/** Hosts diagnosed by default: plugin install, mod/plugin deps, JDK and Gradle. */
export const PROBE_HOSTS = [
  'github.com',
  'api.github.com',
  'codeload.github.com',
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
  'registry.npmjs.org',
  'repo.papermc.io',
  'meta.fabricmc.net',
  'maven.fabricmc.net',
  'maven.neoforged.net',
  'files.minecraftforge.net',
  'services.gradle.org',
  'repo.maven.apache.org',
  'dl.google.com',
]

/** Hosts that only matter for GitHub-hosted plugins; build failures ignore them. */
export const GITHUB_HOSTS = new Set([
  'github.com', 'api.github.com', 'codeload.github.com', 'raw.githubusercontent.com', 'objects.githubusercontent.com',
])

/**
 * Maven mirrors, most-preferred first. `scope: 'plugins'` mirrors Gradle's plugin
 * portal; `scope: 'central'` mirrors Maven Central. Loader repositories
 * (Paper/Fabric/NeoForge/Forge) are deliberately not mirrored: the mirrors do
 * not carry those artifacts.
 */
export const MAVEN_MIRRORS = [
  { id: 'aliyun', label: 'Aliyun', central: 'https://maven.aliyun.com/repository/public', plugins: 'https://maven.aliyun.com/repository/gradle-plugin', verified: '2026-12-02' },
  { id: 'tencent', label: 'Tencent', central: 'https://mirrors.tencent.com/nexus/repository/maven-public/', plugins: 'https://mirrors.tencent.com/nexus/repository/gradle-plugin/', verified: '2026-12-02' },
  { id: 'huawei', label: 'Huawei', central: 'https://repo.huaweicloud.com/repository/maven/', plugins: 'https://repo.huaweicloud.com/gradle-plugin/', verified: '2026-12-02' },
]

/** Mirror endpoints that must stay direct because mirrors do not carry them. */
export const DIRECT_REPOSITORIES = [
  'https://repo.papermc.io/repository/maven-public/',
  'https://maven.fabricmc.net/',
  'https://maven.neoforged.net/releases/',
  'https://files.minecraftforge.net/maven/',
  'https://meta.fabricmc.net/',
]

/** Every status a host can end up with. DoH availability is a row flag, not a status. */
export const STATUSES = ['ok', 'dns-stale', 'dns-failed', 'tcp-blocked', 'tls-intercepted', 'http-error']

/**
 * Classify one probed host.
 * @param {object} facts
 * @param {string[]} [facts.systemIps] - A records the OS resolver returned (lookup path, honours the hosts file).
 * @param {string[]} [facts.dohIps] - A records an independent DoH resolver returned.
 * @param {'ok'|'error'} [facts.systemState] - whether the OS lookup itself succeeded.
 * @param {'ok'|'error'} [facts.dohState] - whether DoH was reachable.
 * @param {'ok'|'error'} [facts.tcp] - TCP 443 connect.
 * @param {'ok'|'error'} [facts.tls] - TLS handshake/verification.
 * @param {'ok'|'error'} [facts.http] - HTTPS response below 500.
 * @returns {string} one of STATUSES.
 */
export function classifyHost(facts) {
  const { systemIps = [], dohIps = [], systemState = 'ok', dohState = 'ok', tcp = 'error', tls = 'error', http = 'error' } = facts ?? {}
  if (systemState === 'error') return 'dns-failed'
  // A blocked DoH endpoint says nothing about the host: when public DNS is
  // unreachable (common behind national firewalls) keep judging by TCP/TLS/HTTP
  // and let the row carry `dnsVerified: false` instead of flagging every host.
  if (dohState === 'ok' && systemIps.length > 0 && dohIps.length > 0) {
    const overlap = systemIps.some(ip => dohIps.includes(ip))
    if (!overlap) return 'dns-stale'
  }
  if (tcp !== 'ok') return 'tcp-blocked'
  if (tls !== 'ok') return 'tls-intercepted'
  if (http !== 'ok') return 'http-error'
  return 'ok'
}

const STATUS_NOTE = {
  ok: '可达',
  'dns-stale': '系统解析与公共 DNS 不一致（DNS 缓存/被污染）',
  'dns-failed': '系统解析失败',
  'doh-unavailable': '无法对照公共 DNS（DoH 不可达）',
  'tcp-blocked': 'TCP 443 连接失败（被墙/代理/防火墙）',
  'tls-intercepted': 'TLS 握手失败（证书被替换或拦截）',
  'http-error': 'TLS 通过但 HTTP 返回错误',
}

/**
 * Render the diagnose table.
 * @param {Array<{host: string, systemIps: string[], dohIps: string[], tcpMs?: number, status: string}>} rows
 * @returns {string} Markdown-ish fixed-width table.
 */
export function renderDiagnoseTable(rows) {
  const header = '| 主机 | 系统解析 | DoH 解析 | TCP | 判定 |'
  const sep = '|---|---|---|---|---|'
  const body = rows.map(row => {
    const system = row.systemIps?.length ? row.systemIps.slice(0, 2).join(', ') : '—'
    const doh = row.dohIps?.length ? row.dohIps.slice(0, 2).join(', ') : '—'
    const tcp = row.tcpMs === undefined || row.tcpMs === null ? '—' : `${row.tcpMs}ms`
    return `| ${row.host} | ${system} | ${doh} | ${tcp} | ${row.status} |`
  })
  return [header, sep, ...body].join('\n')
}

/**
 * One-paragraph verdict that points at the smallest fix.
 * @param {Array<{host: string, status: string}>} rows
 * @returns {string}
 */
export function renderDiagnoseVerdict(rows) {
  const byStatus = new Map()
  for (const row of rows) {
    if (!byStatus.has(row.status)) byStatus.set(row.status, [])
    byStatus.get(row.status).push(row.host)
  }
  const dnsUnverified = rows.some(row => row.dnsVerified === false)
  const caveat = dnsUnverified
    ? '注意：公共 DNS（DoH）不可达，无法判断系统 DNS 是否过期；以上可达性由 TCP/TLS/HTTPS 判定。'
    : ''
  if (byStatus.size === 1 && byStatus.has('ok')) {
    return `全部可达：网络与 DNS 正常，构建失败另有原因。${caveat ? `\n${caveat}` : ''}`
  }

  const lines = []
  const stale = byStatus.get('dns-stale') ?? []
  const blocked = byStatus.get('tcp-blocked') ?? []
  const failed = byStatus.get('dns-failed') ?? []
  if (failed.length > 0) lines.push(`系统解析失败：${failed.join(', ')} —— 检查网络/DNS 设置。`)
  if (stale.length > 0) {
    lines.push(`DNS 缓存/污染（系统解析与公共 DNS 不一致）：${stale.join(', ')} —— 先刷新 DNS：Windows \`ipconfig /flushdns\`，macOS \`sudo dscacheutil -flushcache\`，Linux \`resolvectl flush-caches\`；仍不行再考虑临时 hosts。`)
  }
  if (blocked.length > 0) lines.push(`TCP 443 被拦：${blocked.join(', ')} —— 需要代理或镜像。`)
  const onlyGithubBlocked = blocked.length > 0 && blocked.every(host => GITHUB_HOSTS.has(host)) && !blocked.some(host => !GITHUB_HOSTS.has(host))
  if (onlyGithubBlocked) {
    lines.push('只有 GitHub 侧不可达：插件可用 npm 镜像安装（`registry=https://registry.npmmirror.com`），构建依赖不受影响；需要源码时再配置代理。')
  }
  if (lines.length === 0) lines.push(`存在异常主机：${[...byStatus.keys()].filter(key => key !== 'ok').join(', ')}。`)
  if (caveat) lines.push(caveat)
  return lines.join('\n')
}

/**
 * Print-only hosts advice. This function never writes a hosts file — it returns
 * the text a user may paste, plus the platform's flush command.
 * @param {object} options
 * @param {Array<{host: string, systemIps: string[], dohIps: string[]}>} options.rows
 * @param {string} [options.platform] - process.platform value.
 * @returns {string}
 */
export function renderHostsAdvice({ rows, platform = process.platform }) {
  const entries = []
  for (const row of rows) {
    const ips = (row.dohIps ?? []).filter(ip => !(row.systemIps ?? []).includes(ip))
    for (const ip of ips.slice(0, 1)) entries.push(`${ip}\t${row.host}`)
  }
  const flush = platform === 'win32'
    ? 'ipconfig /flushdns'
    : platform === 'darwin' ? 'sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder' : 'sudo resolvectl flush-caches'
  if (entries.length === 0) return '当前系统解析与公共 DNS 一致，无需修改 hosts。'
  return [
    '# 先尝试刷新 DNS，通常不需要改 hosts：',
    `#   ${flush}`,
    '',
    '# 仍然不行时，可临时加入下列条目（GitHub IP 会变，用完请删除；需要管理员权限）：',
    '# 文件位置：Windows C:\\Windows\\System32\\drivers\\etc\\hosts；macOS/Linux /etc/hosts',
    ...entries,
  ].join('\n')
}

/**
 * Render a Gradle init script that puts Maven mirrors in front of Central and
 * the plugin portal. Loader repositories stay direct on purpose.
 * @param {object} [options]
 * @param {Array<object>} [options.mirrors] - mirror catalogue; defaults to MAVEN_MIRRORS.
 * @param {string} [options.generatedAt] - timestamp line; defaults to "taken from the caller".
 * @returns {string} the Groovy init script.
 */
export function renderInitScript(options = {}) {
  const mirrors = options.mirrors ?? MAVEN_MIRRORS
  const central = mirrors.map(mirror => mirror.central)
  const plugins = mirrors.map(mirror => mirror.plugins)
  const list = values => values.map(value => `        '${value}',`).join('\n')
  return `// Generated by minecraft-dev mc_network (${options.generatedAt ?? 'init'}). Do not edit by hand.
// Maven Central and the Gradle plugin portal go through mirrors; Paper, Fabric,
// NeoForge and Forge repositories stay direct because the mirrors do not carry
// their artifacts.
def centralMirrors = [
${list(central)}
]
def pluginMirrors = [
${list(plugins)}
]

beforeSettings { settings ->
    settings.pluginManagement.repositories {
        pluginMirrors.each { mirror -> maven { url = mirror } }
        gradlePluginPortal()
    }
}

allprojects {
    buildscript {
        repositories {
            centralMirrors.each { mirror -> maven { url = mirror } }
        }
    }
    repositories {
        centralMirrors.each { mirror -> maven { url = mirror } }
    }
}
`
}

/** Where mc_network writes its init script inside a project. */
export const INIT_SCRIPT_PATH = '.mcdev/gradle/mirrors.init.gradle'
