import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { apply, inject, name } from '../plugin.js'

const target = 'DS Bot Connection Test'
const caller = 'Bridge Tester'
const session = 'orca_session_id:home'
const exec = { agent: { id: 'session-42' } }
const chats = { bot: target, chats: [{ id: 'home', home: true }] }
const receipt = { requestId: 'request-1', delivery: 'admitted_queued' }
const lookup = ['bot', 'chats', '--bot', target, '--json']
const message = '  中文 "quote"\r\n\'line two\' & | %PATH% $(noop) 🚀  '
const send = ['agent', 'send', '--id', session, '--text', message]
const read = ['agent', 'read', '--id', session, '--limit']

function reply(result, code = 0) {
  return { stdout: '\uFEFF' + JSON.stringify({ ok: true, result }) + '\n', code }
}

// Exercise the public entry and capture every CLI invocation without starting Orca.
async function setup(t, config = {}) {
  const steps = []
  const calls = []
  t.mock.method(childProcess, 'execFile', (bin, args, options, callback) => {
    calls.push({ bin, args, options })
    const step = steps.shift()
    assert.ok(step, 'Unexpected CLI call')
    const { code, stdout = '', stderr = '', killed = false } = step
    const error = code || killed ? Object.assign(new Error('private command line'), { code, killed }) : null
    callback(error, stdout, stderr)
  })
  const tools = new Map()
  const rt = {
    selfOf: sid => sid === exec.agent.id ? 'bot-17' : undefined,
    botOf: id => id === 'bot-17' ? { id, name: caller } : undefined,
  }
  const host = {
    rt,
    defineTool(spec) {
      assert.equal(typeof spec.execute, 'function')
      assert.ok(spec.name.startsWith('orca_'))
      assert.ok(spec.description)
      for (const param of Object.values(spec.parameters)) {
        assert.ok(['string', 'boolean', 'number'].includes(param.type))
      }
      return Object.freeze(spec)
    },
    registerTool(tool) {
      assert.ok(Object.isFrozen(tool))
      assert.ok(!tools.has(tool.name))
      tools.set(tool.name, tool)
    },
  }
  let plugin, dispose
  const svc = {
    defineBotPlugin(spec) {
      assert.equal(spec.id, name)
      assert.equal(spec.name, 'Orca Bridge')
      assert.equal(spec.category, 'tools')
      assert.equal(spec.execution, 'trusted-worker')
      assert.equal(spec.supportsPerBot, true)
      assert.deepEqual(spec.toolPrefixes, ['orca_'])
      assert.equal(typeof spec.mount, 'function')
      return Object.freeze(spec)
    },
    registerPlugin(descriptor) { plugin = descriptor },
    unregisterPlugin: t.mock.fn(),
  }
  await apply({ dsBotPlugins: svc, effect: start => { dispose = start() } }, config)
  assert.ok(Object.isFrozen(plugin))
  await plugin.mount(host)
  async function call(tool, args = {}, context = exec) {
    const value = await tools.get('orca_' + tool).execute(args, context)
    assert.equal(typeof value, 'string')
    return JSON.parse(value)
  }
  return { call, calls, steps, tools, plugin, dispose, svc, rt }
}

test('DSH manifest, lazy entry, flat tool parameters and unload', async t => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(name, 'dsh-orca-bridge')
  assert.equal(pkg.name, name)
  assert.equal(pkg.main, './plugin.js')
  const patch = pkg.dsh.bundle.patch
  assert.equal(patch, './cordis.patch.yml')
  assert.ok(pkg.files.includes(patch.slice(2)))
  const yaml = await readFile(new URL('../' + patch, import.meta.url), 'utf8')
  assert.equal(yaml.trim().replace(/\r\n/g, '\n'), `- insert:\n    - id: ${name}\n      name: ${name}`)
  assert.deepEqual(pkg.peerDependencies, { '@deepseek-ai/dsh': '*' })
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.bundledDependencies, undefined)
  assert.deepEqual(inject, ['dsBotPlugins'])
  await apply({})
  const { tools, plugin, dispose, svc } = await setup(t)
  assert.equal(plugin.version, pkg.version)
  assert.equal(plugin.packageName, pkg.name)
  assert.deepEqual([...tools.keys()].sort(), ['orca_list_bots', 'orca_read_bot', 'orca_send_to_bot'])
  assert.deepEqual(tools.get('orca_list_bots').parameters, {})
  const required = tool => Object.entries(tools.get(tool).parameters).filter(([, v]) => v.required).map(([k]) => k)
  assert.deepEqual(required('orca_send_to_bot'), ['bot', 'text'])
  assert.deepEqual(required('orca_read_bot'), ['bot'])
  dispose()
  assert.deepEqual(svc.unregisterPlugin.mock.calls[0].arguments, [name])
})

test('list projects only bot fields and uses the configured executable without a shell', async t => {
  const orcaBin = 'C:\\Orca Test\\orca.exe'
  const { steps, call, calls } = await setup(t, { orcaBin })
  steps.push(reply({ bots: [{ name: target, id: 'o1', agent: 'test', internal: 'hidden' }] }))
  assert.deepEqual(await call('list_bots'), {
    ok: true, bots: [{ name: target, id: 'o1', agent: 'test', paused: false, specialty: null }],
  })
  const [{ bin, args, options }] = calls
  assert.equal(bin, orcaBin)
  assert.deepEqual(args, ['bot', 'list', '--json'])
  assert.equal(options.shell, false)
  assert.equal(options.windowsHide, true)
  assert.equal(options.encoding, 'utf8')
  assert.equal(options.timeout, 30_000)
  assert.equal(options.maxBuffer, 10 * 1024 * 1024)
  assert.ok(Object.keys(options.env).every(key => !/^(DSH_|DS_BOT_|ELECTRON_)/i.test(key)))
})

test('ORCA_BIN takes precedence over auto-discovery', async t => {
  const old = process.env.ORCA_BIN
  t.after(() => {
    if (old === undefined) delete process.env.ORCA_BIN
    else process.env.ORCA_BIN = old
  })
  process.env.ORCA_BIN = 'custom-orca'
  const { steps, call, calls } = await setup(t)
  steps.push(reply({ bots: [] }))
  assert.deepEqual(await call('list_bots'), { ok: true, bots: [] })
  assert.equal(calls[0].bin, 'custom-orca')
})

test('read by exact name uses the preferred chat, default limit and canonical bot', async t => {
  const { steps, call, calls } = await setup(t)
  const entries = [{ role: 'assistant', text: '你好' }]
  steps.push(reply(chats), reply({ state: 'done', entries }))
  assert.deepEqual(await call('read_bot', { bot: '  ' + target + '  ' }), {
    ok: true, bot: target, orcaSessionId: session, state: 'done', entries,
  })
  assert.deepEqual(calls.map(c => c.args), [lookup, [...read, '10', '--json']])
})

test('chat selection priority and read limit bounds', async t => {
  const { steps, call, calls } = await setup(t)
  const list = [
    { id: 'first', closed: true }, { id: 'active' },
    { id: 'closed-home', home: true, closed: true }, { id: 'home', home: true },
  ]
  for (const [count, limit, expected] of [[4, 55, '50'], [3, -9, '1'], [2, 4.9, '4'], [1, 0, '1']]) {
    steps.push(reply({ chats: list.slice(0, count) }), reply({ entries: [] }))
    const result = await call('read_bot', { bot: 'o1', limit })
    assert.equal(result.orcaSessionId, 'orca_session_id:' + list[count - 1].id)
    assert.equal(result.bot, 'o1')
    assert.deepEqual(calls.at(-1).args, ['agent', 'read', '--id', result.orcaSessionId, '--limit', expected, '--json'])
  }
})

test('async send is verbatim, accepts an explicitly allowed target and stops at the receipt', async t => {
  const { steps, call, calls } = await setup(t, { allowedTargetsByBot: { [caller]: [target] } })
  steps.push(reply(chats), reply({ receipt }))
  const result = await call('send_to_bot', { bot: target, text: message, waitSeconds: 0, now: true })
  assert.deepEqual(result, {
    ok: true, bot: target, orcaSessionId: session, ...receipt, wait: null, latestReply: null,
  })
  assert.deepEqual(calls.map(c => c.args), [lookup, [...send, '--now', '--json']])
})

test('sync send clamps to 300, waits by receipt and reads the latest assistant entry', async t => {
  const { steps, call, calls } = await setup(t)
  const wait = { status: 'done', turn: 'own', outcome: 'success' }
  steps.push(reply(chats), reply({ receipt }), reply(wait), reply({ entries: [
    { role: 'assistant', text: 'old' }, { role: 'assistant', text: 'Pong' }, { role: 'user', text: 'next' },
  ] }))
  const result = await call('send_to_bot', { bot: target, text: message, waitSeconds: 500 })
  assert.deepEqual(result, { ok: true, bot: target, orcaSessionId: session, ...receipt, wait, latestReply: 'Pong' })
  assert.deepEqual(calls.map(c => c.args), [
    lookup, [...send, '--json'],
    ['agent', 'wait', '--request-id', receipt.requestId, '--timeout', '300', '--json'],
    [...read, '6', '--json'],
  ])
  assert.deepEqual(calls.map(c => c.options.timeout), [30_000, 30_000, 315_000, 30_000])
})

test('wait exit 2 retains timeout status even when read finds an older reply', async t => {
  const { steps, call, calls } = await setup(t)
  const wait = { status: 'timed_out', stage: 'turn_running' }
  steps.push(reply(chats), reply({ receipt }), reply(wait, 2), reply({ entries: [{ role: 'assistant', text: 'old' }] }))
  const result = await call('send_to_bot', { bot: target, text: message, waitSeconds: 0.5 })
  assert.equal(result.ok, true)
  assert.deepEqual(result.wait, wait)
  assert.equal(result.latestReply, 'old')
  assert.equal(calls[2].options.timeout, 16_000)
  assert.equal(calls[2].args[5], '1')
})

test('reject unknown or disabled callers and disallowed sends before any process starts', async t => {
  const rules = { [caller]: ['o1'] }
  const { call, calls, rt } = await setup(t, { allowedTargetsByBot: rules })
  for (const tool of ['list_bots', 'read_bot', 'send_to_bot']) {
    const args = { bot: 'o1', text: message }
    assert.match((await call(tool, args, {})).error, /authorized/)
    rt.isPluginToolBlockedForBot = (id, name) => id === 'bot-17' && name === 'orca_' + tool
    assert.match((await call(tool, args)).error, /authorized/)
  }
  delete rt.isPluginToolBlockedForBot
  for (const bot of [target, 'O1', 'o']) {
    assert.match((await call('send_to_bot', { bot, text: message })).error, /not allowed/)
  }
  delete rules[caller]
  assert.match((await call('send_to_bot', { bot: 'o1', text: message })).error, /not allowed/)
  assert.equal(calls.length, 0)
})

test('invalid arguments, missing chat and missing receipt never cause extra sends', async t => {
  const { steps, call, calls } = await setup(t)
  const args = { bot: target, text: message, waitSeconds: 5 }
  for (const patch of [{ bot: ' ' }, { text: '' }, { now: 'true' }, { waitSeconds: NaN }]) {
    assert.equal((await call('send_to_bot', { ...args, ...patch })).ok, false)
  }
  assert.equal((await call('read_bot', { bot: target, limit: Infinity })).ok, false)
  assert.equal(calls.length, 0)
  steps.push(reply({ chats: [] }), reply(chats), reply({}))
  assert.match((await call('send_to_bot', args)).error, /No chat/)
  assert.match((await call('send_to_bot', args)).error, /request ID/)
  assert.deepEqual(calls.map(c => c.args), [lookup, lookup, [...send, '--json']])
})

test('process failures and malformed CLI output become JSON errors', async t => {
  const { steps, call } = await setup(t)
  for (const [step, pattern] of [
    [reply({ bots: [] }, 2), /failed \(2\)/],
    [{ code: 'ENOENT' }, /ENOENT/],
    [{ killed: true }, /timed out/],
    [{ stdout: ' ' }, /empty/],
    [{ stdout: 'not-json' }, /invalid JSON/],
    [{ stdout: '{"ok":false,"error":{"message":"offline"}}' }, /offline/],
    [{ code: 1, stdout: '{"ok":false,"error":{"message":"no desktop"}}' }, /failed.*no desktop/],
    [{ stdout: 'null' }, /invalid result/],
  ]) {
    steps.push(step)
    const result = await call('list_bots')
    assert.equal(result.ok, false)
    assert.match(result.error, pattern)
    assert.doesNotMatch(result.error, /private command line/)
  }
})

test('follow-up errors retain the receipt without retrying', async t => {
  const { steps, call, calls } = await setup(t)
  const args = { bot: target, text: message, waitSeconds: 5 }
  for (const wait of [null, { status: 'done' }]) {
    steps.push(reply(chats), reply({ receipt }))
    if (wait) steps.push(reply(wait))
    steps.push({ code: 1, stderr: 'offline' })
    const result = await call('send_to_bot', args)
    assert.equal(result.ok, false)
    assert.equal(result.requestId, receipt.requestId)
    assert.deepEqual(result.wait, wait)
    assert.match(result.error, /Do not resend.*offline/)
  }
  assert.equal(calls.filter(c => c.args[1] === 'send').length, 2)
})
