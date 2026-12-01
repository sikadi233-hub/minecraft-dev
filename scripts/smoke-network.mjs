// Real-network smoke for mc_network: diagnose a short host list, then generate
// the mirror script into a throwaway project directory.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { networkAction } from '../lib/network-tool.js'

const hosts = ['github.com', 'repo.papermc.io', 'maven.fabricmc.net', 'services.gradle.org']
const result = await networkAction({ action: 'diagnose', hosts, timeoutMs: 8000 })
console.log(result.summary)

const dir = mkdtempSync(join(tmpdir(), 'mcnet-smoke-'))
try {
  const init = await networkAction({ action: 'init', targetDir: dir })
  console.log('\n  init:', init.summary.split('\n')[0])
  const script = readFileSync(init.paths[0], 'utf8')
  console.log('  init script bytes:', script.length, '| mirrors:', /maven\.aliyun\.com/.test(script), '| keeps loader repos direct:', !script.includes('repo.papermc.io'))
} finally {
  rmSync(dir, { recursive: true, force: true })
}
