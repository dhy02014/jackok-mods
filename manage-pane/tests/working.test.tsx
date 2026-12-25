import { expect, test } from 'claude-code/testing'

import type { PaneAgent, PaneTask } from '../types'
import { workingCount, workingOf } from '../hooks/working'
import { mountDock, paneRows } from './cardFixture'
import { agentStub, CREATE, type Fire, report, spawn, START } from './helpers'

const agent = (over: Partial<PaneAgent> = {}): PaneAgent => ({ type: 'explorer', model: '', description: 'Look', isRunning: true, startedAt: 0, calls: 0, recent: [], ...over })
const task = (id: string, over: Partial<PaneTask> = {}) => ({ id, subject: `Task ${id}`, status: 'in_progress', blockedBy: [], ...over }) as unknown as PaneTask
const shape = (...of: Parameters<typeof workingOf>) => workingOf(...of).map(b => [b.task?.id, ...b.agents])

test('running agents stand under the open task they work, its owner first; one no open task holds comes last', () => {
  const list = [task('1', { owner: 'b' }), task('2'), task('3', { status: 'completed', owner: 'z' })]
  const all = { a: agent({ taskId: '1' }), b: agent({ taskId: '1' }), c: agent({ taskId: '3' }), d: agent() }
  expect(shape(list, all)).toEqual([['1', 'b', 'a'], [undefined, 'c'], [undefined, 'd']])
  expect(workingCount(workingOf(list, all))).toBe(4)
})

test('an agent that reported or ended, or a workflow’s, is left out; an owner this load never saw holds nothing', () => {
  const all = { a: agent({ outcome: 'completed' }), b: agent({ isRunning: false }), c: agent({ isWorkflow: true }) }
  expect(shape([task('1', { owner: 'a' }), task('2', { owner: 'gone' })], all)).toEqual([])
  // Counted once under two tasks.
  const two = workingOf([task('1', { owner: 'd' }), task('2', { owner: 'd' })], { d: agent() })
  expect([two.length, workingCount(two)]).toEqual([2, 1])
})

const drawn = async ($: Fire, rows: number) => {
  const ui = await mountDock($, rows)
  const out = await paneRows(ui)
  await ui.unmount()
  return out
}
const RULE = (name: string) => `── ${name} `.padEnd(44, '─')

test('at 44 columns Working stands between Handoff and Prompt while an agent runs, and goes with the last', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  const idle = await drawn($, 14)
  expect(idle.join('\n')).not.toContain('Working')
  await $.tool.call({ tool: CREATE, subject: 'Keep the pane in step with the task list' })
  await spawn($, '#1 Read the pane')
  await spawn($, '#1 Read the strip')
  await spawn($, 'Survey the pane tests')
  void $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1', tool_use_id: 'b1' } as never)
  await clock.settle()
  expect(await drawn($, 16)).toEqual([
    'Handoff 0',
    '─'.repeat(44),
    'No open cards.',
    '',
    '',
    '',
    '',
    '',
    RULE('Working 3'),
    '◐ #1 Keep the pane in step with the task li…',
    '  explorer  ✓ Bash ls',
    '  explorer',
    '◐ #2 Survey the pane tests',
    '  explorer',
    RULE('Prompt 0'),
    'None loaded yet.',
  ])
  // Over half the pane: one row a task.
  const short = await drawn($, 11)
  expect(short.find(r => r.startsWith('◐ #1'))).toMatch(/^◐ #1 Keep the pane in step.*…  explorer \+1$/)
  expect(short.find(r => r.startsWith('◐ #2'))).toMatch(/^◐ #2 Survey the pane tests +explorer$/)
  for (const id of ['a1', 'a2', 'a3']) await report($, id)
  expect((await drawn($, 14)).join('\n')).not.toContain('Working')
})

test('pressing an agent’s row shows its conversation; pressing the one on screen goes back', async ($, on) => {
  const out: { views?: (string | undefined)[] } = {}
  agentStub(on, out)
  await $.session.start(START)
  await spawn($, 'Survey')
  const ui = await mountDock($, 20)
  await ui.press({ key: 'working-agent:a1:1' })
  await ui.press({ key: 'working-task:1' })
  expect(out.views).toEqual(['a1', 'a1'])
  await ui.unmount()
  const props = { title: 'Manage', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: { agentId: 'a1' } }
  const seen = await $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'Pane', requestId: 'manage-pane', props } as never)
  expect((await paneRows(seen as never)).join('\n')).toContain('▶ explorer')
  await seen.press({ key: 'working-agent:a1:1' })
  expect(out.views).toEqual(['a1', 'a1', undefined])
  // A second agent on the task: the task's row goes on to it.
  await spawn($, '#1 Survey more')
  await seen.drawn()
  await seen.press({ key: 'working-task:1' })
  expect(out.views!.at(-1)).toBe('a2')
  await seen.unmount()
})

test('the call’s clock runs in the open pane', async ($, on) => {
  const clock = agentStub(on)
  let release = () => {}
  const held = new Promise<void>(resolve => (release = resolve))
  on('tool.call', { tool: 'Grep' }, async () => {
    await held
    return { result: {} } as never
  })
  await $.session.start(START)
  await spawn($, 'Survey')
  const slow = $.tool.call({ tool: 'Grep', pattern: 'needle', agentId: 'a1', tool_use_id: 'g1' } as never)
  await clock.settle()
  const ui = await mountDock($, 20)
  await clock.advance(5_000)
  await ui.drawn()
  expect((await paneRows(ui)).join('\n')).toContain('▸ Grep needle 5s')
  release()
  await slow
  await ui.unmount()
})
