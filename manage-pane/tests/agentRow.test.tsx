import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import type { PaneAgent } from '../types'
import { agentColor, costLabel, nestOf, type RowAgent, rowParts, rowWords } from '../hooks/agentRow'
import { cells, EN } from '../hooks/strings'
import { returned } from '../hooks/agents'
import { paneRows } from './cardFixture'
import { agentStub, type Fire, HOME, spawn, START } from './helpers'

const X: RowAgent = {
  type: 'reviewer',
  label: 'Review the parser',
  status: 'running',
  startTime: 0,
  model: 'claude-opus-5-6',
  lastRequest: { effort: 'high' },
  contextWindowSize: 200_000,
  cwd: '/r/app',
  tokenCount: 46_000,
  cost: { usd: 0.41 },
}
const A: PaneAgent = {
  type: 'reviewer',
  model: 'claude-opus-5-6',
  effort: 'high',
  description: 'Review the parser',
  taskId: '3',
  isRunning: true,
  startedAt: 0,
  calls: 32,
  recent: [{ seq: 32, tool: 'Read', target: 'pane.tsx', isCalling: true, startedAt: 126_000 }],
}
const NOW = 134_000
type Over = { indent?: number; below?: number; now?: number; nameRoom?: number }
const parts = (columns: number, x: Partial<RowAgent> = {}, a: Partial<PaneAgent> | null = {}, o: Over = {}) =>
  rowParts(EN, { ...X, ...x }, a === null ? undefined : { ...A, ...a }, { now: NOW, columns, color: 'red', ...o })
const row = (...of: Parameters<typeof parts>) => parts(...of)?.map(p => p.text).join('')
// The row with its shared-out gaps closed up.
const tight = (s: string | undefined) => (s ?? '').replace(/ {2,}/g, ' ').trimEnd()
const at = (s: string | undefined, part: string) => cells((s ?? '').slice(0, (s ?? '').indexOf(part)))

test('a row says its name, its words, the figures, the clock and the call; a narrower one leaves out the cost, the calls, the directory, the model, the context', () => {
  expect(tight(row(160))).toBe('reviewer #3 Review the parser · app · Opus 5.6:high · ctx 23% (46.0k) · 32 calls · $0.41 · 2m 14s · ▸ Read pane.tsx 8s')
  const has = (columns: number) => (parts(columns) === undefined ? 'none' : ['app', 'Opus', 'ctx', 'calls', '$', '▸'].filter(s => row(columns)!.includes(s)).join(' '))
  const widest = (want: string) => Array.from({ length: 200 }, (_, i) => 200 - i).find(c => has(c) === want)
  const steps = ['app Opus ctx calls $ ▸', 'app Opus ctx calls ▸', 'app Opus ctx ▸', 'Opus ctx ▸', 'ctx ▸', '▸', 'none'].map(widest)
  expect(steps.every(c => c !== undefined)).toBe(true)
  expect([...steps].sort((a, b) => b! - a!)).toEqual(steps)
  // One that no longer runs is Claude Code's.
  for (const status of ['waiting', 'idle', 'completed', 'failed', 'killed']) expect(parts(160, { status })).toBeUndefined()
})

test('whatever its parts say a row is exactly as wide as its columns, a nested one less its indent, and the call’s time is never cut', () => {
  const long = { label: '가'.repeat(60), model: 'some-gateway/model-with-a-long-name', cost: { usd: 12_345, hasUnknownPrice: true as const }, tokenCount: 123_456_789, startTime: -999_000_000 }
  const busy = { calls: 123_456, recent: [{ seq: 1, tool: 'Bash', target: '나'.repeat(80), isCalling: true, startedAt: 74_000 }] }
  for (let columns = 90; columns <= 260; columns++) {
    for (const s of [row(columns), row(columns, long, busy), row(columns, long, busy, { below: 3 }), row(columns, {}, null)]) expect(cells(s!)).toBe(columns)
    expect(cells(row(columns, long, busy, { indent: 4 })!)).toBe(columns - 4)
    expect(row(columns, long, busy)).toMatch(/ 1m00s *$/)
  }
})

test('each part keeps its column, the task’s number too, whatever the rows’ names, words, figures, calls or depths say; a gap is five cells at most', () => {
  const last = A.recent[0]!
  const nameRoom = 22
  for (const columns of [110, 130, 150, 160, 200, 240]) {
    const want = row(columns, {}, {}, { nameRoom })
    const same = (x: Partial<RowAgent>, a: Partial<PaneAgent> = {}, o: Over = {}, marks = ['#3', 'ctx', '$', '▸']) => {
      const got = row(columns, x, a, { nameRoom, ...o })
      expect(cells(got!)).toBe(columns - (o.indent ?? 0))
      for (const m of marks.filter(m => want!.includes(m))) expect(at(got, m) + (o.indent ?? 0)).toBe(at(want, m))
    }
    same({ type: 'locator' })
    same({ type: 'general-purpose' }, {}, { below: 1 })
    same({ type: 'general-purpose' }, {}, { indent: 2 })
    same({ label: '슬롭 감사 진행 상황 확인 중' })
    same({ label: '🟢 ⏳ done' })
    same({ label: 'x'.repeat(90) })
    for (const cwd of [undefined, '/r/.claude/worktrees/a-worktree-with-a-long-name']) same({ cwd })
    same({ model: 'vendor/some-long-gateway-model-name-v2' })
    same({ model: 'claude-sonnet-5-6', lastRequest: { effort: 'medium' }, tokenCount: 18_000, cost: { usd: 200 } }, { calls: 1_400 })
    same({ cost: { usd: 12.34, hasUnknownPrice: true } }, {}, {}, ['#3', 'ctx', '▸'])
    same({}, { recent: [{ ...last, tool: 'Bash', target: 'x'.repeat(190), startedAt: 0 }] })
    // A figure not known yet leaves its column blank.
    same({ lastRequest: undefined, model: undefined }, { calls: 0, model: '', effort: undefined })
  }
  // A name longer than any column gives is cut, its count of agents kept.
  expect(row(200, { type: 'pr-review-toolkit:code-reviewer' }, {}, { below: 2 })).toMatch(/^pr-review-toolkit:… \(\+2\) {2}#3 /)
  for (const columns of [160, 200, 260]) expect(/ +· +(?=▸)/.exec(row(columns, { cost: { usd: 1234.5 } })!)![0].length).toBeLessThanOrEqual(5 + 2)
  // What the gaps leave goes to the call.
  const long = { recent: [{ ...last, target: 'x'.repeat(190) }] }
  expect(row(240, {}, long)!.match(/x{2,}/)![0].length).toBeGreaterThan(row(160, {}, long)!.match(/x{2,}/)![0].length)
})

test('each part shows only where it is known', () => {
  expect(tight(row(160, {}, { recent: [{ ...A.recent[0]!, isCalling: false }] }))).toMatch(/ · 2m 14s · ✓ Read pane\.tsx$/)
  expect(tight(row(160, { contextWindowSize: undefined, cost: undefined, model: undefined, lastRequest: undefined, tokenCount: 0, cwd: undefined }, null))).toBe('reviewer Review the parser · 2m 14s')
  // The effort the last request ran at, or none; before the first, what the agent's request carried.
  expect(row(160, { lastRequest: {} })).toMatch(/ Opus 5\.6 +·/)
  expect(row(160, { lastRequest: undefined }, { effort: 'low' })).toContain('Opus 5.6:low')
  expect(rowWords({ ...X, label: '#3  Review' }, A)).toBe('#3 Review')
  expect(row(160, {}, {}, { below: 2 })).toMatch(/^reviewer \(\+2\) /)
  expect(row(160, {}, {}, { now: 9_000 })).toMatch(/ · +9s +· /)
  expect(row(160, {}, {}, { now: 3_900_000 })).toMatch(/ · +1h 5m +· /)
  // The tokens alone where the window is unknown.
  expect(row(160, { tokenCount: 1_200_000, contextWindowSize: undefined })).toMatch(/ · +1\.2m +· /)
  expect([undefined, { usd: 0 }, { usd: 0.004 }, { usd: 1.5 }, { usd: 250 }, { usd: 2, hasUnknownPrice: true as const }].map(costLabel)).toEqual(['', '', '<$.01', '$1.50', '$250', '~$2.00'])
})

test('a row names the last folder of the directory the agent works in, a home as ~, a worktree behind its repo; before the engine says one, where it was spawned', () => {
  const place = (cwd: string | undefined, a: Partial<PaneAgent> | null = {}) => /the parser +· +(.*?) +· +Opus/.exec(row(160, { cwd }, a)!)?.[1]
  expect(['/r/app', '/r/.claude/worktrees/fix-x', '/w/r/.claude/worktrees/fix-x/src/lib', '/home/u/.claude/worktrees/y', 'C:\\Users\\u\\app', '/home/u', '/'].map(cwd => place(cwd))).toEqual(['app', 'r:fix-x', 'r:fix-x', '~:y', 'app', '~', '/'])
  expect(place('/r/a-folder-with-a-long-name')).toBe('a-folder-with-a-long-na…')
  expect([place(undefined, { dir: '/r/lib' }), place(undefined, { isWorktree: true }), place('/r/fix-x', { isWorktree: true })]).toEqual(['lib', 'worktree', 'fix-x'])
  expect(place(undefined, null)).toBeUndefined()
})

test('a call on a file says its path from the agent’s directory, else whole; one too long is cut from its start, the name and the time kept', () => {
  const call = (path: string, x: Partial<RowAgent> = {}, columns = 240) => /[▸✓].*$/.exec(tight(row(columns, x, { recent: [{ ...A.recent[0]!, path }] })))![0]
  expect(call('/r/app/src/pane.tsx')).toBe('▸ Read src/pane.tsx 8s')
  expect(call('/r/apple/pane.tsx')).toBe('▸ Read /r/apple/pane.tsx 8s')
  expect(call('/home/u/other/pane.tsx')).toBe('▸ Read ~/other/pane.tsx 8s')
  expect(call('src/pane.tsx')).toBe('▸ Read src/pane.tsx 8s')
  expect(call('C:/w/app/src/pane.tsx', { cwd: 'c:\\w\\app\\' })).toBe('▸ Read src/pane.tsx 8s')
  for (let columns = 90; columns <= 260; columns++) {
    const path = `/r/app/${'deep/'.repeat(60)}p.ts`
    expect(cells(row(columns, {}, { recent: [{ ...A.recent[0]!, path }] })!)).toBe(columns)
    expect(call(path, {}, columns)).toMatch(/^▸ Read ….*p\.ts 8s$/)
  }
})

test('each column has its colour; of the context only the share has one, which turns yellow, then red; a call is yellow while out, green once back', () => {
  const colorOf = (text: RegExp, x: Partial<RowAgent> = {}, a: Partial<PaneAgent> = {}) => parts(160, x, a)!.find(p => text.test(p.text))?.color
  expect([/^reviewer/, /^app$/, /^Opus/, /^23%$/, /calls$/, /^\$/, /^▸/].map(r => colorOf(r))).toEqual(['red', '#f59e0b', 'cyan', 'green', 'blue', 'magenta', 'yellow'])
  expect([158_000, 160_000, 180_000].map(tokenCount => colorOf(/^\d+%$/, { tokenCount }))).toEqual(['green', 'yellow', 'red'])
  expect(parts(160)!.filter(p => ['ctx ', ' (46.0k)'].includes(p.text))).toEqual([{ text: 'ctx ', isDim: true }, { text: ' (46.0k)', isDim: true }])
  expect(colorOf(/^✓/, {}, { recent: [{ ...A.recent[0]!, isCalling: false }] })).toBe('green')
})

test('a name takes its definition’s colour; with none, or one no terminal colour stands for, its type always gets the same', () => {
  expect(agentColor('reviewer', 'red')).toBe('red')
  expect(agentColor('x', 'orange')).toMatch(/^#/)
  for (const named of [undefined, 'automatic', 'constructor']) expect(agentColor('general-purpose', named)).toBe(agentColor('general-purpose'))
  expect(typeof agentColor('')).toBe('string')
})

test('nestOf counts the agents a row stands under and those under it, and ends on a loop', () => {
  const list = [{ id: 'a' }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' }, { id: 'd', parentId: 'a', hasRow: false }, { id: 'e', parentId: 'gone' }]
  expect(['a', 'b', 'c', 'e', 'x'].map(id => nestOf(id, list))).toEqual([{ depth: 0, below: 2 }, { depth: 1, below: 1 }, { depth: 2, below: 0 }, { depth: 0, below: 0 }, { depth: 0, below: 0 }])
  expect(nestOf('p', [{ id: 'p', parentId: 'q' }, { id: 'q', parentId: 'p' }]).depth).toBe(2)
})

test('returned: a call still out takes the place of one that returned beside it; the last one stays', () => {
  const c = (seq: number, isCalling = true) => ({ seq, tool: 'Read', target: String(seq), isCalling })
  expect(returned([c(2), c(1)], 2)).toEqual([c(1)])
  expect(returned([c(2), c(1)], 1)).toEqual([c(2)])
  expect(returned([c(2)], 2)).toEqual([c(2, false)])
})

// Claude Code's own row, and the words each of its drawings was handed.
const engineRow = (on: On) => {
  const labels: string[] = []
  on('ui.render', { component: 'AgentRow' }, ($, e) => {
    labels.push(e.props.label)
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  return labels
}
const PROPS = { ...X, id: 'a1', kind: 'local_agent', description: 'd', taskStatus: 'running', hasRow: true, rowIds: ['a1'], isHidden: false }
const mount = ($: Fire, over: object = {}, surface = 'terminal') =>
  $.ui.mount({ plugin: 'manage-pane', surface, component: 'AgentRow', requestId: 'a1', props: { ...PROPS, ...over }, viewport: { columns: 164, rows: 40 } } as never)
const drawn = async ($: Fire, over: object = {}, surface = 'terminal') => {
  const ui = await mount($, over, surface)
  const rows = await paneRows(ui as never)
  await ui.unmount()
  return rows.map(tight).join('\n')
}

test('a running subagent’s row is drawn in one line in its definition’s colour; other surfaces, a row the person’s settings draw or hide, one that does not run and /pane agents keep Claude Code’s', async ($, on) => {
  agentStub(on, {}, { files: { [`${HOME}/.claude/agents/reviewer.md`]: '---\nname: reviewer\ncolor: pink\n---\nbody\n' } })
  const labels = engineRow(on)
  await $.session.start(START)
  await spawn($, 'Look around')
  const own = 'Review the parser'
  expect(await drawn($, { columns: 160 })).toBe(`reviewer #1 ${own} · app · Opus 5.6:high · ctx 23% (46.0k) · $0.41 · 0s`)
  const ui = await mount($)
  expect(JSON.stringify(await ui.find({ type: 'Text', text: 'reviewer' }))).toContain(`"color":"${agentColor('reviewer', 'pink')}"`)
  await ui.unmount()
  expect(labels).toEqual([])
  expect(await drawn($, {}, 'desktop')).toBe('engine row')
  for (const over of [{ body: 'mine' }, { isHidden: true }]) expect(await drawn($, over)).toBe('engine row')
  expect(new Set(labels)).toEqual(new Set([own]))
  // One that waits keeps its task's number.
  expect(await drawn($, { status: 'waiting' })).toBe('engine row')
  expect(labels.at(-1)).toBe(`#1 ${own}`)
  // Too narrow to draw: Claude Code's row, its words behind the task's number.
  expect(await drawn($, { columns: 50 })).toBe('engine row')
  expect(labels.at(-1)).toBe(`#1 ${own}`)
  expect(await $.command.run({ command: 'pane', args: 'agents' } as never)).toMatchObject({ text: 'Subagent rows back to Claude Code’s own.' })
  expect(await drawn($)).toBe('engine row')
  expect(await $.command.run({ command: 'pane', args: 'agents' } as never)).toMatchObject({ text: 'Subagent rows drawn by manage-pane.' })
  expect(await drawn($)).toMatch(/^reviewer #1 /)
})

test('rows of several agents share the widest name’s column; a list that fails or a broken event still draws a row', async ($, on) => {
  const listed = [{ id: 'a1', type: 'reviewer', parentId: 'a2', hasRow: true }, { id: 'a2', type: 'terraform-validator', hasRow: true }]
  let isFailing = false
  agentStub(on, {}, { listed: listed as never, isListFailing: () => isFailing })
  engineRow(on)
  await $.session.start(START)
  const one = async (over: object) => {
    const ui = await mount($, { columns: 160, ...over })
    const rows = await paneRows(ui as never, 200)
    await ui.unmount()
    return rows.join('')
  }
  const own = await one({ rowIds: ['a1', 'a2'] })
  const parent = await one({ id: 'a2', type: 'terraform-validator', rowIds: ['a1', 'a2'] })
  expect(parent).toMatch(/^terraform-valid.* \(\+1\) {2}Review/)
  expect(at(own, 'Review the') + 2).toBe(at(parent, 'Review the'))
  // A new set of rows whose list fails: the row alone, then lined up again once it answers.
  isFailing = true
  const alone = await one({ rowIds: ['a2', 'a1'] })
  expect(alone).toMatch(/^reviewer {2}#?\d* ?Review the parser/)
  isFailing = false
  expect(at(await one({ rowIds: ['a2', 'a1'] }), 'Review the')).toBe(at(own, 'Review the'))
  expect(await one({ rowIds: undefined })).toBe('engine row')
})

test('the row counts a call that is out as the clock runs, keeps it while one beside it returns, and is left alone in a session with no person', async ($, on) => {
  const clock = agentStub(on)
  engineRow(on)
  let release = () => {}
  const held = new Promise<void>(resolve => (release = resolve))
  on('tool.call', { tool: 'Grep' }, async () => {
    await held
    return { result: {} } as never
  })
  await $.session.start(START)
  await spawn($, 'Look around')
  const slow = $.tool.call({ tool: 'Grep', pattern: 'needle', agentId: 'a1', tool_use_id: 'g1' } as never)
  await clock.settle()
  // No measured columns: the terminal's stand in.
  const ui = await mount($)
  const shown = async () => tight((await paneRows(ui as never)).join('\n'))
  expect(await shown()).toMatch(/ · 0s · ▸ Grep needle 0s$/)
  await clock.advance(5_000)
  await ui.drawn()
  expect(await shown()).toMatch(/ · 5s · ▸ Grep needle 5s$/)
  await $.tool.call({ tool: 'Read', file_path: '/r/a.ts', agentId: 'a1', tool_use_id: 'r1' } as never)
  await ui.drawn()
  expect(await shown()).toMatch(/2 calls .*▸ Grep needle 5s$/)
  release()
  await slow
  await ui.drawn()
  expect(await shown()).toMatch(/ · 5s · ✓ Grep needle$/)
  await $.tool.call({ tool: 'Read', file_path: '/r/app/src/b.ts', agentId: 'a1', tool_use_id: 'r2' } as never)
  await ui.drawn()
  expect(await shown()).toMatch(/3 calls .*✓ Read src\/b\.ts$/)
  await ui.unmount()
  await $.session.start({ ...START, isInteractive: false } as never)
  expect(await drawn($)).toBe('engine row')
})
