import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { cells } from './cells'

// What a test body receives as `$`.
type Kit = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[0]

const BAND = {
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: false,
    isCollapsed: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

// A drawn node, as `ui.drawn()` hands it back.
type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[]; part?: { plugin?: string } }
const isNode = (c: unknown): c is Node => typeof c === 'object' && c !== null && !Array.isArray(c)

// The AbovePrompt root lists one part per plugin; this mod's carries its name.
const ownPart = (root: unknown) => (isNode(root) ? root.children?.find(c => isNode(c) && c.part?.plugin === 'state') : undefined) as Node | undefined

// Every string a node draws, a button's label included, in order.
const textOf = (n: unknown): string =>
  typeof n === 'string' || typeof n === 'number'
    ? String(n)
    : Array.isArray(n)
      ? n.map(textOf).join('')
      : isNode(n)
        ? (n.children?.length ? n.children.map(textOf).join('') : typeof n.props?.label === 'string' ? n.props.label : '')
        : ''

// The row under the top line when the cwd is a repo: the branch and what changed.
// The rows under the rule, as text: the top line first.
const rowTexts = (root: unknown) => ((ownPart(root)?.children?.[1] as Node | undefined)?.children ?? []).map(textOf)

const START = { cwd: '/home/u/proj', surface: 'terminal', isInteractive: true } as const

const RESET = new Date(2 * 3600_000 + 10 * 60_000).toISOString()

type StubOptions = {
  tokens?: () => number
  authorized?: boolean
  usageBody?: string
  writes?: { path: string; text: string }[]
  /** Agent definition files by absolute path. */
  files?: Record<string, string>
  runs?: string[][]
  /** The session's cwd; `/home/u/proj` by default. */
  cwd?: string
  /** What `tail` of the transcript prints. */
  tail?: () => string
  /** Environment; `{ HOME: '/home/u' }` by default. */
  env?: Record<string, string>
  /** `$.session.usage()` rejects, as before the session binds. */
  isUsageFailing?: boolean
  /** What `git status` prints. */
  gitStdout?: string
  /** `$.session.id()`; `sid-1` by default. A /clear goes on under another. */
  sessionId?: string
  /** `git` is not installed: every git run rejects as a failed spawn. */
  isGitMissing?: boolean
  /** URLs the mod fetched. */
  fetches?: string[]
  /** Claude Code's `language` setting; unset by default. */
  language?: string
  /** The `init` of each process run, in order. */
  inits?: ({ cwd?: string; timeoutMs?: number } | undefined)[]
  /** Every git run from now on never settles. */
  isGitHanging?: boolean
  /** `$.store` entries, shared by every session the test runs; a fresh store by default. */
  store?: Map<string, unknown>
  /** `$.session.model()`; `claude-opus-5-5` by default. */
  model?: string
  /** In place of the mock clock: every timer the mod asks for, each refused, which the mod outlives. */
  timers?: string[]
}

// A Windows host hands `fs.*` hooks native paths (`C:\home\u\...`); key the stubs by the POSIX form.
const norm = (path: string) => path.replace(/\\/g, '/').replace(/^[A-Za-z]:(?=\/)/, '')

const stub = (on: On, o: StubOptions = {}) => {
  let clock!: ReturnType<typeof mock.clock>
  const asked = o.timers
  if (asked === undefined) clock = mock.clock(on, { now: 0 })
  else {
    on('clock.now', () => ({ value: 0 }))
    on('clock.after', ($, e) => {
      asked.push(`after ${e.ms}`)
      throw new Error('recorded')
    })
    on('clock.every', ($, e) => {
      asked.push(`every ${e.ms}`)
      throw new Error('recorded')
    })
  }
  // Read live, so a test can switch the environment between sessions.
  on('env.get', ($, e) => ({ value: (o.env ?? { HOME: '/home/u' })[e.name] }))
  if (o.store === undefined) mock.store(on)
  else {
    const store = o.store
    on('store.get', ($, e) => ({ value: store.get(e.key) }))
    on('store.set', ($, e) => (store.set(e.key, e.value), { value: undefined }))
    on('store.delete', ($, e) => (store.delete(e.key), { value: undefined }))
  }
  on('session.usage', () => {
    if (o.isUsageFailing === true) throw new Error('not bound')
    return {
      value: {
        startedAt: 0,
        context: { tokens: o.tokens?.() ?? 84_000, window: 200_000, percent: 42 },
        rateLimits: [{ kind: 'five_hour', percentUsed: 41, resetsAt: RESET }],
        cost: { usd: 1.5 },
      },
    }
  })
  on('session.model', () => ({ value: o.model ?? 'claude-opus-5-5' }))
  on('session.cwd', () => ({ value: o.cwd ?? '/home/u/proj' }))
  on('session.id', () => ({ value: o.sessionId ?? 'sid-1' }))
  on('session.authorize', () => ({ value: o.authorized === true ? { handle: 'h', kind: 'bearer' as const } : null }))
  on('http.fetch', ($, e) => {
    o.fetches?.push(e.url)
    return { value: { status: 200, ok: true, headers: {}, text: o.usageBody ?? '{"limits":[]}' } }
  })
  if (o.language !== undefined) on('settings.read', () => ({ value: { language: o.language } }))
  on('fs.exists', ($, e) => ({ value: o.files?.[norm(e.path)] !== undefined }))
  on('fs.read', ($, e) => ({ value: o.files?.[norm(e.path)] ?? '' }))
  on('fs.write', ($, e) => {
    o.writes?.push({ path: norm(e.path), text: e.text })
    return { value: undefined }
  })
  on('command.register', () => ({ value: { command: 'state' } }))
  on('process.run', ($, e) => {
    o.inits?.push(e.init)
    if (o.isGitMissing === true && e.argv[0] === 'git') return { deny: 'spawn git ENOENT' }
    if (o.isGitHanging === true && e.argv[0] === 'git') return new Promise<never>(() => {})
    return {
      value: {
        exitCode: (o.runs?.push([...e.argv]), 0),
        stdout: e.argv[0] === 'tail' ? (o.tail?.() ?? '') : (o.gitStdout ?? '# branch.head main\n# branch.ab +2 -0\n1 .M N... 100644 100644 100644 a b f.ts\n'),
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  on('tool.call', { tool: 'TaskCreate' }, () => ({
    result: { task: { id: '1', subject: 'Write the HUD' } },
  }))
  on('tool.call', { tool: 'Bash' }, () => ({
    result: { stdout: '', stderr: '', interrupted: false },
  }))
  on('turn.complete', () => ({ text: '' }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.measure', ($, e) => ({ changed: e.changed }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  return clock
}

test('main-loop turns build the last-turn delta', async ($, on) => {
  const readings = [10_000, 40_000, 25_000]
  let tokens = readings[0] ?? 0
  stub(on, { tokens: () => tokens })
  await $.session.start(START)

  const endTurn = (agentId?: string) =>
    $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', agentId })

  for (const value of readings) {
    tokens = value
    await endTurn()
  }
  // A subagent's turn adds no point.
  tokens = 190_000
  await endTurn('sub-1')
  tokens = 25_000

  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: ' ▼-15.0k' })).toBeDefined()
})

test('band shows context, model, cwd, git, limits and cost, and leaves tasks to the engine', async ($, on) => {
  stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: 'TaskCreate', subject: 'Write the HUD', description: 'd' })
  await $.tool.call({ tool: 'Bash', command: 'git commit -m x' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'state', surface, ...BAND })
    // A labelled rule as wide as the band sets it apart from what sits above; its title is the fold button.
    expect(await ui.find({ type: 'Text', text: ` ${'─'.repeat(120 - 9)}` })).toBeDefined()
    expect((await ui.find({ key: 'fold' }))?.props.label).toBe('state')
    // The band's lines, piece by piece.
    expect(await ui.find({ type: 'Text', text: 'Context ' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '42%' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: ' (84.00k)' })).toBeDefined()
    // No forecast label beside the fill: the percent says it.
    expect(await ui.find({ type: 'Text', text: /Cloudy|Clear|Showers|Storm|Compact soon/ })).toBeUndefined()
    // No turn has run: ▲ never stands in with the whole context.
    expect(await ui.find({ type: 'Text', text: /▲/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'Opus 5.5' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '~/proj' })).toBeDefined()
    // The git row: the branch and its marks, then the changed files and their breakdown.
    expect(await ui.find({ type: 'Text', text: 'main ↑2' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '1 file' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'sid-1' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Session ' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '41%' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: ' (2h 10m)' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '×1' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Write the HUD/ })).toBeUndefined()
    // The rule stays flush left; every row under it sits indented. The drawn root lists
    // each plugin's part; this mod's is the one marked with its name.
    const own = ownPart(await ui.drawn())
    expect(own?.children?.slice(0, 2)).toMatchObject([
      { type: 'Box' },
      { type: 'Box', props: { paddingLeft: 2 } },
    ])

    // The fold toggle leads the tools line; the id stands bare, without an `id ` label.
    // Document order: the rule's title, the cwd, the id ending the usage row, the toggle opening the tools row.
    expect((await ui.findAll({ type: 'Button' })).map(b => b.key)).toEqual(['fold', 'copy-cwd', 'copy-id', 'toggle'])
    expect(await ui.find({ type: 'Text', text: 'id ' })).toBeUndefined()
    // The top line ends with the branch and, at its right end, what changed; the usage row ends in the id.
    const rows = rowTexts(await ui.drawn())
    expect(rows[0]).toBe('Context 42% (84.00k) | Opus 5.5 | ~/proj | main ↑21 file  modified 1')
    expect(rows[1]?.startsWith('Session ')).toBe(true)
    expect(rows[1]?.endsWith('sid-1')).toBe(true)

    await ui.press({ key: 'toggle' })
    expect(await ui.find({ type: 'Text', text: /Write the HUD/ })).toBeUndefined()
    await ui.press({ key: 'toggle' })
    await ui.unmount()
  }
})

test('the band draws at start even when usage cannot be read yet', async ($, on) => {
  stub(on, { isUsageFailing: true })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect((await ui.find({ key: 'fold' }))?.props.label).toBe('state')
  expect(await ui.find({ type: 'Text', text: 'Opus 5.5' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '~/proj' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'sid-1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '42%' })).toBeUndefined()
})

test('on Windows the band reads USERPROFILE for the cwd label', async ($, on) => {
  stub(on, { env: { USERPROFILE: 'C:\\Users\\u' }, cwd: 'C:\\Users\\u\\work\\proj' })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: '…\\work\\proj' })).toBeDefined()
})

test('the band writes no file and runs nothing but git, through measurements and minute ticks', async ($, on) => {
  const writes: { path: string; text: string }[] = []
  const runs: string[][] = []
  const clock = stub(on, { writes, runs })
  await $.session.start(START)
  await $.session.measure({
    context: { tokens: 84_000, window: 200_000, percent: 42 },
    rateLimits: [],
    changed: ['context'],
  })
  await clock.advance(60_000)
  await clock.advance(60_000)
  expect(writes).toEqual([])
  expect(runs.length).toBeGreaterThan(0)
  expect(runs.every(r => r[0] === 'git')).toBe(true)
})

test('without git on the machine the band still draws, with no git part', async ($, on) => {
  stub(on, { isGitMissing: true })
  await $.session.start(START)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' })
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'Opus 5.5' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '~/proj' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /main/ })).toBeUndefined()
})

test('git status with CRLF line ends still parses', async ($, on) => {
  stub(on, { gitStdout: '# branch.head main\r\n# branch.ab +2 -0\r\n1 .M N... 100644 100644 100644 a b f.ts\r\n' })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'main ↑2' })).toBeDefined()
})

// The engine's side of a model request: the model it names answers, unless `answered` says
// another did (a reroute, or a placeholder); `null` is a result with no usage.
const stepStub = (on: On, answered?: string | null) =>
  on('turn.step', async function* ($, e) {
    const usage =
      answered === null ? null : { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: answered ?? e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage } as never
  })

// One request of a subagent, read to its end.
const agentStep = async ($: Kit, agentId: string, effort?: string, model = 'claude-sonnet-5-5') => {
  const stream = $.turn.step({ turnId: 't', index: 0, model, messageCount: 1, agentId, ...(effort !== undefined ? { effort } : {}) } as never)
  for await (const _ of stream) {
    // drain
  }
}

// The agents line expanded (runs by model and effort); it starts folded, so open it first.
const agentsLine = async ($: Kit) => {
  let ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  if ((await ui.find({ key: 'toggle-agents' }))?.props.label === '[+]') {
    await ui.press({ key: 'toggle-agents' })
    await ui.unmount()
    ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  }
  const line = (await ui.find({ type: 'Text', text: /^(explorer|checker|my-plugin)/ }))?.text
  await ui.unmount()
  return line
}

test('subagents show as an agents tally line by type and model; their live rows and calls stay off the band', async ($, on) => {
  stub(on, {
    files: { '/home/u/.claude/agents/explorer.md': '---\nname: explorer\neffort: high\n---\nbody\n' },
  })
  stepStub(on)
  let next = 0
  on('agent.spawn', () => ({ model: next++ === 0 ? 'claude-sonnet-5-5' : 'claude-sonnet-5-4', agentId: `a${next}` }))
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  await agentStep($, 'a1', 'high', 'claude-sonnet-5-5')
  await agentStep($, 'a2', 'high', 'claude-sonnet-5-4')
  // No request yet: no effort, so the model stands alone.
  await $.agent.spawn({ prompt: 'p', subagentType: 'checker' } as never)
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' })
  // A long command is kept whole; only the terminal's edge cuts it.
  const long = `grep -n x ${'dir/'.repeat(12)}f.ts`
  await $.tool.call({ tool: 'Bash', command: long, agentId: 'a1' })

  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  // Folded at first: each type's run count on one row.
  expect((await ui.find({ key: 'toggle-agents' }))?.props.label).toBe('[+]')
  expect(await ui.find({ type: 'Text', text: /^explorer x2 \| checker x1$/ })).toBeDefined()
  await ui.press({ key: 'toggle-agents' })
  // One entry per type; a second model of the same type is named apart inside it.
  expect(await ui.find({ type: 'Text', text: /^explorer \(Sonnet 5\.5:high x1, Sonnet 5\.4:high x1\) \| checker \(Sonnet 5\.4 x1\)$/ })).toBeDefined()
  // A subagent's calls reach neither a live row nor the main tool tally here.
  expect(await ui.find({ type: 'Text', text: /Locate the file/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: `: ${long} ×2` })).toBeUndefined()
  expect(await ui.findAll({ type: 'Text', text: /^✓ $/ })).toHaveLength(0)

  // Its own toggle folds the line to each type's run count and opens it again.
  expect((await ui.find({ key: 'toggle-agents' }))?.props.label).toBe('[-]')
  await ui.press({ key: 'toggle-agents' })
  expect(await ui.find({ type: 'Text', text: /^explorer x2 \| checker x1$/ })).toBeDefined()
  expect((await ui.find({ key: 'toggle-agents' }))?.props.label).toBe('[+]')
  await ui.press({ key: 'toggle-agents' })
  expect(await ui.find({ type: 'Text', text: /^explorer \(Sonnet 5\.5:high x1/ })).toBeDefined()
})

test('with per_model_limits off, no request is made and only the engine’s limits show', async ($, on) => {
  const fetches: string[] = []
  const clock = stub(on, {
    authorized: true,
    fetches,
    usageBody: JSON.stringify({ limits: [{ kind: 'weekly_scoped', group: 'weekly', percent: 3, scope: { model: { display_name: 'Fable' } } }] }),
  })
  await $.session.start(START)
  await clock.settle()
  await clock.advance(60_000)
  await clock.advance(60_000)
  await clock.settle()
  expect(fetches).toEqual([])
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'Session ' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Fable ' })).toBeUndefined()
})

test('with per_model_limits on, per-model weekly limits come from the OAuth usage endpoint', { options: { per_model_limits: true } }, async ($, on) => {
  const fetches: string[] = []
  const clock = stub(on, {
    authorized: true,
    fetches,
    usageBody: JSON.stringify({
      limits: [
        { kind: 'weekly_all', group: 'weekly', percent: 23, scope: null },
        { kind: 'weekly_scoped', group: 'weekly', percent: 3, scope: { model: { display_name: 'Fable' } } },
        // A repeated scope collapses to one entry; an out-of-range figure is clamped.
        { kind: 'weekly_scoped', group: 'weekly', percent: 140, scope: { model: { display_name: 'Opus' } } },
      ],
    }),
  })
  await $.session.start(START)
  // The start hook does not wait on the network.
  await clock.settle()

  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'Fable ' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '3%' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '100%' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '23%' })).toBeUndefined()
  expect(fetches).toEqual(['https://api.anthropic.com/api/oauth/usage'])
})

test('a non-interactive session starts no timer, runs no git, fetches nothing and draws nothing', { options: { per_model_limits: true } }, async ($, on) => {
  const runs: string[][] = []
  const fetches: string[] = []
  const asked: string[] = []
  stub(on, { authorized: true, runs, fetches, timers: asked })
  await $.session.start({ ...START, isInteractive: false })
  await $.turn.start({ text: 'go', turnId: 't' })
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' })
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(ownPart(await ui.drawn())).toBeUndefined()
  expect(asked).toEqual([])
  expect(runs.filter(a => a[0] === 'git')).toEqual([])
  expect(fetches).toEqual([])
})

test('git-touching tool calls return without waiting on git, and a burst runs it once', async ($, on) => {
  const runs: string[][] = []
  const clock = stub(on, { runs })
  await $.session.start(START)
  await clock.settle()
  const before = runs.length
  await $.tool.call({ tool: 'Bash', command: 'touch a' })
  await $.tool.call({ tool: 'Bash', command: 'touch b' })
  await $.tool.call({ tool: 'Bash', command: 'touch c' })
  expect(runs.length).toBe(before)
  await clock.advance(1)
  await clock.settle()
  const after = runs.slice(before)
  expect(after).toEqual([['git', '--no-optional-locks', 'status', '--porcelain=v2', '--branch']])
})

const TURN = { answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as const

test('a subagent’s turn end runs git in the main session’s cwd, with a timeout', async ($, on) => {
  const runs: string[][] = []
  const inits: StubOptions['inits'] = []
  const o: StubOptions = { runs, inits }
  const clock = stub(on, o)
  await $.session.start(START)
  await clock.settle()
  const before = runs.length
  // What `$.session.cwd()` answers inside the subagent's hook, and on its timer.
  o.cwd = '/home/u/proj/.claude/worktrees/agent-1'
  await $.turn.complete({ ...TURN, agentId: 'sub-1' })
  await clock.advance(1)
  await clock.settle()
  expect(runs.slice(before)).toEqual([['git', '--no-optional-locks', 'status', '--porcelain=v2', '--branch']])
  expect(inits.slice(before)).toEqual([{ cwd: '/home/u/proj', timeoutMs: 10_000 }])
})

test('a spawn heard in a subagent’s context keeps the main model and cwd on the band', async ($, on) => {
  const o: StubOptions = {}
  const clock = stub(on, o)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  await $.session.start(START)
  await clock.settle()
  // What the spawning subagent's own context would answer.
  o.cwd = '/home/u/proj/.claude/worktrees/agent-1'
  o.model = 'claude-haiku-4-5'
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: '~/proj' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Haiku/ })).toBeUndefined()
})

test('a worktree move on the main thread is where a later subagent turn end runs git', async ($, on) => {
  const inits: StubOptions['inits'] = []
  const o: StubOptions = { inits }
  const clock = stub(on, o)
  on('tool.call', { tool: 'EnterWorktree' }, () => ({ result: {} as never }))
  await $.session.start(START)
  await clock.settle()
  o.cwd = '/home/u/proj/.claude/worktrees/wt'
  await $.tool.call({ tool: 'EnterWorktree' } as never)
  o.cwd = '/home/u/proj/.claude/worktrees/agent-1'
  await $.turn.complete({ ...TURN, agentId: 'sub-1' })
  await clock.advance(1)
  await clock.settle()
  await clock.advance(1)
  await clock.settle()
  expect(inits.at(-1)).toEqual({ cwd: '/home/u/proj/.claude/worktrees/wt', timeoutMs: 10_000 })
})

test('after a reset of every state value, with no session.start, the band pulls git in the session’s cwd', async ($, on) => {
  // Each test starts with every `$.state` value at its default, as /clear, /resume and /branch leave them.
  const inits: StubOptions['inits'] = []
  const clock = stub(on, { inits })
  await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  await clock.advance(10)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'main ↑2' })).toBeDefined()
  expect(inits).toEqual([{ cwd: '/home/u/proj', timeoutMs: 10_000 }])
})

test('a turn end returns without waiting on git, and still records its context point', async ($, on) => {
  const inits: StubOptions['inits'] = []
  const o: StubOptions = { inits }
  const clock = stub(on, o)
  await $.session.start(START)
  await clock.settle()
  o.isGitHanging = true
  const before = inits.length
  // A git run awaited here would hold these past the test's timeout.
  await $.turn.complete(TURN)
  await $.turn.complete({ ...TURN, agentId: 'sub-1' })
  expect(inits.length).toBe(before)
  // The two share one scheduled run, which starts on the clock and hangs there, holding no hook.
  await clock.advance(1)
  await clock.settle()
  expect(inits.length).toBe(before + 1)
  // A run that never settles releases the scheduler after the git timeout and a margin,
  // and the turn end queued behind it runs then.
  o.isGitHanging = false
  await clock.advance(14_999)
  await clock.settle()
  expect(inits.length).toBe(before + 1)
  await clock.advance(1)
  await clock.advance(1)
  await clock.settle()
  expect(inits.length).toBe(before + 2)
  // Mounted last: the band's own first draw pulls git too.
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: ' (84.00k)' })).toBeDefined()
})

test('per-model limits are cached per CLAUDE_CONFIG_DIR, and a logout drops its own', { options: { per_model_limits: true } }, async ($, on) => {
  const fetches: string[] = []
  // The legacy unkeyed entry, shared by every login, goes at start.
  const store = new Map<string, unknown>([['weekly', { at: 0, data: { models: [] } }]])
  const env: Record<string, string> = { HOME: '/home/u', CLAUDE_CONFIG_DIR: '/home/u/.claude-work' }
  const usageBody = JSON.stringify({ limits: [{ kind: 'weekly_scoped', group: 'weekly', percent: 3, scope: { model: { display_name: 'Fable' } } }] })
  const clock = stub(on, { authorized: true, fetches, store, env, usageBody })
  on('session.end', () => ({ sessionId: 'sid-1' }))
  await $.session.start(START)
  await clock.settle()
  expect(fetches).toHaveLength(1)
  expect([...store.keys()]).toEqual(['weekly:/home/u/.claude-work'])

  // Another account's session within the TTL fetches its own figures instead of reading these.
  env.CLAUDE_CONFIG_DIR = '/home/u/.claude-personal'
  await $.session.start(START)
  await clock.settle()
  expect(fetches).toHaveLength(2)
  // Unset is `<home>/.claude`, its own key.
  delete env.CLAUDE_CONFIG_DIR
  await $.session.start(START)
  await clock.settle()
  expect(fetches).toHaveLength(3)
  expect([...store.keys()].sort()).toEqual(['weekly:/home/u/.claude', 'weekly:/home/u/.claude-personal', 'weekly:/home/u/.claude-work'])
  // The same dir within the TTL reads its cache.
  env.CLAUDE_CONFIG_DIR = '/home/u/.claude-work'
  await $.session.start(START)
  await clock.settle()
  expect(fetches).toHaveLength(3)

  env.CLAUDE_CONFIG_DIR = '/home/u/.claude-personal'
  expect(await (await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })).find({ type: 'Text', text: 'Fable ' })).toBeDefined()
  await $.session.end({ reason: 'logout', sessionId: 'sid-1', resume: {} as never })
  expect([...store.keys()].sort()).toEqual(['weekly:/home/u/.claude', 'weekly:/home/u/.claude-work'])
  // The band drops the logged-out account's rows too.
  expect(await (await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })).find({ type: 'Text', text: 'Fable ' })).toBeUndefined()

  // A Windows home with no CLAUDE_CONFIG_DIR keys by `<home>/.claude`, its drive letter folded.
  for (const k of Object.keys(env)) delete env[k]
  env.USERPROFILE = 'C:\\Users\\u'
  await $.session.start(START)
  await clock.settle()
  expect(store.has('weekly:c:/Users/u/.claude')).toBe(true)
})

test('a Korean language setting still yields English band labels and toasts', async ($, on) => {
  const toasts: string[] = []
  stub(on, { language: 'ko' })
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'Context ' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Session ' })).toBeDefined()
  await $.session.measure({
    context: { tokens: 170_000, window: 200_000, percent: 85 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 82, resetsAt: RESET },
      { kind: 'spend_limit', percentUsed: 90 },
    ],
    changed: ['rateLimits', 'context'],
  })
  expect(toasts).toEqual(['5h 82% used (resets in 2h 10m)', 'spend 90% used', 'ctx 85% used'])
})

test('a measurement past 80% toasts once', async ($, on) => {
  const toasts: string[] = []
  stub(on)
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await $.session.start(START)

  const measure = (percent: number) =>
    $.session.measure({
      context: { tokens: 84_000, window: 200_000, percent: 42 },
      rateLimits: [{ kind: 'five_hour', percentUsed: percent, resetsAt: RESET }],
      cost: { usd: 1.5 },
      changed: ['rateLimits'],
    })
  await measure(82)
  await measure(83)
  // A dip under 95 but not under 80 does not re-arm the 80 toast.
  await measure(79.5 + 0.5)
  expect(toasts).toEqual(['5h 82% used (resets in 2h 10m)'])
})

test('a failed pull at start still arms the minute timer', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/home/u' })
  mock.store(on)
  let failing = true
  let pulled = 0
  on('session.usage', () => {
    if (failing) throw new Error('usage unavailable')
    pulled++
    return { value: { startedAt: 0, context: { tokens: 1000, window: 200_000, percent: 1 }, rateLimits: [] } }
  })
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.cwd', () => ({ value: '/home/u' }))
  on('session.id', () => ({ value: 'sid-1' }))
  on('session.authorize', () => ({ value: null }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('command.register', () => ({ value: { command: 'state' } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  await $.session.start(START)
  failing = false
  // The start retries cover the first ten seconds; the minute tick pulls after that.
  await clock.advance(30_000)
  const before = pulled
  await clock.advance(60_000)
  expect(pulled).toBeGreaterThan(before)
})

test('a /clear drops the old conversation from the band', async ($, on) => {
  stub(on)
  on('session.end', () => ({ sessionId: 'sid-1' }))
  await $.session.start(START)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.session.end({ reason: 'clear', sessionId: 'sid-1', resume: {} as never })
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: '×1' })).toBeUndefined()
})

test('after a /clear the band pulls git for the new session itself, with no turn and no session.start', async ($, on) => {
  const o: StubOptions = {}
  const clock = stub(on, o)
  on('session.end', () => ({ sessionId: 'sid-1' }))
  await $.session.start(START)
  let ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'main ↑2' })).toBeDefined()

  o.sessionId = 'sid-2'
  o.gitStdout = '# branch.head feat\n'
  await $.session.end({ reason: 'clear', sessionId: 'sid-1', resume: {} as never })
  await clock.advance(10)
  await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  await clock.advance(10)
  ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'feat' })).toBeDefined()
})

test('the band starts shown and expanded; /state hides all of it, then shows it again', async ($, on) => {
  stub(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ key: 'copy-id' })).toBeDefined()
  expect(await $.command.run({ command: 'state', args: '', origin: { kind: 'composer' }, presentation: {} as never })).toMatchObject({ text: 'State band hidden.' })
  const hidden = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await hidden.find({ type: 'Button' })).toBeUndefined()
  expect(await hidden.find({ type: 'Text', text: /\S/ })).toBeUndefined()
  expect(await $.command.run({ command: 'state', args: '', origin: { kind: 'composer' }, presentation: {} as never })).toMatchObject({ text: 'State band shown.' })
  const shown = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await shown.find({ key: 'copy-id' })).toBeDefined()
})

test('pressing the rule’s title folds the band to its rule, and again brings every row back', async ($, on) => {
  stub(on)
  await $.session.start(START)
  const mount = () => $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  let ui = await mount()
  await ui.press({ key: 'fold' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: ` ${'─'.repeat(120 - 9)}` })).toBeDefined()
  expect((await ui.findAll({ type: 'Button' })).map(b => b.props.label)).toEqual(['state'])
  expect(await ui.find({ type: 'Text', text: 'Context ' })).toBeUndefined()
  await ui.press({ key: 'fold' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: 'Context ' })).toBeDefined()
})

test('the tools line starts as one row with the hidden count; [+] shows every tool', async ($, on) => {
  stub(on)
  const names = ['Bash', 'Read', 'Grep', 'Glob', 'Edit', 'Write', 'WebFetch', 'WebSearch'] as const
  on('tool.call', { tool: /^(Read|Grep|Glob|Edit|Write|WebFetch|WebSearch)$/ }, () => ({ result: {} as never }))
  await $.session.start(START)
  for (const [i, tool] of names.entries()) for (let n = 0; n <= names.length - i; n++) await $.tool.call({ tool, command: 'ls' } as never)
  const mount = () => $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: 60 } })
  let ui = await mount()
  const toolsRow = async () => {
    const toggle = await ui.find({ key: 'toggle' })
    const rows = (ownPart(await ui.drawn())?.children?.[1] as Node | undefined)?.children ?? []
    return { toggle, text: textOf(rows.find(r => textOf(r).startsWith('[')) ) }
  }
  let row = await toolsRow()
  expect(row.toggle?.props.label).toBe('[+]')
  // The indent, the toggle and the tally fit one 60-column row; the rest is counted, not drawn.
  expect(2 + cells(row.text)).toBeLessThanOrEqual(60)
  expect(row.text.startsWith('[+] ✓ Bash ×9 | ✓ Read ×8')).toBe(true)
  expect(row.text).toMatch(/ \+\d+$/)
  expect(row.text).not.toContain('WebSearch')
  await ui.press({ key: 'toggle' })
  ui = await mount()
  row = await toolsRow()
  expect(row.toggle?.props.label).toBe('[-]')
  for (const name of names) expect(row.text).toContain(name)
  expect(row.text).not.toMatch(/ \+\d+$/)
})

test('pressing the session id copies it to the clipboard', async ($, on) => {
  stub(on)
  const copied: string[] = []
  on('ui.copy', async ($, e) => {
    copied.push(e.text)
    return { value: { isCopied: true as const } }
  })
  await $.session.start(START)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect((await ui.find({ key: 'toggle' }))?.props.label).toBe('[+]')
  await ui.press({ key: 'copy-id' })
  expect(copied).toEqual(['sid-1'])
})

test('pressing the cwd copies its full path, not the shortened label', async ($, on) => {
  stub(on)
  const copied: string[] = []
  on('ui.copy', async ($, e) => {
    copied.push(e.text)
    return { value: { isCopied: true as const } }
  })
  await $.session.start(START)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  await ui.press({ key: 'copy-cwd' })
  expect(copied).toEqual([START.cwd])
})

const NARROW = { ...BAND, props: { ...BAND.props, bodyColumns: 80 } } as const
const SID = '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d'
const ARN = 'arn:aws:bedrock:us-east-2:123456789012:application-inference-profile/opus-prod'

// The test kit lays nothing out, so shrinking is checked by its parts: what cannot give way
// (the indent, every flexShrink-0 part and the git status at the right end) fits the row, and
// what can truncates. The id ends the usage row under it.
const topLine = async (ui: { drawn: () => Promise<unknown> }) => {
  const rows = ownPart(await ui.drawn())?.children?.[1]
  const kids = (isNode(rows) ? rows.children : undefined) ?? []
  const line = kids[0] as Node | undefined
  const [parts, right] = (line?.children ?? []) as Node[]
  const [, id] = ((kids[1] as Node | undefined)?.children ?? []) as Node[]
  const pieces = (parts?.children ?? []) as Node[]
  const fixed = pieces.filter(p => p.props?.flexShrink === 0)
  const shrinking = pieces.filter(p => typeof p.props?.flexShrink === 'number' && p.props.flexShrink > 0)
  // The indent, every part, and the status with its gap: the row's whole width.
  const lineCells = 2 + cells(textOf(parts)) + cells(textOf(right)) + (right === undefined ? 0 : 1)
  const fixedCells = 2 + fixed.reduce((n, p) => n + cells(textOf(p)), 0) + cells(textOf(right)) + (right === undefined ? 0 : 1)
  return { fixedCells, shrinking, id, lineCells, pieces, right }
}

for (const model of ['claude-opus-5-5', ARN]) {
  test(`at 80 columns the top line shows an 8-character id and fits, model ${model === ARN ? 'an ARN' : 'known'}`, async ($, on) => {
    stub(on, { model, sessionId: SID })
    const copied: string[] = []
    on('ui.copy', async ($, e) => {
      copied.push(e.text)
      return { value: { isCopied: true as const } }
    })
    on('ui.toast', () => ({ value: undefined }))
    await $.session.start(START)
    const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...NARROW })
    expect(await ui.find({ type: 'Text', text: SID.slice(0, 8) })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: SID })).toBeUndefined()
    await ui.press({ key: 'copy-id' })
    expect(copied).toEqual([SID])

    const { fixedCells, shrinking, lineCells } = await topLine(ui)
    expect(fixedCells).toBeLessThanOrEqual(80)
    expect(lineCells).toBeLessThanOrEqual(80)
    // Model, cwd and branch, each one truncating Text in a shrinking Box. An id the band
    // cannot parse (`Arn:aws:...`, first letter raised) is cut; the short cwd and branch are not.
    const [modelText = '', ...rest] = shrinking.map(p => textOf(p))
    expect(rest).toEqual(['~/proj', 'main ↑2'])
    if (model === ARN) {
      expect(modelText.startsWith('Arn:aws:bedrock:')).toBe(true)
      expect(modelText.endsWith('…')).toBe(true)
    } else expect(modelText).toBe('Opus 5.5')
    const wraps = shrinking.map(p => {
      const kid = p.children?.[0]
      const text = isNode(kid) && kid.type === 'Button' ? kid.children?.[0] : kid
      return isNode(text) ? text.props?.wrap : undefined
    })
    expect(wraps).toEqual(['truncate-end', 'truncate-start', 'truncate-end'])
    expect(shrinking.map(p => p.props?.flexShrink)).toEqual([1, 2, 1])
  })
}

// A deep worktree whose branch repeats its name: the cwd wrapped to a second row inside its
// copy button. The branch has the git row to itself.
const LONG_CWD = '/home/u/proj/.claude/worktrees/handoff-close-sandbox-cards'
const LONG_BRANCH = '# branch.head worktree-handoff-close-sandbox-cards\n'
for (const columns of [120, 100, 80, 60, 44]) {
  test(`at ${columns} columns a long cwd and branch keep the top line to one row`, async ($, on) => {
    stub(on, { cwd: LONG_CWD, gitStdout: LONG_BRANCH, sessionId: SID })
    await $.session.start(START)
    const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: columns } })
    const { lineCells, shrinking, pieces, right } = await topLine(ui)
    expect(lineCells).toBeLessThanOrEqual(columns)
    expect(textOf(pieces[0]).startsWith('Context 42%')).toBe(true)
    const texts = shrinking.map(p => textOf(p))
    // Whatever shows of the cwd is its tail, of the model its head.
    for (const t of texts) expect(t.length).toBeGreaterThanOrEqual(4)
    const cwd = texts.find(t => t.endsWith('cards') || t.startsWith('…/'))
    if (cwd !== undefined) expect('…/worktrees/handoff-close-sandbox-cards'.endsWith(cwd.replace(/^…/, ''))).toBe(true)
    // The branch shows its head; the cwd gives way before it.
    const branch = texts.find(t => t.startsWith('worktree-'))
    expect(branch).toBeDefined()
    if (columns >= 120) expect(texts).toEqual(['Opus 5.5', '…/worktrees/handoff-close-sandbox-cards', 'worktree-handoff-close-sandbox-cards'])
    else if (columns >= 100) expect(texts[0]).toBe('Opus 5.5')
    if (cwd !== undefined && branch !== undefined) expect(cells(branch)).toBeGreaterThanOrEqual(Math.min(cells(cwd), cells('worktree-handoff-close-sandbox-cards')))
    // `clean` ends the line.
    expect(textOf(right)).toBe('clean')
  })
}

const BUSY_BRANCH =
  '# branch.oid 1234567890abcdef\n# branch.head feature/JIRA-1234-very-long-branch-name-here\n' +
  '1 .M N... 100644 100644 100644 a b f.ts\n'.repeat(9) +
  '? new.ts\n'.repeat(3)

// The breakdown is spelled out while it fits, abbreviated next, and dropped before the cwd
// or the branch is cut; the count stays at every width.
for (const [columns, status] of [
  [120, '12 files  modified 9 · new 3'],
  [110, '12 files  M9 ?3'],
  [100, '12 files'],
  [60, '12 files'],
  [24, '12 files'],
] as const) {
  test(`at ${columns} columns the status reads ${status}`, async ($, on) => {
    stub(on, { gitStdout: BUSY_BRANCH })
    await $.session.start(START)
    const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: columns } })
    const { lineCells, right, shrinking } = await topLine(ui)
    expect(textOf(right)).toBe(status)
    if (columns >= 44) expect(lineCells).toBeLessThanOrEqual(columns)
    if (columns >= 100) expect(shrinking.map(textOf)).toContain('feature/JIRA-1234-very-long-branch-name-here')
  })
}

test('at 100 columns and up the whole id shows', async ($, on) => {
  stub(on, { sessionId: SID })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: 100 } })
  expect(await ui.find({ type: 'Text', text: SID })).toBeDefined()
})

test('a subagent’s tally effort is its first request’s, never its definition file’s', async ($, on) => {
  // explorer.md pins `effort: high`; the request carries the per-call `low`.
  stub(on, { files: { '/home/u/.claude/agents/explorer.md': '---\nname: explorer\neffort: high\n---\nbody\n' } })
  stepStub(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `a${++n}` }))
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  // Before a request the spawn counts with no effort.
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5 x1)')
  await agentStep($, 'a1', 'low')
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5:low x1)')
  // Later requests and the main loop's leave the count alone.
  await agentStep($, 'a1', 'max')
  const stream = $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-5', effort: 'xhigh', messageCount: 1 })
  for await (const _ of stream) {
    // drain
  }
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5:low x1)')
  // A request for an agent never spawned here counts nothing.
  await agentStep($, 'zz', 'high')
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5:low x1)')
})

test('a plugin agent counts under the model that answered its first request; a placeholder or no usage keeps the spawn’s', async ($, on) => {
  stub(on)
  let answered: string | null | undefined = 'claude-opus-5-5'
  on('turn.step', async function* ($, e) {
    const usage =
      answered === null ? null : { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: answered ?? e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage } as never
  })
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `a${++n}` }))
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'my-plugin:reviewer' } as never)
  await agentStep($, 'a1', 'xhigh')
  answered = '<synthetic>'
  await $.agent.spawn({ prompt: 'p', subagentType: 'my-plugin:reviewer' } as never)
  await agentStep($, 'a2', 'xhigh')
  answered = null
  await $.agent.spawn({ prompt: 'p', subagentType: 'my-plugin:reviewer' } as never)
  await agentStep($, 'a3', 'xhigh')
  expect(await agentsLine($)).toBe('my-plugin:reviewer (Sonnet 5.5:xhigh x2, Opus 5.5:xhigh x1)')
})

// A subagent spawns as a1, a2, ... on Sonnet 5.5; `fail` makes the next request throw.
const tallyStub = (on: On, o: { fail?: boolean; isStreamed?: boolean } = {}) => {
  stub(on)
  on('session.end', () => ({ sessionId: 'sid-1' }))
  on('turn.step', async function* ($, e) {
    if (o.isStreamed === true) yield { kind: 'text', index: 0, text: 'ok' }
    if (o.fail === true) {
      o.fail = false
      throw new Error('overloaded')
    }
    const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage } as never
  })
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `a${++n}` }))
}

const openStep = ($: Kit, agentId: string, effort: string) =>
  $.turn.step({ turnId: 't', index: 0, model: 'claude-sonnet-5-5', messageCount: 1, agentId, effort } as never)

test('a first request that throws leaves the spawn waiting; the next one records its effort', async ($, on) => {
  const o = { fail: true }
  tallyStub(on, o)
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  await expect(agentStep($, 'a1', 'high')).rejects.toThrow()
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5 x1)')
  await agentStep($, 'a1', 'low')
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5:low x1)')
})

test('a first request whose reader lets go of the stream leaves the spawn waiting', async ($, on) => {
  tallyStub(on, { isStreamed: true })
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  const stream = openStep($, 'a1', 'high')
  expect((await stream.next()).done).toBe(false)
  await stream.return(undefined as never)
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5 x1)')
  await agentStep($, 'a1', 'low')
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5:low x1)')
})

for (const reason of ['clear', 'resume'] as const) {
  test(`after a ${reason}, an older agent’s first request moves no count of the new tally`, async ($, on) => {
    tallyStub(on)
    await $.session.start(START)
    await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
    await $.session.end({ reason, sessionId: 'sid-1', resume: {} as never })
    await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
    await agentStep($, 'a1', 'low')
    // The engine empties every `$.state` value, the tally too, on /resume and /branch; the
    // test kit does not, so a1's count stays here, unmoved. Either way no `low` appears.
    const before = reason === 'clear' ? 'explorer (Sonnet 5.5 x1)' : 'explorer (Sonnet 5.5 x2)'
    expect(await agentsLine($)).toBe(before)
    await agentStep($, 'a2', 'high')
    expect(await agentsLine($)).toBe(reason === 'clear' ? 'explorer (Sonnet 5.5:high x1)' : 'explorer (Sonnet 5.5 x1, high x1)')
  })
}

test('a request under way across a /clear moves no count of the new tally', async ($, on) => {
  tallyStub(on, { isStreamed: true })
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  const stream = openStep($, 'a1', 'low')
  expect((await stream.next()).done).toBe(false)
  await $.session.end({ reason: 'clear', sessionId: 'sid-1', resume: {} as never })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer' } as never)
  while ((await stream.next()).done !== true) {
    // drain
  }
  expect(await agentsLine($)).toBe('explorer (Sonnet 5.5 x1)')
})

test('the main loop effort comes from the model request', async ($, on) => {
  stub(on)
  on('turn.step', async function* ($, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: null }
  })
  await $.session.start(START)
  const stream = $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-5', effort: 'xhigh', messageCount: 1 })
  for await (const _ of stream) {
    // drain
  }
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  // Joined to the model as the agents line joins a subagent's: `Opus 5.5:xhigh`.
  expect(await ui.find({ type: 'Text', text: 'Opus 5.5:xhigh' })).toBeDefined()})

test('advisor calls tally like a tool and toast, naming no model', async ($, on) => {
  const toasts: string[] = []
  const timeouts: (number | undefined)[] = []
  stub(on)
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    timeouts.push(e.timeoutMs)
    return { value: undefined }
  })
  on('turn.step', async function* ($, e) {
    return {
      turnId: e.turnId,
      index: e.index,
      answer: '',
      toolUses: [],
      serverToolUses: [{ id: 's1', name: 'advisor', input: {}, startedAt: 1000, endedAt: 9200 }],
      stopReason: 'end_turn' as const,
      usage: null,
    }
  })
  await $.session.start(START)
  for (const agentId of [undefined, 'a1']) {
    for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...(agentId ? { agentId } : {}) })) {
      // drain
    }
  }
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'advisor ' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '×1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: ' +1 sub' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /fable/i })).toBeUndefined()
  // Stamped with the call's local time, held for the engine's 60 s cap rather than the default 4 s.
  expect(toasts).toHaveLength(2)
  expect(toasts[0]).toMatch(/^advisor consulted · 8\.2s · \d\d:\d\d$/)
  expect(toasts[1]).toMatch(/^advisor consulted \(subagent\) · 8\.2s · \d\d:\d\d$/)
  expect(timeouts).toEqual([60_000, 60_000])
  // The toast is the only notice: the band draws no row to press.
  expect(await ui.find({ key: 'ack-advisor' })).toBeUndefined()
})

test('a live advisor call takes the tool row, its mark blinking', async ($, on) => {
  const clock = stub(on)
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  on('turn.step', async function* ($, e) {
    await held
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: null }
  })
  await $.session.start(START)
  const row = (agentId: string | undefined, uuid: string, block: { type: string } & Record<string, unknown>) =>
    $.session.append({
      door: 'response',
      origin: { kind: 'model', model: 'claude-opus-5-5' },
      uuid,
      ...(agentId !== undefined ? { agentId } : {}),
      message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text: 'x' }, block] },
    })
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  // A Text with this text and color, or undefined.
  const colored = async (text: string, color: string) => {
    return (await ui.findAll({ type: 'Text', text })).find(n => n.props.color === color)
  }
  const dot = () => colored('  ◐ ', 'yellow')
  const gap = () => colored('    ', 'yellow')
  const label = () => colored('advisor', 'cyan')
  expect(await dot()).toBeUndefined()
  expect(await label()).toBeUndefined()

  await row(undefined, 'r1', { type: 'server_tool_use', id: 's1', name: 'advisor', input: {} })
  expect(await dot()).toBeDefined()
  expect(await label()).toBeDefined()
  // It blinks: off, then on again, holding its cells.
  await clock.advance(500)
  expect(await dot()).toBeUndefined()
  expect(await gap()).toBeDefined()
  await clock.advance(500)
  expect(await dot()).toBeDefined()

  // Another call's result, or another server tool, leaves it.
  await row(undefined, 'r2', { type: 'advisor_tool_result', tool_use_id: 's0', content: {} })
  await row(undefined, 'r3', { type: 'server_tool_use', id: 'w1', name: 'web_search', input: {} })
  expect(await dot()).toBeDefined()
  await row(undefined, 'r4', { type: 'advisor_tool_result', tool_use_id: 's1', content: {} })
  expect(await dot()).toBeUndefined()
  expect(await gap()).toBeUndefined()
  await clock.advance(1500)
  expect(await dot()).toBeUndefined()

  // A step that ends with no result row clears its loop's call.
  await row('a1', 'r5', { type: 'server_tool_use', id: 's2', name: 'advisor', input: {} })
  expect(await dot()).toBeDefined()
  const drain = (async () => {
    for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'a1' })) {
      // drain
    }
  })()
  release()
  await drain
  expect(await dot()).toBeUndefined()
})

test('the cwd shows at most its last two segments', async ($, on) => {
  stub(on, { cwd: '/home/u/dir/sandbox/app/.claude/worktrees/feature-x' })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: '…/worktrees/feature-x' })).toBeDefined()
})

test('▲ sums the latest user turn’s main-loop requests, cache reads and subagents left out', async ($, on) => {
  stub(on)
  on('turn.step', async function* ($, e) {
    return {
      turnId: e.turnId,
      index: e.index,
      answer: '',
      toolUses: [],
      stopReason: 'end_turn' as const,
      usage: { model: 'claude-opus-5-5', input_tokens: 1_000, cache_creation_input_tokens: 10_000, cache_read_input_tokens: 90_000, output_tokens: 110 },
    }
  })
  const step = async (turnId: string, index: number, agentId?: string) => {
    for await (const _ of $.turn.step({ turnId, index, model: 'claude-opus-5-5', messageCount: 1, ...(agentId ? { agentId } : {}) })) {
      // drain
    }
  }
  await $.session.start(START)
  // An earlier turn's figure does not carry into the next.
  await $.turn.start({ text: 'first', turnId: 't1' })
  await step('t1', 0)
  await $.turn.start({ text: 'second', turnId: 't2' })
  await step('t2', 0)
  await step('t2', 1)
  // A subagent's own turn starting does not reset the user turn's figure.
  await $.turn.start({ text: 'sub', turnId: 't3', agentId: 'a1' } as never)
  await step('t2', 0, 'a1')
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: ' ▲+22.22k' })).toBeDefined()
})

test('rate-limit failures, compactions and warm model switches toast', async ($, on) => {
  const toasts: string[] = []
  stub(on)
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('classic.StopFailure', () => ({}))
  on('classic.PostModelSwitch', () => ({}))
  const kept = [{ role: 'user' as const, text: 'summary', toolUses: [] }]
  on('session.compact', () => ({ messages: kept, tokensBefore: 150_000, tokensAfter: 30_000 }))
  await $.session.start(START)

  await $.classic.StopFailure({ error: 'rate_limit' })
  await $.session.compact({ trigger: 'auto', messages: kept })
  await $.classic.PostModelSwitch({
    from_model: 'claude-opus-5-5',
    to_model: 'claude-sonnet-5-5',
    requested_model: 'sonnet',
    source: 'command',
    context_tokens: 84_000,
    prompt_cache_warm: true,
    cache_ttl: '1h',
    estimated_cache_write_usd: 0.42,
  } as never)

  expect(toasts).toContain('Request failed: usage limit reached')
  expect(toasts).toContain('Context compacted: 150.0k → 30.0k')
  expect(toasts).toContain('Model switched Opus 5.5 → Sonnet 5.5: cache rewrite about $0.42')
})

test('an idle band keeps the running-call row as one blank line, so its height never changes as calls start and finish', async ($, on) => {
  stub(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'state', surface: 'terminal', ...BAND })
  expect(await ui.find({ key: 'copy-id' })).toBeDefined()
  // `text` matches a part of a node's text: the blank row is the one Text that is a space and nothing else.
  expect((await ui.findAll({ type: 'Text' })).filter(n => (n as { text?: string }).text === ' ')).toHaveLength(1)
})
