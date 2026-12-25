// Explicit, read-only check against a running Orca. Never include chat text in the report.
import assert from 'node:assert/strict'
import { apply } from '../plugin.js'

const target = process.argv[2] ?? 'DS Bot Connection Test'
const tools = new Map()
const host = {
  rt: {
    selfOf: id => id === 'test-session' ? 'test-bot' : undefined,
    botOf: id => id === 'test-bot' ? { name: 'Bridge Tester' } : undefined,
  },
  defineTool: spec => spec,
  registerTool: tool => tools.set(tool.name, tool),
}
await apply({
  dsBotPlugins: {
    defineBotPlugin: spec => spec,
    registerPlugin: spec => spec.mount(host),
  },
  effect: start => start(),
})

async function invoke(name, args) {
  const output = await tools.get(name).execute(args, { agent: { id: 'test-session' } })
  const result = JSON.parse(output)
  assert.equal(result.ok, true, result.error)
  return result
}

const { bots } = await invoke('orca_list_bots', {})
assert.ok(bots.some(bot => bot.name === target || bot.id === target), 'Test bot not found')
console.log('orca_list_bots: found test bot')
const { orcaSessionId, entries } = await invoke('orca_read_bot', { bot: target, limit: 1 })
assert.match(orcaSessionId, /^orca_session_id:.+/)
assert.ok(Array.isArray(entries) && entries.length <= 1)
console.log('orca_read_bot: valid session and entries')
