import childProcess from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const PLUGIN_ID = 'dsh-orca-bridge'
const CLI_TIMEOUT = 30_000
const MAX_WAIT_SECONDS = 300
const WAIT_GRACE_SECONDS = 15

function resolveBinary(config) {
  if (config.orcaBin) return config.orcaBin
  if (process.env.ORCA_BIN) return process.env.ORCA_BIN
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const exe = join(process.env.LOCALAPPDATA, 'Programs', 'orca', 'resources', 'bin', 'orca.exe')
    if (existsSync(exe)) return exe
  }
  return 'orca'
}

// Pass OS paths and desktop session information, not host tokens or Electron launch flags.
const ENV_KEYS = new Set([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'PROGRAMDATA', 'PROGRAMFILES',
  'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'USERNAME', 'HOMEDRIVE', 'HOMEPATH',
  'HOME', 'USER', 'TMP', 'TEMP', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'DISPLAY',
  'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME',
])

function createClient(config) {
  const bin = resolveBinary(config)
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => ENV_KEYS.has(key.toUpperCase())))

  return async function run(args, { timeoutMs = CLI_TIMEOUT, allowExitCodes = [0] } = {}) {
    const { error, stdout, stderr } = await new Promise(resolve => {
      childProcess.execFile(bin, args, {
        encoding: 'utf8',
        windowsHide: true,
        shell: false,
        timeout: timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
        env,
      }, (error, stdout, stderr) => resolve({ error, stdout, stderr }))
    })

    const raw = stdout?.trim()
    let response
    try {
      if (raw) response = JSON.parse(raw)
    } catch {
      // Prefer a process error to a parse error when the output was interrupted.
      if (!error || allowExitCodes.includes(error.code)) throw new Error('Orca CLI returned invalid JSON')
    }
    const cliError = response?.error
    const message = typeof cliError === 'string' ? cliError : cliError?.message || cliError?.code
    if (error && (error.killed || error.signal || !allowExitCodes.includes(error.code))) {
      // Node's error.message includes the command line, potentially the whole message.
      const reason = error.killed ? 'timed out or killed' : error.code ?? error.signal ?? 'error'
      const detail = message || stderr?.trim().slice(0, 500)
      throw new Error(`Orca CLI failed (${reason})${detail ? ': ' + detail : ''}`)
    }
    if (!raw) throw new Error('Orca CLI returned empty stdout')
    if (response?.ok === false) throw new Error(message || 'Orca command failed')
    if (!response?.result || typeof response.result !== 'object' || Array.isArray(response.result)) {
      throw new Error('Orca CLI returned an invalid result')
    }
    return response.result
  }
}

function targetOf(args) {
  const bot = typeof args.bot === 'string' ? args.bot.trim() : ''
  if (!bot) throw new Error('Missing required argument: bot')
  return bot
}

async function resolveSession(run, bot) {
  const result = await run(['bot', 'chats', '--bot', bot, '--json'])
  const chats = Array.isArray(result.chats) ? result.chats : []
  const chat = chats.find(c => c.home === true && !c.closed)
    ?? chats.find(c => c.home === true)
    ?? chats.find(c => !c.closed)
    ?? chats[0]
  if (!chat?.id) throw new Error(`No chat found for Orca bot: ${bot}`)
  return { bot: result.bot ?? bot, orcaSessionId: `orca_session_id:${chat.id}` }
}

async function readEntries(run, sessionId, limit) {
  const result = await run(['agent', 'read', '--id', sessionId, '--limit', String(limit), '--json'])
  if (!Array.isArray(result.entries)) throw new Error('Orca read returned no entries array')
  return { state: result.state ?? null, entries: result.entries }
}

function checkTarget(rules, caller, bot) {
  if (rules === undefined) return
  const targets = rules && Object.hasOwn(rules, caller) && rules[caller]
  if (!Array.isArray(targets) || !targets.includes(bot)) {
    throw new Error(`Orca target "${bot}" is not allowed for "${caller}"`)
  }
}

async function send(run, args, caller, rules) {
  const bot = targetOf(args)
  checkTarget(rules, caller, bot)
  const { text, waitSeconds = 0, now = false } = args
  if (typeof text !== 'string' || !text) throw new Error('Missing required argument: text')
  if (!Number.isFinite(waitSeconds)) throw new Error('waitSeconds must be a finite number')
  if (typeof now !== 'boolean') throw new Error('now must be a boolean')

  const session = await resolveSession(run, bot)
  const { receipt } = await run([
    'agent', 'send', '--id', session.orcaSessionId, '--text', text, ...(now ? ['--now'] : []), '--json',
  ])
  if (!receipt?.requestId) throw new Error('Orca send returned no request ID. Verify delivery before retrying.')
  const result = {
    ok: true, ...session, requestId: receipt.requestId, delivery: receipt.delivery ?? null,
    wait: null, latestReply: null,
  }
  if (waitSeconds <= 0) return result

  const seconds = Math.min(MAX_WAIT_SECONDS, Math.max(1, Math.floor(waitSeconds)))
  try {
    // Orca reports a normal wait timeout as JSON with process exit code 2.
    result.wait = await run([
      'agent', 'wait', '--request-id', receipt.requestId, '--timeout', String(seconds), '--json',
    ], { allowExitCodes: [0, 2], timeoutMs: (seconds + WAIT_GRACE_SECONDS) * 1000 })
    const { entries } = await readEntries(run, session.orcaSessionId, 6)
    result.latestReply = entries.findLast(entry => entry.role === 'assistant')?.text ?? null
    return result
  } catch (error) {
    // Preserve the receipt so a failed follow-up cannot be mistaken for a failed send.
    return { ...result, ok: false, error: `Already submitted. Do not resend. ${error.message}` }
  }
}

function mount(host, config) {
  const run = createClient(config)
  const botParam = { type: 'string', required: true, description: 'Exact Orca bot name or ID.' }

  function register(spec, execute) {
    host.registerTool(host.defineTool({
      ...spec,
      async execute(args, exec) {
        try {
          const sessionId = exec?.agent?.id
          const id = sessionId && host.rt?.selfOf?.(sessionId)
          const caller = id && host.rt.botOf?.(id)
          if (!caller?.name || host.rt.isPluginToolBlockedForBot?.(id, spec.name)) {
            throw new Error('Only authorized DS Bot team members can use Orca Bridge')
          }
          return JSON.stringify(await execute(args ?? {}, caller.name))
        } catch (error) {
          return JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) })
        }
      },
    }))
  }

  register({
    name: 'orca_list_bots',
    description: 'List available Orca bots and their status.',
    parameters: {},
  }, async () => {
    const { bots } = await run(['bot', 'list', '--json'])
    if (!Array.isArray(bots)) throw new Error('Orca list returned no bots array')
    return {
      ok: true,
      bots: bots.map(({ name, id, agent, paused, specialty }) => ({
        name, id, agent, paused: Boolean(paused), specialty: specialty ?? null,
      })),
    }
  })

  register({
    name: 'orca_send_to_bot',
    description: 'Send text verbatim to an Orca bot. A receipt confirms submission. Check wait.status before interpreting latestReply, which may be from an earlier turn.',
    parameters: {
      bot: botParam,
      text: { type: 'string', required: true, description: 'Message text to deliver verbatim.' },
      waitSeconds: { type: 'number', description: 'Seconds to wait for completion (default 0 = async, max 300).' },
      now: { type: 'boolean', description: 'Steer a running turn immediately instead of queueing.' },
    },
    // Allow for session lookup, submission and readback in addition to the wait.
    timeoutMs: 3 * CLI_TIMEOUT + (MAX_WAIT_SECONDS + WAIT_GRACE_SECONDS + 5) * 1000,
  }, (args, caller) => send(run, args, caller, config.allowedTargetsByBot))

  register({
    name: 'orca_read_bot',
    description: 'Read recent conversation entries and state from an Orca bot.',
    parameters: {
      bot: botParam,
      limit: { type: 'number', description: 'Number of recent entries to return (default 10, range 1–50).' },
    },
  }, async args => {
    const bot = targetOf(args)
    const { limit = 10 } = args
    if (!Number.isFinite(limit)) throw new Error('limit must be a finite number')
    const session = await resolveSession(run, bot)
    const read = await readEntries(run, session.orcaSessionId, Math.max(1, Math.min(50, Math.floor(limit))))
    return { ok: true, ...session, ...read }
  })
}

export function apply(ctx, config = {}) {
  const svc = ctx.dsBotPlugins
  if (!svc?.registerPlugin || !svc?.defineBotPlugin) return

  const plugin = svc.defineBotPlugin({
    id: PLUGIN_ID,
    packageName: PLUGIN_ID,
    name: 'Orca Bridge',
    description: 'Direct deterministic bridge to list, read, and wake Orca bots.',
    version: '0.1.1',
    category: 'tools',
    execution: 'trusted-worker',
    toolPrefixes: ['orca_'],
    supportsPerBot: true,
    mount: host => mount(host, config),
  })
  svc.registerPlugin(plugin)
  ctx.effect(() => () => {
    try {
      svc.unregisterPlugin?.(PLUGIN_ID)
    } catch {
      // The plugin service may already be disposed.
    }
  })
}
