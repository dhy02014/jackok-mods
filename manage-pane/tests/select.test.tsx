import { expect, test } from 'claude-code/testing'
import type { PaneTask } from '../types'
import { planKey, selectMoveOf, stepSelection, visibleIds, wrapCells } from '../hooks/select'
import { cells } from '../hooks/strings'

const task = (id: string, status: PaneTask['status'] = 'pending'): PaneTask => ({ id, subject: `T${id}`, description: '', status, blocks: [], blockedBy: [] })

test('j/k and Down/Up are moves and Esc a clear; a modified key or a j bound to an action is none', () => {
  expect([selectMoveOf({ key: 'j' }), selectMoveOf({ key: 'down' }), selectMoveOf({ key: 'down', action: 'pane:scrollDown' })]).toEqual(['down', 'down', 'down'])
  expect([selectMoveOf({ key: 'k' }), selectMoveOf({ key: 'up' }), selectMoveOf({ key: 'up', action: 'pane:scrollUp' })]).toEqual(['up', 'up', 'up'])
  expect([selectMoveOf({ key: 'escape' }), selectMoveOf({ key: 'escape', action: 'abovePrompt:leave' })]).toEqual(['clear', 'clear'])
  expect([
    selectMoveOf({ key: 'j', action: 'chat:submit' }),
    selectMoveOf({ key: 'down', action: 'app:custom' }),
    selectMoveOf({ key: 'j', ctrl: true }),
    selectMoveOf({ key: 'J', shift: true }),
    selectMoveOf({ key: 'k', meta: true }),
    selectMoveOf({ key: 'q' }),
  ]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined])
})

test('a step moves one task and holds at the ends; from none it lands on the first going down, the last going up', () => {
  const ids = ['1', '2', '3']
  expect([stepSelection(ids, null, 'down'), stepSelection(ids, null, 'up')]).toEqual(['1', '3'])
  expect([stepSelection(ids, '1', 'down'), stepSelection(ids, '3', 'down'), stepSelection(ids, '1', 'up'), stepSelection(ids, '2', 'up')]).toEqual(['2', '3', '1', '1'])
  // One no longer drawn counts as none.
  expect(stepSelection(ids, '9', 'down')).toBe('1')
  expect(stepSelection([], null, 'down')).toBeUndefined()
})

test('the pane key hook: j/k/arrows move and hold at the ends, Esc clears, then passes on', () => {
  const ids = ['1', '2', '3']
  const press = (keys: { key: string; action?: string }[], cur: string | null = null) => {
    const seen: (string | null | 'pass')[] = []
    for (const k of keys) {
      const plan = planKey(k, ids, cur)
      seen.push(plan === undefined ? 'pass' : plan.selected)
      if (plan !== undefined) cur = plan.selected
    }
    return seen
  }
  expect(press([{ key: 'j' }, { key: 'down', action: 'pane:scrollDown' }, { key: 'j' }, { key: 'down' }])).toEqual(['1', '2', '3', '3'])
  expect(press([{ key: 'k' }, { key: 'up', action: 'pane:scrollUp' }, { key: 'k' }, { key: 'up' }])).toEqual(['3', '2', '1', '1'])
  expect(press([{ key: 'escape' }, { key: 'k' }, { key: 'escape', action: 'abovePrompt:leave' }, { key: 'escape' }])).toEqual(['pass', '3', null, 'pass'])
  // A selected task the tab no longer draws (deleted, or hidden by [open]) is none: Esc passes on.
  expect(planKey({ key: 'escape' }, ids, '9')).toBeUndefined()
  expect(planKey({ key: 'j' }, ids, '9')).toEqual({ selected: '1' })
  // Any other key, the Prompt tab (no ids) and an empty list pass on.
  expect([planKey({ key: 'x' }, ids, '1'), planKey({ key: 'j' }, undefined, null), planKey({ key: 'escape' }, undefined, '1'), planKey({ key: 'j' }, [], null)]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ])
})

test('[open] leaves the completed tasks out of what a selection moves over', () => {
  const list = [task('1', 'completed'), task('2'), task('3', 'in_progress')]
  expect(visibleIds(list, false)).toEqual(['1', '2', '3'])
  expect(visibleIds(list, true)).toEqual(['2', '3'])
  expect(planKey({ key: 'j' }, visibleIds(list, true), null)).toEqual({ selected: '2' })
})

test('a 60-character subject wraps at the 44-column dock at spaces, every line within the room', () => {
  const subject = 'Rewrite the parser so that nested blocks keep their own span'
  expect(subject.length).toBe(60)
  const lines = wrapCells(subject, 44 - 2)
  expect(lines).toEqual(['Rewrite the parser so that nested blocks', 'keep their own span'])
  expect(lines.join(' ')).toBe(subject)
  // A word longer than a line is cut inside; Hangul counts two cells.
  expect(wrapCells('x'.repeat(50), 42)).toEqual(['x'.repeat(42), 'x'.repeat(8)])
  for (const line of wrapCells('작업 목록을 다시 정리하고 상태를 확인한 뒤 결과를 보고합니다 그리고 다음 단계로', 20)) expect(cells(line)).toBeLessThanOrEqual(20)
  expect(wrapCells('two\nlines  here', 44)).toEqual(['two lines here'])
})
