import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import type { PaneAgent, PaneTask } from '../types'
import { taskRows } from '../hooks/paneTasks'
import { mountDock, paneRows, rowsOf } from './cardFixture'
import { agentStub, CREATE, type Fire, report, spawn, START, stub, UPDATE } from './helpers'

const task = (id: string, status: PaneTask['status'] = 'pending', over: Partial<PaneTask> = {}): PaneTask => ({ id, subject: `T${id}`, description: '', status, blocks: [], blockedBy: [], ...over })
const agent = (over: Partial<PaneAgent> = {}): PaneAgent => ({ type: 'explorer', model: '', description: 'Look', isRunning: true, startedAt: 0, calls: 0, recent: [], ...over })

test('the open tasks in progress come first, then the pending, then an agent no open task holds; the completed draw no row', () => {
  const list = [task('1', 'completed'), task('2', 'pending', { subject: 'Two\nlines' }), task('3', 'in_progress', { owner: 'a' }), task('4')]
  const rows = taskRows(list, { a: agent(), b: agent({ taskId: '3' }), c: agent({ description: 'Alone' }) })
  expect(rows.map(r => [r.mark, r.id, r.subject, ...r.agents])).toEqual([
    ['◐', '3', 'T3', 'a', 'b'],
    ['○', '2', 'Two lines'],
    ['○', '4', 'T4'],
    ['◐', undefined, 'Alone', 'c'],
  ])
  expect(taskRows([task('1', 'completed')], {})).toEqual([])
})

const RULE = (name: string) => `── ${name} `.padEnd(44, '─')
const LINE = '─'.repeat(44)
const drawn = async ($: Fire, rows: number) => {
  const ui = await mountDock($, rows)
  const out = await paneRows(ui)
  await ui.unmount()
  return out
}

test('at 44 columns the terminal’s pane has the open tasks between Handoff and Prompt, no agent row under them, and none with nothing open', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  const idle = ['Handoff 0', LINE, 'No open cards.', '', '', '', '', '', RULE('Prompt 0'), 'None loaded yet.']
  expect(await drawn($, 10)).toEqual(idle)
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'Fix the docs' }, { subject: 'Keep the pane in step with the task list' }] })
  await spawn($, '#2 Read the pane')
  await spawn($, 'Survey the pane tests')
  expect(await drawn($, 10)).toEqual([
    'Handoff 0',
    LINE,
    'No open cards.',
    '',
    RULE('Task 0/3'),
    '◐ #2 Keep the pane in step with the task li…',
    '◐ #3 Survey the pane tests',
    '○ #1 Fix the docs',
    RULE('Prompt 0'),
    'None loaded yet.',
  ])
  for (const id of ['a1', 'a2']) await report($, id)
  await $.tool.call({ tool: UPDATE, updates: ['1', '2', '3'].map(taskId => ({ taskId, status: 'completed' })) })
  expect(await drawn($, 10)).toEqual(idle)
})

test('pressing a task’s row shows its agent’s conversation, then the next one’s, then the main one; a task no agent works is no button', async ($, on) => {
  const out: { views?: (string | undefined)[] } = {}
  agentStub(on, out)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'Survey' }, { subject: 'Later' }] })
  await spawn($, '#1 Survey')
  await spawn($, '#1 Survey more')
  const press = async (view: { agentId?: string }) => {
    const props = { title: 'Manage', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view }
    const ui = await $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'Pane', requestId: 'manage-pane', props } as never)
    const rows = (await paneRows(ui as never)).join('\n')
    expect(rows).toContain(view.agentId === undefined ? '◐ #1 Survey' : '▶ #1 Survey')
    expect(await ui.find({ key: 'task-open:2' })).toBeUndefined()
    await ui.press({ key: 'task-open:1' })
    await ui.unmount()
  }
  await press({})
  await press({ agentId: 'a1' })
  await press({ agentId: 'a2' })
  expect(out.views).toEqual(['a1', 'a2', undefined])
})

test('the open pane stands still while a task is in progress: no redraw at the blink', async ($, on) => {
  const clock = agentStub(on)
  let draws = 0
  on('ui.render', { component: 'Pane' }, ($, e, next) => {
    draws++
    return next(e)
  })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Mine', status: 'in_progress' })
  const ui = await mountDock($, 20)
  await clock.settle()
  const before = JSON.stringify(await ui.drawn())
  const was = draws
  await clock.advance(3_000)
  expect(JSON.stringify(await ui.drawn())).toBe(before)
  expect(draws).toBe(was)
  await ui.unmount()
})

const engineLine = (on: On) =>
  on('ui.render', { component: 'StatusLine' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>own line</Text>
  })

test('/pane tasks hides the terminal’s Task section and shows it again; nothing is drawn under the prompt', async ($, on) => {
  const { panes } = stub(on)
  engineLine(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'One' })
  const line = await $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'StatusLine', requestId: 'status', props: { text: null, isManaged: false, isWorking: false, maxRows: 5, columns: 80 } } as never)
  expect(rowsOf(await line.drawn(), 80)).toEqual(['own line'])
  await line.unmount()
  expect(await $.command.run({ command: 'pane', args: 'tasks' } as never)).toMatchObject({ text: 'Tasks in the pane hidden.' })
  expect((await drawn($, 12)).join('\n')).not.toContain('One')
  expect(panes.has('manage-pane')).toBe(true)
  expect(await $.command.run({ command: 'pane', args: 'tasks' } as never)).toMatchObject({ text: 'Tasks in the pane shown.' })
  expect(await drawn($, 12)).toContain('○ #1 One')
})
