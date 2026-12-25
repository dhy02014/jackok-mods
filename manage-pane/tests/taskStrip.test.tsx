import { expect, test } from 'claude-code/testing'
import type { PaneTask } from '../types'
import { cells, EN } from '../hooks/strings'
import { stripParts } from '../hooks/taskStrip'
import { agentStub, CREATE, type Fire, spawn, START, stub, UPDATE } from './helpers'
import { rowsOf } from './cardFixture'

const task = (id: string, status: PaneTask['status'] = 'pending', subject = `T${id}`): PaneTask => ({ id, subject, description: '', status, blocks: [], blockedBy: [] })

// The parts as the row reads.
const line = (list: readonly PaneTask[], columns: number, numbered: string[] = []) => {
  const p = stripParts(EN, list, columns, new Set(numbered))
  return p === undefined ? undefined : `Task ${p.count}${p.items.map(x => `  ${x.mark} #${x.id}${x.subject === '' ? '' : ` ${x.subject}`}`).join('')}${p.more > 0 ? `  +${p.more}` : ''}`
}

test('the strip reads the tasks in progress, then the pending ones; the completed are only counted', () => {
  const list = [task('1', 'completed'), task('2'), task('3', 'in_progress'), task('4')]
  expect(line(list, 100)).toBe('Task 1/4  ◐ #3 T3  ○ #2 T2  ○ #4 T4')
  expect(line([task('1', 'completed')], 100)).toBe('Task 1/1')
  expect(line([], 100)).toBeUndefined()
})

test('a subject gives way with an ellipsis and what finds no room is counted, never past the width', () => {
  const list = [task('1', 'in_progress', 'Unfold the checklist'), task('2', 'pending', 'Fix the docs'), task('3', 'pending', 'Release notes for the next tag'), task('4', 'pending', '작업 목록을 다시 정리하고 상태를 확인')]
  expect(line(list, 62)).toBe('Task 0/4  ◐ #1 Unfold the checklist  ○ #2 Fix the docs  +2')
  for (let columns = 13; columns <= 160; columns++) expect(cells(line(list, columns)!)).toBeLessThanOrEqual(columns)
})

test('one long subject leaves room for the next; a lone task takes the whole row', () => {
  const long = 'Rewrite the parser so that nested blocks keep their own span'
  expect(line([task('1', 'in_progress', long), task('2')], 100)).toBe('Task 0/2  ◐ #1 Rewrite the parser so that nest…  ○ #2 T2')
  expect(line([task('1', 'in_progress', long)], 100)).toBe(`Task 0/1  ◐ #1 ${long}`)
  expect(line([task('1', 'pending', 'Two\nlines')], 100)).toBe('Task 0/1  ○ #1 Two lines')
})

test('a task an agent’s row says is its number alone, and leaves its room to the others', () => {
  const list = [task('1', 'in_progress', 'Unfold the checklist'), task('2', 'in_progress', 'Fix the docs'), task('3', 'pending', 'Release notes for the next tag and the one after')]
  expect(line(list, 100, ['1', '2'])).toBe('Task 0/3  ◐ #1  ◐ #2  ○ #3 Release notes for the next tag and the one after')
  expect(line(list, 19, ['1', '2', '3'])).toBe('Task 0/3  ◐ #1  +2')
  for (let columns = 13; columns <= 100; columns++) expect(cells(line(list, columns, ['1', '3'])!)).toBeLessThanOrEqual(columns)
})

const mountLine = ($: Fire, props: { maxRows?: number; columns?: number; text?: string } = {}) =>
  $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'StatusLine', requestId: 'status', props: { text: null, isManaged: false, isWorking: false, maxRows: 5, columns: 80, ...props } } as never)

// Stands beneath the mod for what a statusLine command or another mod draws.
const engineLine = (on: Parameters<Parameters<typeof test>[1]>[1]) =>
  on('ui.render', { component: 'StatusLine' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>own line</Text>
  })

const shown = async ($: Fire, props?: { maxRows?: number; columns?: number; text?: string }) => {
  const ui = await mountLine($, props)
  const drawn = rowsOf(await ui.drawn(), 80)
  await ui.unmount()
  return drawn
}

test('the tasks are one row under the prompt, above the person’s own status line; none, no row', async ($, on) => {
  stub(on)
  engineLine(on)
  await $.session.start(START)
  expect(await shown($)).toEqual(['own line'])
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'One', status: 'in_progress' }, { subject: 'Two' }] })
  expect(await shown($)).toEqual(['Task 0/2  ◐ #1 One  ○ #2 Two', 'own line'])
  expect(await shown($, { maxRows: 0 })).toEqual(['own line'])
  // Too few rows for both: the person's own line stays whole.
  expect(await shown($, { maxRows: 1, text: 'own line' })).toEqual(['own line'])
  expect(await shown($, { maxRows: 2, text: 'own line\n' })).toEqual(['Task 0/2  ◐ #1 One  ○ #2 Two', 'own line'])
  expect(await shown($, { maxRows: 2, text: 'two\nlines' })).toEqual(['own line'])
  await $.tool.call({ tool: UPDATE, updates: [{ taskId: '1', status: 'completed' }, { taskId: '2', status: 'completed' }] })
  expect(await shown($)).toEqual(['Task 2/2', 'own line'])
})

test('while an agent runs, its task is its number; beside Claude Code’s own agent rows the subject stays', async ($, on) => {
  agentStub(on)
  engineLine(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Mine' })
  await spawn($, 'Look around')
  expect((await shown($))[0]).toBe('Task 0/2  ◐ #2  ○ #1 Mine')
  await $.command.run({ command: 'pane', args: 'agents' } as never)
  expect((await shown($))[0]).toBe('Task 0/2  ◐ #2 Look around  ○ #1 Mine')
})

test('/pane tasks hides the row whole and shows it again, leaving the pane as it was', async ($, on) => {
  const { panes } = stub(on)
  engineLine(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'One' })
  expect(await $.command.run({ command: 'pane', args: 'tasks' })).toMatchObject({ text: 'Tasks under the prompt hidden.' })
  expect(await shown($)).toEqual(['own line'])
  expect(panes.has('manage-pane')).toBe(true)
  expect(await $.command.run({ command: 'pane', args: 'tasks' })).toMatchObject({ text: 'Tasks under the prompt shown.' })
  expect(await shown($)).toEqual(['Task 0/1  ○ #1 One', 'own line'])
})
