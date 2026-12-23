import { mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

export const PANE_PROPS = {
  title: 'Tasks',
  // The person is in the pane: a selection is drawn only then.
  isFocused: true,
  bodyColumns: 50,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 30 },
  view: {},
} as const

export const START = { cwd: '/home/u/proj', surface: 'terminal', isInteractive: true } as const

export const HOME = '/home/u'

export const CREATE = 'mcp__manage-pane__task_create'

export const UPDATE = 'mcp__manage-pane__task_update'

export const LIST = 'mcp__manage-pane__task_list'

// A Windows path as the in-memory disk keys it: `C:\Users\u\x` → `/Users/u/x`. The POSIX test
// host hands `$.fs` a drive path resolved against the mod folder: drop that too.
// A second drive marker means the mod glued two absolute paths together: fail, never key it.
export const norm = (path: string) => {
  if ((path.match(/[A-Za-z]:[\\/]/g) ?? []).length > 1) throw new Error(`doubled path: ${path}`)
  return path.replace(/\\/g, '/').replace(/^(?:.*\/)?[A-Za-z]:(?=\/)/, '')
}

export type StoredBoard = { at: number; lastId: number; tasks: Record<string, unknown>[] }

// The engine's side: panes, the session id, `$.store` as a map of JSON copies, a file system
// in memory, and a process stub that only records argv (the mod runs none).
export const stub = (
  on: On,
  o: {
    files?: Record<string, string>
    store?: Record<string, unknown>
    env?: Record<string, string>
    language?: string
    /** The store refuses a write while it holds more lists than this. */
    boardCap?: number
    /** While `isOn`, a store write never settles. */
    stallWrites?: { isOn: boolean }
    /** A store write waits for this; `writing` resolves as the first one starts to wait. */
    holdWrites?: Promise<void>
  } = {},
) => {
  const env: Record<string, string> = o.env ?? { HOME }
  const store = new Map<string, unknown>(Object.entries(o.store ?? {}))
  const storeSets: string[] = []
  const boards = () => [...store.keys()].filter(k => k.startsWith('board:'))
  // Each key's version, 0 while unset; a write whose `ifVersion` is stale is not made.
  const versions = new Map<string, number>()
  const versionOf = (key: string) => (store.has(key) ? (versions.get(key) ?? 1) : 0)
  const put = (key: string, value: unknown) => {
    versions.set(key, versionOf(key) + 1)
    store.set(key, JSON.parse(JSON.stringify(value)))
  }
  // Another process's write, landing right after this process's `nth` read of `key` from now.
  const landing: { key: string; nth: number; value: unknown }[] = []
  const landAfterRead = (key: string, nth: number, value: unknown) => landing.push({ key, nth, value })
  on('store.get', ($, e) => {
    const value = store.has(e.key) ? JSON.parse(JSON.stringify(store.get(e.key))) : undefined
    const version = versionOf(e.key)
    for (const l of landing.filter(x => x.key === e.key)) if (--l.nth === 0) put(l.key, l.value)
    return { value, version }
  })
  let started: () => void = () => undefined
  const writing = new Promise<void>(resolve => (started = resolve))
  on('store.set', async ($, e) => {
    if (o.stallWrites?.isOn === true) await new Promise(() => undefined)
    if (o.holdWrites !== undefined) {
      started()
      await o.holdWrites
    }
    if (o.boardCap !== undefined && boards().length > o.boardCap) return { deny: 'store full' }
    const now = versionOf(e.key)
    if (e.ifVersion !== undefined && e.ifVersion !== now) return { value: { isSet: false, version: now } }
    storeSets.push(e.key)
    put(e.key, e.value)
    return { value: { isSet: true, version: now + 1 } }
  })
  const toasts: { text: string; key?: string; place?: string }[] = []
  on('ui.toast', ($, e) => {
    toasts.push({ text: e.text, key: e.key, place: e.place })
    return { value: undefined }
  })
  const waits: string[] = []
  on('session.waitUntil', ($, e) => (waits.push(e.label ?? ''), { value: undefined }))
  on('session.state', ($, e) => ({ status: e.status }))
  on('store.delete', ($, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...store.keys()] }))
  if (o.language !== undefined) on('settings.read', () => ({ value: { language: o.language } }))
  const opened: string[] = []
  // Whether each open asked for the keyboard.
  const focuses: boolean[] = []
  const titles: string[] = []
  const panes = new Set<string>()
  const files = new Map(Object.entries(o.files ?? {}))
  const writes: string[] = []
  const reads: string[] = []
  const argvs: string[][] = []
  const registered: { name: string; isDeferred?: boolean; required?: unknown; traits: Record<string, unknown> }[] = []
  const specText: string[] = []
  const session = { id: 'sid-1' }
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: session.id }))
  on('session.id', () => ({ value: session.id }))
  on('env.get', ($, e) => ({ value: env[e.name] }))
  const described: string[] = []
  on('command.register', ($, e) => {
    described.push(String(e.description))
    return { value: { command: 'pane' } }
  })
  on('tool.register', ($, e) => {
    const { name, isDeferred, description: _d, inputSchema, ...traits } = e
    registered.push({ name, isDeferred, required: inputSchema.required, traits })
    specText.push(e.description + JSON.stringify(e.inputSchema))
    return { value: { tool: `mcp__manage-pane__${e.name}` } }
  })
  on('ui.open', ($, e) => {
    opened.push(e.id)
    focuses.push(e.focus === true)
    titles.push(String(e.title))
    panes.add(e.id)
    return { value: { isPlaced: true as const } }
  })
  on('ui.close', ($, e) => {
    panes.delete(e.id)
    return { value: undefined }
  })
  // Where the surface has the pane: undrawn on a narrow terminal, or a tab behind another pane.
  const seat = { isPlaced: true, isShown: true }
  // Each time the mod looked where its panes stand.
  const looks: true[] = []
  on('ui.panes', () => {
    looks.push(true)
    return { value: [...panes].map(id => ({ id, title: 'Tasks', isFocused: false, ...seat })) as never }
  })
  // Each time the mod has the engine ask its render hooks again.
  const redraws: string[] = []
  on('ui.invalidate', ($, e) => {
    redraws.push(e.event)
    return { value: undefined }
  })
  on('fs.write', ($, e) => {
    writes.push(e.path)
    files.set(norm(e.path), e.text)
    return { value: undefined }
  })
  on('fs.read', ($, e) => {
    reads.push(norm(e.path))
    return files.has(norm(e.path)) ? { value: files.get(norm(e.path))! } : { deny: 'ENOENT' }
  })
  on('fs.list', ($, e) => {
    const dir = norm(e.path)
    reads.push(dir)
    return {
      value: [...files.keys()]
        .filter(p => p.startsWith(`${dir}/`) && !p.slice(dir.length + 1).includes('/'))
        .map(p => ({ name: p.slice(dir.length + 1), kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false })),
    }
  })
  on('process.run', ($, e) => {
    argvs.push([...e.argv])
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  // A task as the store holds it for the session.
  const json = (sid: string, id: string) =>
    (store.get(`board:${sid}`) as StoredBoard | undefined)?.tasks.find(t => t.id === id)
  return { opened, focuses, titles, panes, seat, looks, redraws, files, writes, reads, argvs, registered, specText, session, json, store, storeSets, described, boards, landAfterRead, toasts, waits, writing }
}

export const mountPane = ($: Parameters<Parameters<typeof test>[1]>[0]) =>
  $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'Pane', requestId: 'manage-pane', props: PANE_PROPS })

// What the model reads: the plugin's text, or the error a refusal became.
export const said = (r: { result?: unknown; text?: string; deny?: string }) => String(r.deny ?? r.text ?? r.result)

// task_create's result for these `[id, subject]` pairs, in order.
export const created = (...made: [string, string][]) => JSON.stringify({ created: made.map(([id, subject]) => ({ id, subject })) })

export const SID2_BOARD = {
  'board:sid-2': {
    at: 1,
    lastId: 3,
    tasks: [{ id: '3', subject: 'Resumed work', description: '', status: 'in_progress', blocks: [], blockedBy: [] }],
  },
}

export const DEFS: Record<string, string> = {
  [`${HOME}/.claude/agents/explorer.md`]: '---\nname: explorer\neffort: medium\n---\nbody\n',
  [`${HOME}/.claude/agents/checker.md`]: '---\nname: checker\neffort: high\n---\nbody\n',
  [`${HOME}/.claude/agents/isolated.md`]: '---\nname: isolated\nisolation: worktree\n---\nbody\n',
}

// The task stub plus what subagents need: a clock, agent definitions on disk, spawns
// numbered a1, a2, ... and the built-in tools their calls go to.
export const agentStub = (
  on: On,
  out: { files?: Map<string, string>; json?: (sid: string, id: string) => Record<string, unknown> | undefined; titles?: string[]; seat?: { isPlaced: boolean; isShown: boolean }; looks?: true[]; redraws?: string[]; views?: (string | undefined)[]; toasts?: { text: string }[] } = {},
  o: {
    env?: Record<string, string>
    files?: Record<string, string>
    language?: string
    agentId?: (n: number) => string
    /** The model a request's result says answered it; the one asked when unset; null for a result with no usage. */
    answeredBy?: string | null
    /** A request streams one chunk before its result, so a test can look at the row mid-request. */
    isStreamed?: boolean
    /** The agents as the engine lists them; read at each call, so a test may change it. */
    listed?: { id: string; tokenCount: number; contextWindowSize?: number }[]
    /** Why a switch of the main view is refused. */
    viewDeny?: string
  } = {},
) => {
  const clock = mock.clock(on, { now: 0 })
  const s = stub(on, { files: o.files ?? DEFS, env: o.env, language: o.language })
  on('session.cwd', () => ({ value: START.cwd }))
  on('fs.exists', ($, e) => ({ value: s.files.has(norm(e.path)) }))
  on('turn.complete', () => ({ text: '' }))
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: (n += 1, o.agentId?.(n) ?? `a${n}`) }))
  on('turn.step', async function* ($, e) {
    if (o.isStreamed === true) yield { kind: 'text', index: 0, text: 'ok' }
    const usage =
      o.answeredBy === null
        ? null
        : { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: o.answeredBy ?? e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  on('agent.report', ($, e) => ({ text: e.text }))
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '', interrupted: false } }))
  on('tool.call', { tool: 'Read' }, () => ({ result: { type: 'text', file: { filePath: '', content: '', numLines: 0, startLine: 1, totalLines: 0 } } }) as never)
  out.files = s.files
  out.json = s.json
  out.titles = s.titles
  out.seat = s.seat
  out.looks = s.looks
  out.redraws = s.redraws
  out.toasts = s.toasts
  // Each switch of the main view asked for: an agent's id, or undefined for the main conversation.
  const views: (string | undefined)[] = []
  out.views = views
  on('agent.list', () => ({ value: o.listed ?? [] }) as never)
  on('ui.view', ($, e) => {
    views.push(e.agentId)
    return { value: o.viewDeny === undefined ? {} : { deny: o.viewDeny } }
  })
  return clock
}

export const mountRows = ($: Parameters<Parameters<typeof test>[1]>[0], bodyRows: number, bodyColumns: number = PANE_PROPS.bodyColumns, view: { agentId?: string } = {}) =>
  $.ui.mount({
    plugin: 'manage-pane',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'manage-pane',
    props: { ...PANE_PROPS, bodyColumns, scroll: { offset: 0, bodyRows }, view },
  })

export const done = (agentId: string) => ({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', agentId }) as const

export const contextOf = (r: { context?: readonly string[] }) => r.context ?? []

export const AGENT_DONE = {
  status: 'completed',
  agentId: 'a1',
  content: [{ type: 'text', text: 'report' }],
  totalToolUseCount: 0,
  totalDurationMs: 1,
  totalTokens: 1,
  usage: {} as never,
  prompt: 'p',
} as const

// The Agent tool in Claude Code's place; `ran` counts the calls that got past every hook.
export const agentTool = (on: On) => {
  const seen = { ran: 0 }
  on('tool.call', { tool: 'Agent' }, () => {
    seen.ran++
    return { result: { status: 'async_launched', agentId: 'ax', description: 'x', prompt: 'p', outputFile: '/o' } } as never
  })
  return seen
}

export type Fire = Parameters<Parameters<typeof test>[1]>[0]

export const agentCall = ($: Fire, description: string, agentId?: string) =>
  $.tool.call({ tool: 'Agent', prompt: 'p', description, subagent_type: 'checker', ...(agentId !== undefined ? { agentId } : {}) } as never)

export const spawn = ($: Fire, description: string) => $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description } as never)

// The end of an agent's run as the engine reports it, foreground or background.
export const report = ($: Fire, agentId: string, status: 'completed' | 'failed' | 'stopped' = 'completed') =>
  $.agent.report({ agentId, subagentType: 'explorer', provider: { plugin: 'engine', tier: 'core' }, status, text: 'r' } as never)

// One model request of a subagent (`agentId`) or of the main loop (undefined), not yet read.
export const stepOpen = ($: Fire, agentId: string | undefined, effort?: string, model = 'claude-sonnet-5-5') =>
  $.turn.step({
    turnId: 't',
    index: 0,
    model,
    messageCount: 1,
    ...(effort !== undefined ? { effort } : {}),
    ...(agentId !== undefined ? { agentId } : {}),
  } as never)

// The same, read to its end.
export const step = async ($: Fire, agentId: string | undefined, effort?: string, model = 'claude-sonnet-5-5') => {
  const stream = stepOpen($, agentId, effort, model)
  let s = await stream.next()
  while (s.done !== true) s = await stream.next()
  return s.value
}

export const listOf = async ($: Fire) => String((await $.tool.call({ tool: LIST })).result)

// The main conversation as the model is sent it; a test shortens it to stand for a compaction.
export const instructionStub = (on: On) => {
  const convo = { messages: [] as unknown[] }
  on('session.messages', () => ({ value: convo.messages }) as never)
  on('session.measure', ($, e) => ({ changed: e.changed }))
  on('turn.complete', () => ({ text: '' }))
  return convo
}

export const reminder = (...paths: string[]) => `<system-reminder>\n${paths.map(p => `Contents of ${p}:\n\nbody`).join('\n\n')}\n</system-reminder>`

export const opening = (...paths: string[]) => ({ role: 'user', content: [{ type: 'text', text: reminder(...paths) }, { type: 'text', text: 'hi' }] })

export const afterRead = (...paths: string[]) => ({
  role: 'user',
  content: [{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'text', text: 'file body' }, { type: 'text', text: reminder(...paths) }] }],
})

export const reply = { role: 'assistant', content: [{ type: 'text', text: 'ok' }] }

export const MEASURE = { context: { window: 1 }, rateLimits: [], changed: ['context'] } as never

// A pane tall enough that its Prompt section (a quarter of it at most) shows every file.
export const mountPrompt = ($: Parameters<typeof mountPane>[0]) => mountRows($, 120)

// The Prompt section's body in reading order: a directory header, then each file (sizes left
// out; `sizes` reads those). The total rides the section's rule: `promptTitle` reads it.
// A file's size as its row shows it, padded: `   9B`.
export const SIZE = /^\s*\d+(\.\d)?[BK]$/

export const prompt = async (ui: Awaited<ReturnType<typeof mountPane>>) => {
  if ((await ui.find({ key: 'pane-instructions' })) === undefined) return []
  const texts = (await ui.findAll({ type: 'Text', text: /\S/ })).map(t => t.text)
  const from = texts.findIndex(t => /^(── )?Prompt \d/.test(t))
  return texts.slice(from + 1).filter(t => t !== 'None loaded yet.' && !/^(── )?Prompt \d|^ ?─|^ \d+ (more|above)/.test(t))
}

// The Prompt section rule's title: `Prompt 6 (12.3K)`.
export const promptTitle = async (ui: Awaited<ReturnType<typeof mountPane>>) => (await ui.find({ key: 'pane-section-rule:prompt' }))?.text.match(/^── (.+?) ─/)?.[1]

// A file's line count as its row shows it, padded: `  3L`.
export const LINES = /^\s*\d+L$/

// What a row's file is, as the row shows it before its size, padded: ` rule`.
export const TAG = /^\s*(skill|rule)$/

export const rows = async (ui: Awaited<ReturnType<typeof mountPane>>) => (await prompt(ui)).filter(t => !SIZE.test(t) && !LINES.test(t) && !TAG.test(t))

export const tags = async (ui: Awaited<ReturnType<typeof mountPane>>) => (await prompt(ui)).filter(t => TAG.test(t))

export const lineCounts = async (ui: Awaited<ReturnType<typeof mountPane>>) => (await prompt(ui)).filter(t => LINES.test(t)).map(t => t.trim())

// The Task section's selection held by the test, not the engine: the test host fires no `ui.key`
// (no `$.ui.key`, measured v2.1.336), so a test picks a task here and mounts the pane afresh.
export const selection = (on: On) => {
  const sel = { id: null as string | null, version: 0 }
  on('state.get', ($, e, next) => (e.key !== 'selected' ? next(e) : { value: sel.version === 0 ? { version: 0 } : { value: sel.id, version: sel.version } }) as never)
  on('state.set', ($, e, next) => {
    if (e.key !== 'selected') return next(e)
    if (e.ifVersion !== undefined && e.ifVersion !== sel.version) return { value: { isSet: false, version: sel.version } } as never
    sel.id = e.value as string | null
    sel.version += 1
    return { value: { isSet: true, version: sel.version } } as never
  })
  return {
    pick: (id: string | null) => {
      sel.id = id
      sel.version += 1
    },
    get id() {
      return sel.id
    },
  }
}

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[] }

// The ids of the task rows drawn inverse, from the pane as last drawn.
export const inverseTasks = async (ui: { drawn: () => Promise<unknown> }) => {
  const ids: string[] = []
  const walk = (n: unknown) => {
    if (n === null || typeof n !== 'object') return
    const el = n as Node
    const key = el.props?.key
    const line = el.children?.[0] as Node | undefined
    if (typeof key === 'string' && key.startsWith('pane-task:') && line?.props?.inverse === true) ids.push(key.slice('pane-task:'.length))
    for (const c of [el.children ?? []].flat(Infinity as 1)) walk(c)
  }
  walk(await ui.drawn())
  return ids
}

export const sizes = async (ui: Awaited<ReturnType<typeof mountPane>>) => (await prompt(ui)).filter(t => SIZE.test(t)).map(t => t.trim())
