import { expect, mock, test } from 'claude-code/testing'
import type { PaneAgent, PaneTask } from '../types'
import { enterAgent, pickOfAgent, planKey, selectMoveOf, stepSelection, visibleIds, wrapCells } from '../hooks/select'
import { cells } from '../hooks/strings'
import { agentStub, done, spawn, PANE_PROPS, START, CREATE, UPDATE, stub, mountPane, mountRows, listOf, selection, inverseTasks } from './helpers'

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
  // A selected task the Task section no longer draws (deleted, or hidden by [open]) is none: Esc passes on.
  expect(planKey({ key: 'escape' }, ids, '9')).toBeUndefined()
  expect(planKey({ key: 'j' }, ids, '9')).toEqual({ selected: '1' })
  // Any other key, no drawn ids yet (undefined) and an empty list pass on.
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

// ---- the Task section's selection, as the pane draws and clears it (the keys are planKey's, above) ----

const THREE = [{ subject: 'One' }, { subject: 'Two' }, { subject: 'Three' }]

test('the selected task shows its full subject and its owner and links under its line; its activeForm line follows', async ($, on) => {
  mock.clock(on, { now: 0 })
  stub(on)
  const sel = selection(on)
  await $.session.start(START)
  const long = 'Rewrite the parser so that nested blocks keep their own span'
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'First' }, { subject: long, status: 'in_progress', activeForm: 'Rewriting' }] })
  await $.tool.call({ tool: UPDATE, taskId: '2', owner: 'a9', addBlockedBy: ['1'] })
  sel.pick('2')
  const ui = await $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'Pane', requestId: 'manage-pane', props: { ...PANE_PROPS, bodyColumns: 44 } })
  const block = await ui.find({ key: 'pane-selected:2' })
  expect(block).toBeDefined()
  const texts = (await ui.findAll({ type: 'Text', text: /\S/ })).map(x => x.text)
  const at = texts.indexOf('  owner: a9; blocked by: #1')
  expect(at).toBeGreaterThan(1)
  expect(texts.slice(at - 2, at)).toEqual(['  Rewrite the parser so that nested blocks', '  keep their own span'])
  expect(texts[at + 1]).toBe('  Rewriting')
  expect(await inverseTasks(ui)).toEqual(['2'])
})

test('a selected task hidden by [open] is drawn unselected and cleared, so [all] does not bring it back', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const s = stub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: THREE })
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  sel.pick('1')
  const ui = await mountPane($)
  expect(await inverseTasks(ui)).toEqual(['1'])
  const sets = s.storeSets.length
  await ui.press({ key: 'filter-open' })
  expect(await inverseTasks(ui)).toEqual([])
  await clock.advance(1)
  expect(sel.id).toBe(null)
  await ui.press({ key: 'filter-all' })
  expect(await inverseTasks(ui)).toEqual([])
  // A view only: the list and the store are as they were.
  expect(s.storeSets.length).toBe(sets)
  expect(await listOf($)).toBe('#2 [pending] Two\n#3 [pending] Three\n(1 completed, not listed)')
})

test('a selected task deleted is no longer selected', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  stub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: THREE })
  sel.pick('2')
  await $.tool.call({ tool: UPDATE, taskId: '2', status: 'deleted' })
  const ui = await mountPane($)
  expect(await inverseTasks(ui)).toEqual([])
  expect(await ui.find({ key: 'pane-selected:2' })).toBeUndefined()
  await clock.advance(1)
  expect(sel.id).toBe(null)
})

test('a /clear or a /resume drops the selection', async ($, on) => {
  mock.clock(on, { now: 0 })
  stub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: THREE })
  sel.pick('1')
  const ui = await mountPane($)
  expect(await inverseTasks(ui)).toEqual(['1'])
  for (const reason of ['clear', 'resume'] as const) {
    sel.pick('1')
    await $.session.end({ reason } as never)
    expect(sel.id).toBe(null)
  }
})

test('the window under the header keeps the selected task in view while a follow holds', async ($, on) => {
  mock.clock(on, { now: 0 })
  stub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: Array.from({ length: 10 }, (_, i) => ({ subject: `Task ${i + 1}` })) })
  // The model's follow would bring task 9 into view; the selected task 2 wins.
  await $.tool.call({ tool: UPDATE, taskId: '9', status: 'in_progress' })
  sel.pick('2')
  const ui = await mountRows($, 6)
  expect(await inverseTasks(ui)).toEqual(['2'])
  expect(await ui.find({ key: 'pane-selected:2' })).toBeDefined()
  expect(await ui.find({ key: 'pane-task:9' })).toBeUndefined()
  await ui.unmount()
  sel.pick('8')
  const low = await mountRows($, 6)
  expect(await low.find({ key: 'pane-selected:8' })).toBeDefined()
  expect(await low.find({ key: 'pane-task:1' })).toBeUndefined()
})

test('another surface draws no selection: no inverse row and no details block', async ($, on) => {
  mock.clock(on, { now: 0 })
  stub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: THREE })
  sel.pick('1')
  const term = await mountPane($)
  expect(await inverseTasks(term)).toEqual(['1'])
  // Padded to the pane's width, so the inverse runs across the row.
  expect((await term.find({ type: 'Text', text: /^○ #1 One/ }))?.text).toBe('○ #1 One'.padEnd(PANE_PROPS.bodyColumns))
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'manage-pane', surface, component: 'Pane', requestId: 'manage-pane', props: PANE_PROPS })
    expect(await inverseTasks(ui)).toEqual([])
    expect(await ui.find({ key: 'pane-selected:1' })).toBeUndefined()
    await ui.unmount()
  }
  expect(await inverseTasks(term)).toEqual(['1'])
})

test('the selection walks a card’s tasks first, in the order drawn, and never stops on a group header', () => {
  const inCard = (id: string, status: PaneTask['status'] = 'pending'): PaneTask => ({ ...task(id, status), card: { path: '/r/handoff/c.md', slug: 'c', item: `t${id}` } })
  const list = [task('1'), inCard('2'), task('3', 'completed'), inCard('4', 'completed')]
  expect(visibleIds(list, false)).toEqual(['2', '4', '1', '3'])
  expect(visibleIds(list, true)).toEqual(['2', '1'])
  expect(stepSelection(visibleIds(list, false), '4', 'down')).toBe('1')
})

test('Enter opens the selected task’s running agent: its owner, else another on it; anything else passes on', () => {
  const agent = (o: Partial<PaneAgent> = {}): PaneAgent => ({ type: 't', model: '', description: '', isRunning: true, startedAt: 0, calls: 0, recent: [], ...o })
  const list = [{ ...task('1', 'in_progress'), owner: 'a1' }, task('2')]
  const v = { selected: '1', ids: ['1', '2'], list, agents: { a1: agent(), a2: agent({ taskId: '1' }) }, listed: { a1: {}, a2: {} }, isRingLast: false }
  const enter = { key: 'return' }
  expect(enterAgent(enter, v)).toBe('a1')
  expect(enterAgent(enter, { ...v, agents: { ...v.agents, a1: agent({ isRunning: false }) } })).toBe('a2')
  expect(enterAgent(enter, { ...v, listed: { a2: {} } })).toBe('a2')
  // An agent under Other opens itself; one the engine does not list, or that ended, does not.
  const other = { ...v, selected: pickOfAgent('a3'), ids: ['1', '2', pickOfAgent('a3')], agents: { a3: agent() }, listed: { a3: {} } }
  expect(enterAgent(enter, other)).toBe('a3')
  expect([enterAgent(enter, { ...other, listed: {} }), enterAgent(enter, { ...other, agents: { a3: agent({ isRunning: false }) } })]).toEqual([undefined, undefined])
  const passed = [
    enterAgent({ key: 'j' }, v),
    enterAgent({ key: 'return', shift: true }, v),
    // The ring moved last: Enter presses the button it is on.
    enterAgent(enter, { ...v, isRingLast: true }),
    enterAgent(enter, { ...v, selected: null }),
    enterAgent(enter, { ...v, selected: '2' }),
    // Hidden by [open], or not drawn yet.
    enterAgent(enter, { ...v, ids: ['2'] }),
    enterAgent(enter, { ...v, ids: undefined }),
  ]
  expect(passed.every(x => x === undefined)).toBe(true)
})

test('a selected agent under Other is drawn inverse across the pane, and the selection clears once it ends', async ($, on) => {
  const clock = agentStub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Task', description: 'd' })
  await spawn($, '#9 Look')
  sel.pick(pickOfAgent('a1'))
  let ui = await mountRows($, 40, 44)
  const head = (await ui.findAll({ type: 'Text', text: /^◐ explorer/ })).find(t => t.props.inverse === true)
  expect(cells(String(head?.text))).toBe(44)
  expect(await inverseTasks(ui)).toEqual([])
  await clock.advance(10)
  expect(sel.id).toBe(pickOfAgent('a1'))
  await ui.unmount()
  await $.turn.complete(done('a1'))
  ui = await mountRows($, 40, 44)
  await clock.advance(10)
  expect(sel.id).toBeNull()
})

test('a selected task or agent is drawn only while the pane has the keyboard, and is kept meanwhile', async ($, on) => {
  const clock = agentStub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Task', description: 'd' })
  await spawn($, '#9 Look')
  const inverse = async (isFocused: boolean) => {
    const ui = await $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'Pane', requestId: 'manage-pane', props: { ...PANE_PROPS, isFocused } })
    const n = (await ui.findAll({ type: 'Text', text: /\S/ })).filter(t => t.props.inverse === true).length
    const isOpen = (await ui.find({ key: 'pane-selected:1' })) !== undefined
    await ui.unmount()
    await clock.advance(10)
    return [n, isOpen]
  }
  for (const [pick, isTask] of [['1', true], [pickOfAgent('a1'), false]] as const) {
    sel.pick(pick)
    expect(await inverse(true)).toEqual([1, isTask])
    expect(await inverse(false)).toEqual([0, false])
    expect(sel.id).toBe(pick)
    expect(await inverse(true)).toEqual([1, isTask])
  }
})

test('a task that starts does not scroll the selected agent, or the way back from its conversation, out of view', async ($, on) => {
  agentStub(on)
  const sel = selection(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: Array.from({ length: 12 }, (_, i) => ({ subject: `Task ${i + 1}` })) })
  await spawn($, '#99 Look')
  sel.pick(pickOfAgent('a1'))
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress' })
  let ui = await mountRows($, 12, 44)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  await ui.unmount()
  sel.pick(null)
  ui = await mountRows($, 12, 44)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeUndefined()
  await ui.unmount()
  ui = await mountRows($, 12, 44, { agentId: 'a1' })
  expect(await ui.find({ key: 'view-back' })).toBeDefined()
})
