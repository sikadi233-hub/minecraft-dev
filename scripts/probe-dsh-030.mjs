// Probe the running DSH (0.3.0-rc.1) for the surfaces this plugin uses.
import { openSync, readSync, closeSync } from 'node:fs'

const ASAR = 'C:\\Users\\YX-ASUS\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\app.asar'
const fd = openSync(ASAR, 'r')
const s = Buffer.alloc(8); readSync(fd, s, 0, 8, 0)
const hs = s.readUInt32LE(4)
const hb = Buffer.alloc(hs); readSync(fd, hb, 0, hs, 8)
const t = hb.toString('utf8')
const tree = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))
const base = 8 + hs
const read = node => {
  if (!node || node.files) return null
  if (node.buffer) return Buffer.from(node.buffer, 'base64').toString('utf8')
  if (node.unpacked) return null
  const b = Buffer.alloc(Number(node.size)); readSync(fd, b, 0, Number(node.size), base + Number(node.offset)); return b.toString('utf8')
}
const scope = tree.files.dsh.files.node_modules.files['@deepseek-ai'].files
const pkg = name => scope[name] ? JSON.parse(read(scope[name].files['package.json'])) : null
const libText = name => {
  const lib = scope[name]?.files?.lib?.files
  if (!lib) return ''
  return Object.entries(lib).filter(([file]) => file.endsWith('.js')).map(([, node]) => read(node) ?? '').join('\n')
}

console.log('  dsh version: ' + JSON.parse(read(tree.files.dsh.files['package.json'])).version)
for (const name of ['dsh-tools', 'dsh-skill', 'dsh-agent-preset', 'dsh-tool-subagent', 'dsh-subagent']) {
  const manifest = pkg(name)
  console.log(`  ${name}: ${manifest?.version ?? 'MISSING'}`)
}

const tools = libText('dsh-tools')
console.log('  defineTool exported: ' + /\bdefineTool\b/.test(tools))
const toolExec = tools.match(/execute\?[^;]{0,120}/)
console.log('  execute signature hint: ' + (toolExec ? toolExec[0].slice(0, 120) : 'n/a'))

const skill = libText('dsh-skill')
console.log('  registerProvider: ' + /registerProvider/.test(skill) + '   list passes cwd: ' + /cwd/.test(skill))

const preset = libText('dsh-agent-preset')
console.log('  agentPresets.register: ' + /register\(definition/.test(preset) || /register\(/.test(preset))

const sub = libText('dsh-tool-subagent')
console.log('  tool-subagent config agentPreset: ' + /agentPreset/.test(sub) + '  toolName: ' + /toolName/.test(sub))

// preset row packages our presets name
const shipped = new Set(Object.keys(scope))
for (const name of ['dsh-workflow-ptc', 'dsh-tool-workflow', 'dsh-tool-ralph', 'dsh-tool-present', 'dsh-tool-subagent-control', 'dsh-tool-fs', 'dsh-tool-web', 'dsh-tool-jobs']) {
  if (!shipped.has(name)) console.log('  ! missing package: ' + name)
}
closeSync(fd)
