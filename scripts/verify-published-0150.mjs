// Verify the published 0.15.0 artefact: dist-tags, checksum, and that the new
// process/network files really shipped.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const V = '0.15.0'
const log = line => console.log('  ' + line)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

let manifest = null
for (let attempt = 0; attempt < 40 && !manifest; attempt += 1) {
  try {
    const response = await fetch(`https://registry.npmjs.org/minecraft-dev/${V}`, { signal: AbortSignal.timeout(20000) })
    if (response.ok) manifest = await response.json()
  } catch { /* retry */ }
  if (!manifest) await sleep(10000)
}
if (!manifest) { log('version never appeared'); process.exit(3) }

const tags = await fetch('https://registry.npmjs.org/-/package/minecraft-dev/dist-tags', { signal: AbortSignal.timeout(20000) }).then(r => r.json())
log(`version=${manifest.version} shasum=${manifest.dist.shasum} files=${manifest.dist.fileCount} latest=${tags.latest}`)

const local = readFileSync(`minecraft-dev-${V}.tgz`)
log('local shasum matches=' + (createHash('sha1').update(local).digest('hex') === manifest.dist.shasum))

const tarball = await fetch(manifest.dist.tarball, { signal: AbortSignal.timeout(60000) })
const dir = mkdtempSync(join(tmpdir(), 'pub-0150-'))
writeFileSync(join(dir, 'p.tgz'), Buffer.from(await tarball.arrayBuffer()))
await new Promise((resolve, reject) => {
  const child = spawn('tar', ['-xzf', join(dir, 'p.tgz'), '-C', dir], { stdio: 'ignore' })
  child.on('close', code => (code === 0 ? resolve() : reject(new Error('tar failed'))))
})
const root = join(dir, 'package')
const exists = rel => { try { readFileSync(join(root, rel)); return true } catch { return false } }
log('CONTRIBUTING.md=' + exists('CONTRIBUTING.md') + ' docs/THIRD-PARTY.md=' + exists('docs/THIRD-PARTY.md'))
log('lib/network-probe.js=' + exists('lib/network-probe.js') + ' lib/network-tool.js=' + exists('lib/network-tool.js'))
const notice = readFileSync(join(root, 'NOTICE'), 'utf8')
log('NOTICE third-party section=' + /Third-party components:/.test(notice))
const probe = readFileSync(join(root, 'lib/network-probe.js'), 'utf8')
log('probe exposes classifyHost=' + /export function classifyHost/.test(probe) + ' statuses=' + ['dns-stale', 'tcp-blocked', 'tls-intercepted'].every(s => probe.includes(s)))
const tools = readFileSync(join(root, 'tools.js'), 'utf8')
log('tools registers mc_network=' + /name: 'mc_network'/.test(tools) + ' mirrors arg=' + /mirrors: \{/.test(tools))
log('arbitration modules=' + readdirSync(join(root, 'lib/arbitration')).filter(name => name.endsWith('.js')).length)
rmSync(dir, { recursive: true, force: true })
