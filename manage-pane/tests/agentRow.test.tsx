import { expect, test } from 'claude-code/testing'

import type { PaneAgent } from '../types'
import { costLabel, type RowAgent, rowLabel } from '../hooks/agentRow'
import { cells, EN } from '../hooks/strings'
import { agentStub, type Fire, spawn, START } from './helpers'

const X: RowAgent = {
  type: 'reviewer',
  label: 'Review the parser',
  status: 'running',
  model: 'claude-opus-5-6',
  effort: 'high',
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
const label = (columns: number, x: Partial<RowAgent> = {}, a: Partial<PaneAgent> | null = {}) => rowLabel(EN, { ...X, ...x }, a === null ? undefined : { ...A, ...a }, { now: 134_000, columns })

test('the row’s own words come first, then what the row lacks, the call last; a narrower row leaves out the cost, the calls, the model, the context', () => {
  const call = '▸ Read pane.tsx 8s'
  expect(label(160)).toBe(`#3 Review the parser · Opus 5.6:high · ctx 23% · 32 calls · $0.41 · ${call}`)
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
  expect(label(160, {}, { recent: [{ ...A.recent[0]!, isCalling: false }] })).toMatch(/ · · Read pane\.tsx$/)
  expect(label(160, {}, { calls: 1, recent: [] })).toBe('#3 Review the parser · Opus 5.6:high · ctx 23% · 1 call · $0.41')
  expect(label(160, { contextWindowSize: undefined, cost: undefined, model: undefined, effort: undefined }, null)).toBe('Review the parser')
  expect(label(160, { label: '#3 Review' })).toMatch(/^#3 Review · /)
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
    return seen.at(-1)!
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
