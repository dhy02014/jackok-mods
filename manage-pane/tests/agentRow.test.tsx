import { expect, test } from 'claude-code/testing'

import type { PaneAgent } from '../types'
import { costLabel, nestOf, type RowAgent, rowParts, rowSlots } from '../hooks/agentRow'
import { cells, EN } from '../hooks/strings'
import { paneRows } from './cardFixture'
import { agentStub, type Fire, spawn, START } from './helpers'

const X: RowAgent = {
  type: 'reviewer',
  kind: 'local_agent',
  description: '#3 Handoff 변경 검토',
  label: '#3 Handoff 변경 검토',
  status: 'running',
  startTime: 0,
  cwd: '/Users/u/work/app',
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
  description: 'Handoff 변경 검토',
  taskId: '3',
  isRunning: true,
  startedAt: 0,
  calls: 32,
  recent: [{ seq: 32, tool: 'Read', target: 'pane.tsx', isCalling: true, startedAt: 126_000 }],
}
const NOW = 134_000
const row = (columns: number, x: Partial<RowAgent> = {}, a: Partial<PaneAgent> | null = {}, o: { indent?: number; below?: number } = {}) =>
  rowParts(EN, { ...X, ...x }, a === null ? undefined : { ...A, ...a }, { now: NOW, columns, ...o }).map(p => p.text).join('')

test('a row says what the agent is for, its call and how long it has been out, then its figures; a narrower one drops the least useful first', () => {
  expect(row(144)).toBe('reviewer        #3 Handoff 변경 검토    ▸ Read pane.tsx 8s            2m14s   ctx 23%   32 calls    $0.41  Opus 5.6:high      ~/work/app        ')
  const ids = (columns: number) => rowSlots(columns).map(s => s.id).join(' ')
  expect(ids(143)).toBe('type what call time context calls cost model dir')
  expect(ids(142)).toBe('type what call time context calls cost model')
  expect(ids(122)).toBe('type what call time context calls model')
  expect(ids(113)).toBe('type what call time context model')
  expect(ids(102)).toBe('type what call time context')
  expect(ids(83)).toBe('type what call time')
  expect(ids(73)).toBe('type call time')
  expect(ids(49)).toBe('type call')
  expect(ids(20)).toBe('type call')
})

test('whatever its parts say, a row keeps every slot in place and stays inside its columns, a nested one inside its own', () => {
  const long = { description: '가'.repeat(60), type: 'a-very-long-agent-type-name', model: 'some-gateway/model-with-a-long-name', cwd: '/x/' + 'd'.repeat(60), cost: { usd: 12_345, hasUnknownPrice: true as const } }
  const busy = { calls: 123_456, recent: [{ seq: 1, tool: 'Bash', target: '나'.repeat(80), isCalling: true, startedAt: -9_000_000 }] }
  for (let columns = 0; columns <= 240; columns++) {
    const widths = new Set([row(columns), row(columns, long, busy, { below: 12 }), row(columns, {}, null)].map(cells))
    expect(widths.size).toBe(1)
    if (columns >= 2) expect([...widths][0]!).toBeLessThanOrEqual(columns)
    if (columns >= 42) expect(cells(row(columns, long, busy, { indent: 4 }))).toBe([...widths][0]! - 4)
  }
  // The figures of a nested row stand under its parent's.
  const at = (s: string) => cells(s.slice(0, s.indexOf('2m14s')))
  expect(at(row(120, {}, {}, { indent: 2 })) + 2).toBe(at(row(120)))
})

test('the call slot: a returned call without its clock, a slow one yellow, a state in place of a call, a label before the first', () => {
  const call = (x: Partial<RowAgent>, a: Partial<PaneAgent> | null = {}) => row(49, x, a).slice(16).trimEnd()
  const last = A.recent[0]!
  expect(call({}, { recent: [{ ...last, isCalling: false }] })).toBe('· Read pane.tsx')
  expect(call({ status: 'waiting' })).toBe('waiting')
  expect(call({ status: 'failed' })).toBe('failed')
  expect(call({ status: 'killed' })).toBe('stopped')
  expect(call({}, { recent: [] })).toBe('starting')
  expect(call({ label: 'Reading the diff' }, null)).toBe('Reading the diff')
  const timeOf = (startedAt: number) => rowParts(EN, X, { ...A, recent: [{ ...last, startedAt }] }, { now: NOW, columns: 49 }).find(p => /^ \d/.test(p.text))
  expect(timeOf(NOW - 59_000)).toMatchObject({ text: ' 59s', isDim: true })
  expect(timeOf(NOW - 60_000)).toMatchObject({ text: ' 1m00s', color: 'yellow' })
})

test('figures degrade: no window gives tokens, no cost or count gives a blank, a finished run’s clock stands still', () => {
  expect(row(140, { contextWindowSize: undefined })).toContain('46.0K')
  expect(row(140, { cost: undefined, tokenCount: 0 }, { calls: 0 })).not.toMatch(/\$|ctx|call/)
  expect(row(140, {}, { calls: 1 })).toContain('   1 call ')
  expect(row(140, {}, { isRunning: false, endedAt: 60_000 })).toContain(' 1m00s ')
  expect([undefined, { usd: 0 }, { usd: 0.004 }, { usd: 1.5 }, { usd: 250 }, { usd: 2, hasUnknownPrice: true as const }].map(costLabel)).toEqual(['', '', '<$.01', '$1.50', '$250', '~$2.00'])
})

test('nestOf counts the agents a row stands under and those under it, and ends on a loop', () => {
  const list = [{ id: 'a' }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' }, { id: 'd', parentId: 'a', hasRow: false }, { id: 'e', parentId: 'gone' }]
  expect(['a', 'b', 'c', 'e', 'x'].map(id => nestOf(id, list))).toEqual([{ depth: 0, below: 2 }, { depth: 1, below: 1 }, { depth: 2, below: 0 }, { depth: 0, below: 0 }, { depth: 0, below: 0 }])
  expect(nestOf('p', [{ id: 'p', parentId: 'q' }, { id: 'q', parentId: 'p' }]).depth).toBe(2)
})

const mounted = async ($: Fire, over: Record<string, unknown> = {}, surface = 'terminal') => {
  const props = { ...X, id: 'a1', type: 'explorer', taskStatus: 'running', hasRow: true, rowIds: ['a1'], isHidden: false, columns: 110, ...over }
  const ui = await $.ui.mount({ plugin: 'manage-pane', surface, component: 'AgentRow', requestId: 'a1', props } as never)
  const rows = await paneRows(ui as never)
  await ui.unmount()
  return rows
}
const engineRow = (on: Parameters<Parameters<typeof test>[1]>[1]) => {
  const seen: unknown[] = []
  on('ui.render', { component: 'AgentRow' }, ($, e) => {
    seen.push(e.props.isHidden)
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  return seen
}

test('the terminal’s row for a subagent is drawn in one line and never hidden; other surfaces, a row the person’s settings draw or hide, and /pane agents keep Claude Code’s', async ($, on) => {
  const clock = agentStub(on)
  const seen = engineRow(on)
  await $.session.start(START)
  await spawn($, 'Look around')
  await clock.advance(3_000)
  const rows = await mounted($)
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatch(/^explorer +#1 Handoff .*starting +3s +ctx 23% +Opus 5\.6/)
  expect(await mounted($, {}, 'desktop')).toEqual(['engine row'])
  expect(await mounted($, { body: 'mine' })).toEqual(['engine row'])
  expect(await mounted($, { isHidden: true })).toEqual(['engine row'])
  expect(seen).toEqual([false, false, false, true])
  expect(await $.command.run({ command: 'pane', args: 'agents' } as never)).toMatchObject({ text: 'Subagent rows back to Claude Code’s own.' })
  expect(await mounted($)).toEqual(['engine row'])
  expect(await $.command.run({ command: 'pane', args: 'agents' } as never)).toMatchObject({ text: 'Subagent details shown under the prompt.' })
  expect((await mounted($))[0]).toMatch(/^explorer/)
})

test('a subagent this load never saw spawn is drawn from what the engine says of it', async ($, on) => {
  agentStub(on)
  engineRow(on)
  await $.session.start(START)
  expect((await mounted($, { label: 'Reading' }))[0]).toMatch(/^explorer +Handoff 변경 검토 +Reading/)
})
