import { expect, test } from 'claude-code/testing'

import type { PaneAgent, PaneTask } from '../types'
import { workingOf } from '../hooks/working'

const agent = (over: Partial<PaneAgent> = {}): PaneAgent => ({ type: 'explorer', model: '', description: 'Look', isRunning: true, startedAt: 0, calls: 0, recent: [], ...over })
const task = (id: string, over: Partial<PaneTask> = {}): PaneTask => ({ id, subject: `Task ${id}`, description: '', status: 'in_progress', blocks: [], blockedBy: [], ...over })
const shape = (...of: Parameters<typeof workingOf>) => workingOf(...of).map(b => [b.task?.id, ...b.agents])

test('running agents stand under the open task they work, its owner first; one no open task holds comes last', () => {
  const list = [task('1', { owner: 'b' }), task('2'), task('3', { status: 'completed', owner: 'z' })]
  const all = { a: agent({ taskId: '1' }), b: agent({ taskId: '1' }), c: agent({ taskId: '3' }), d: agent() }
  expect(shape(list, all)).toEqual([['1', 'b', 'a'], [undefined, 'c'], [undefined, 'd']])
})

test('an agent that reported or ended, or a workflow’s, is left out; an owner this load never saw holds nothing', () => {
  const all = { a: agent({ outcome: 'completed' }), b: agent({ isRunning: false }), c: agent({ isWorkflow: true }) }
  expect(shape([task('1', { owner: 'a' }), task('2', { owner: 'gone' })], all)).toEqual([])
})
