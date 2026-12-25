import { expect, test } from 'claude-code/testing'

import type { PaneAgent } from '../types'
import { costLabel, type RowAgent, rowLabel } from '../hooks/agentRow'
import { cells, EN } from '../hooks/strings'
import { returned } from '../hooks/agents'
import { agentStub, type Fire, spawn, START } from './helpers'

const X: RowAgent = {
  type: 'reviewer',
  label: 'Review the parser',
  status: 'running',
  model: 'claude-opus-5-6',
  lastRequest: { effort: 'high' },
  contextWindowSize: 200_000,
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
// The label with its blanks as plain spaces, and with its shared-out gaps closed up again.
const plain = (s: string) => s.replace(/\u{2800}/gu, ' ')
const tight = (s: string) => plain(s).replace(/ {2,}/g, ' ')
const raw = (columns: number, x: Partial<RowAgent> = {}, a: Partial<PaneAgent> | null = {}) => rowLabel(EN, { ...X, ...x }, a === null ? undefined : { ...A, ...a }, { now: 134_000, columns })
const label = (...of: Parameters<typeof raw>) => plain(raw(...of))

test('the row’s own words come first, then what the row lacks, the call last; a narrower row leaves out the cost, the calls, the model, the context', () => {
  const call = '▸ Read pane.tsx 8s'
  expect(tight(label(160))).toBe(`#3 Review the parser · Opus 5.6:high · ctx 23% · 32 calls · $0.41 · ${call}`)
  const has = (columns: number) => ['Opus', 'ctx', 'calls', '$', '▸'].filter(s => label(columns).includes(s)).join(' ')
  const widest = (want: string) => Array.from({ length: 200 }, (_, i) => 200 - i).find(c => has(c) === want)
  const steps = ['Opus ctx calls $ ▸', 'Opus ctx calls ▸', 'Opus ctx ▸', 'ctx ▸', '▸', ''].map(widest)
  expect(steps.every(c => c !== undefined)).toBe(true)
  expect([...steps].sort((a, b) => b! - a!)).toEqual(steps)
  // No room to add anything: the words alone.
  expect(label(40)).toBe('#3 Review the parser')
})

test('whatever is said, the words leave the name, the clock and the tokens their room, and the call’s time is never cut', () => {
  const long = { label: '가'.repeat(60), model: 'some-gateway/model-with-a-long-name', cost: { usd: 12_345, hasUnknownPrice: true as const } }
  const busy = { calls: 123_456, recent: [{ seq: 1, tool: 'Bash', target: '나'.repeat(80), isCalling: true, startedAt: 74_000 }] }
  for (let columns = 80; columns <= 260; columns++) {
    for (const s of [label(columns), label(columns, long, busy)]) expect(cells(s)).toBeLessThanOrEqual(columns - 'reviewer'.length - 28)
    expect(label(columns, long, busy)).toMatch(/ 1m00s$/)
    // A nested row this narrow has no room to add any: Claude Code cuts its words as it does its own.
    if (columns < 85) expect(label(columns, { ...long, parentId: 'p' }, busy)).toBe(`#3 ${long.label}`)
    else expect(cells(label(columns, { ...long, parentId: 'p' }, busy))).toBeLessThanOrEqual(columns - 'reviewer'.length - 36)
  }
})

test('each part shows only where it is known; an agent that no longer runs keeps the words it came with', () => {
  expect(label(160, {}, { recent: [{ ...A.recent[0]!, isCalling: false }] })).toMatch(/ · +✓ Read pane\.tsx$/)
  expect(tight(label(160, {}, { calls: 1, recent: [] }))).toBe('#3 Review the parser · Opus 5.6:high · ctx 23% · 1 call · $0.41')
  expect(label(160, { contextWindowSize: undefined, cost: undefined, model: undefined, lastRequest: undefined }, null)).toBe('Review the parser')
  // The effort the last request ran at, or none; before the first, what the agent's request carried.
  expect(label(160, { lastRequest: {} })).toMatch(/ Opus 5\.6 +·/)
  expect(label(160, { lastRequest: undefined }, { effort: 'low' })).toContain('Opus 5.6:low')
  expect(label(160, { label: '#3 Review' })).toMatch(/^#3 Review +· /)
  for (const status of ['waiting', 'idle', 'completed', 'failed', 'killed']) expect(label(160, { status })).toBe('Review the parser')
  expect([undefined, { usd: 0 }, { usd: 0.004 }, { usd: 1.5 }, { usd: 250 }, { usd: 2, hasUnknownPrice: true as const }].map(costLabel)).toEqual(['', '', '<$.01', '$1.50', '$250', '~$2.00'])
})

test('Claude Code draws the row, handed only other words; other surfaces, a row the person’s settings draw or hide, and /pane agents leave those too', async ($, on) => {
  agentStub(on)
  const seen: { label: string; isHidden: boolean }[] = []
  on('ui.render', { component: 'AgentRow' }, ($, e) => {
    seen.push({ label: e.props.label, isHidden: e.props.isHidden })
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  const asked = async ($: Fire, over: Record<string, unknown> = {}, surface = 'terminal') => {
    const props = { ...X, id: 'a1', kind: 'local_agent', description: 'd', taskStatus: 'running', hasRow: true, rowIds: ['a1'], isHidden: false, columns: 160, ...over }
    const ui = await $.ui.mount({ plugin: 'manage-pane', surface, component: 'AgentRow', requestId: 'a1', props } as never)
    expect(await ui.find({ type: 'Text', text: 'engine row' })).toBeDefined()
    await ui.unmount()
    const last = seen.at(-1)!
    return { ...last, label: tight(last.label) }
  }
  await $.session.start(START)
  await spawn($, 'Look around')
  const own = 'Review the parser'
  expect(await asked($)).toEqual({ label: `#1 ${own} · Opus 5.6:high · ctx 23% · $0.41`, isHidden: false })
  expect((await asked($, {}, 'desktop')).label).toBe(own)
  expect((await asked($, { body: 'mine' })).label).toBe(own)
  expect(await asked($, { isHidden: true })).toEqual({ label: own, isHidden: true })
  expect(await $.command.run({ command: 'pane', args: 'agents' } as never)).toMatchObject({ text: 'Subagent rows back to Claude Code’s own.' })
  expect((await asked($)).label).toBe(own)
  expect(await $.command.run({ command: 'pane', args: 'agents' } as never)).toMatchObject({ text: 'Subagent details shown under the prompt.' })
  expect((await asked($)).label).toMatch(/^#1 /)
})

test('each part keeps its column whatever the row’s name, words, figures or call say, and the gaps widen with the row', () => {
  // Where each dot stands, counted from the start of the name.
  const dots = (s: string, name: string) => [...s.matchAll(/ · /g)].map(m => name.length + cells(s.slice(0, m.index)))
  const last = A.recent[0]!
  for (const columns of [130, 150, 160, 200, 240]) {
    const want = dots(label(columns), 'reviewer')
    expect(want.length).toBe(columns === 130 ? 4 : 5)
    const same = (x: Partial<RowAgent>, a: Partial<PaneAgent> = {}) => expect(dots(label(columns, x, a), x.name ?? 'reviewer')).toEqual(want)
    same({ name: 'mechanic-two' })
    same({ label: '슬롭 감사 진행 상황 확인 중' })
    same({ label: 'x'.repeat(90) })
    same({ model: 'claude-sonnet-5-6', lastRequest: { effort: 'medium' }, tokenCount: 200_000, cost: { usd: 12.4 } }, { calls: 124 })
    same({}, { recent: [{ ...last, tool: 'Bash', target: 'x'.repeat(90), startedAt: 0 }] })
    same({}, { recent: [{ ...last, isCalling: false }] })
    // A count not known yet leaves its column blank: only its own dot is missing.
    expect(dots(label(columns, {}, { calls: 0 }), 'reviewer')).toEqual(want.filter((_, i) => i !== 2))
  }
  const gap = (columns: number) => / +· +(?=▸)/.exec(label(columns, { cost: { usd: 12.4 } }))![0].length
  expect(gap(150)).toBeGreaterThan(3)
  expect(gap(240)).toBeGreaterThan(gap(150))
})

test('the columns stand once Claude Code has closed up every run of white space in the label', () => {
  const drawn = (...of: Parameters<typeof raw>) => raw(...of).replace(/\s+/g, ' ')
  const at = (s: string, part: string) => cells(s.slice(0, s.indexOf(part)))
  for (const columns of [150, 200, 230]) {
    const one = drawn(columns, { label: 'REPL로 가드 검증 중', tokenCount: 20_000, cost: { usd: 10 } }, { calls: 9 })
    const two = drawn(columns, { label: '정크 코드 감사 결과', tokenCount: 18_000, cost: { usd: 200 } }, { taskId: '5', calls: 140 })
    expect(cells(one)).toBe(cells(raw(columns, { label: 'REPL로 가드 검증 중', tokenCount: 20_000, cost: { usd: 10 } }, { calls: 9 })))
    for (const part of ['Opus', 'ctx', '$', '▸']) expect(at(one, part)).toBe(at(two, part))
    expect(at(one, '9 calls')).toBe(at(two, '140 calls'))
  }
})

test('returned: a call still out takes the place of one that returned beside it; the last one stays', () => {
  const c = (seq: number, isCalling = true) => ({ seq, tool: 'Read', target: String(seq), isCalling })
  expect(returned([c(2), c(1)], 2)).toEqual([c(1)])
  expect(returned([c(2), c(1)], 1)).toEqual([c(2)])
  expect(returned([c(2)], 2)).toEqual([c(2, false)])
})

test('the row counts a call that is out as the clock runs, keeps it while one beside it returns, and is left alone in a session with no person', async ($, on) => {
  const clock = agentStub(on)
  const labels: string[] = []
  on('ui.render', { component: 'AgentRow' }, ($, e) => {
    labels.push(tight(e.props.label))
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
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
  const props = { ...X, id: 'a1', kind: 'local_agent', description: 'd', taskStatus: 'running', hasRow: true, rowIds: ['a1'], isHidden: false }
  const mount = (over: object = {}) => $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'AgentRow', requestId: 'a1', props: { ...props, ...over }, viewport: { columns: 164, rows: 40 } } as never)
  const ui = await mount()
  expect(labels.at(-1)).toMatch(/ · ▸ Grep needle 0s$/)
  await clock.advance(5_000)
  await ui.drawn()
  expect(labels.at(-1)).toMatch(/ ▸ Grep needle 5s$/)
  await $.tool.call({ tool: 'Read', file_path: '/r/a.ts', agentId: 'a1', tool_use_id: 'r1' } as never)
  await ui.drawn()
  expect(labels.at(-1)).toMatch(/2 calls .*▸ Grep needle 5s$/)
  release()
  await slow
  await ui.drawn()
  expect(labels.at(-1)).toMatch(/ ✓ Grep needle$/)
  await ui.unmount()
  await $.session.start({ ...START, isInteractive: false } as never)
  await (await mount()).unmount()
  expect(labels.at(-1)).toBe('Review the parser')
})
