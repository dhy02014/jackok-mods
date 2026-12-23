import { expect, mock, test } from 'claude-code/testing'
import { START, CREATE, UPDATE, LIST, stub, mountPane, said, created, agentStub, mountRows, done, spawn, opening, prompt, rows } from './helpers'
import type { PaneTask } from '../types'
import { cells } from '../hooks/strings'
import { drawnOrder, grouped, groupHeader, groupKey, nextStarts, startedLine } from '../hooks/tasks'

test('task_create takes several tasks as `tasks`: numbered in order, all or nothing', async ($, on) => {
  const { json } = stub(on)
  await $.session.start(START)
  expect(
    said(
      await $.tool.call({
        tool: CREATE,
        tasks: [
          { subject: 'Read', description: 'd1', status: 'in_progress', activeForm: 'Reading' },
          { subject: 'Write', description: 'd2' },
        ],
      }),
    ),
  ).toBe(created(['1', 'Read'], ['2', 'Write']))
  expect(json('sid-1', '1')).toMatchObject({ subject: 'Read', status: 'in_progress', activeForm: 'Reading' })
  expect(json('sid-1', '2')).toMatchObject({ subject: 'Write', status: 'pending' })
  // One bad entry refuses the whole call: no id is spent.
  expect(
    said(await $.tool.call({ tool: CREATE, tasks: [{ subject: 'Ok', description: 'd' }, { description: 'No subject' }] })),
  ).toBe('task_create needs a non-empty subject in every task.')
  expect(said(await $.tool.call({ tool: CREATE, tasks: [] }))).toBe('task_create needs a subject, or a non-empty tasks list.')
  expect(said(await $.tool.call({ tool: CREATE, subject: 'Next', description: 'd3' }))).toBe(
    created(['3', 'Next']),
  )
  // description is optional: a task without one is written with "".
  expect(said(await $.tool.call({ tool: CREATE, subject: 'Bare' }))).toBe(created(['4', 'Bare']))
  expect(json('sid-1', '4')).toMatchObject({ subject: 'Bare', description: '' })
})

test('an unknown id is a tool error that changes nothing', async ($, on) => {
  const { storeSets: writes } = stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Only', description: '' })
  const before = writes.length
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '9', status: 'completed' }))).toMatch(/Task #9 not found/)
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', addBlockedBy: ['5'] }))).toMatch(/Task #5 not found/)
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'done' }))).toMatch(/Unknown status/)
  // A batch is all or nothing: one unknown id leaves the good entries unapplied too.
  expect(
    said(await $.tool.call({ tool: UPDATE, updates: [{ taskId: '1', status: 'completed' }, { taskId: '9', status: 'completed' }] })),
  ).toMatch(/Task #9 not found/)
  expect(said(await $.tool.call({ tool: UPDATE, updates: [{ status: 'completed' }] }))).toMatch(/needs a taskId/)
  expect(said(await $.tool.call({ tool: UPDATE, updates: [] }))).toMatch(/non-empty updates/)
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [pending] Only')
  expect(writes.length).toBe(before)
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [pending] Only')
})

test('an in-progress mark blinks while a task is in progress and rests once none is', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Work', description: 'd' })
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress' })

  const markDim = async () => {
    const ui = await mountPane($)
    // The mark's own Text: the yellow one, not the row that holds it.
    const mark = (await ui.findAll({ type: 'Text', text: '◐ ' })).find(t => t.props.color === 'yellow')
    await ui.unmount()
    return mark?.props.dimColor === true
  }
  expect(await markDim()).toBe(false)
  await clock.advance(500)
  expect(await markDim()).toBe(true)
  await clock.advance(500)
  expect(await markDim()).toBe(false)

  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: '◐ ' })).toBeUndefined()
})

test('while the session waits on the person the mark rests lit; it blinks again once the session moves on', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Work', description: 'd', status: 'in_progress' })
  const markDim = async () => {
    const ui = await mountPane($)
    const mark = (await ui.findAll({ type: 'Text', text: '◐ ' })).find(t => t.props.color === 'yellow')
    await ui.unmount()
    return mark?.props.dimColor === true
  }
  await clock.advance(500)
  expect(await markDim()).toBe(true)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(await markDim()).toBe(false)
  await clock.advance(500)
  expect(await markDim()).toBe(false)
  await clock.advance(500)
  expect(await markDim()).toBe(false)
  await $.session.state({ status: 'busy' })
  await clock.advance(500)
  expect(await markDim()).toBe(true)
})

test('task_create with status in_progress starts the task in one call; any other status is refused', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Now', description: 'd', status: 'in_progress' })
  const list = await $.tool.call({ tool: LIST })
  expect(String(list.result)).toContain('in_progress')
  const ui = await mountPane($)
  expect((await ui.findAll({ type: 'Text', text: '◐ ' })).some(t => t.props.color === 'yellow')).toBe(true)
  await ui.unmount()
  await clock.advance(500)

  const bad = await $.tool.call({ tool: CREATE, subject: 'Bad', description: 'd', status: 'completed' })
  expect(bad.deny).toContain('pending or in_progress')
})

test('task_update sets and clears an owner, in the list text and the store', async ($, on) => {
  const { json } = stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Delegated', description: 'd' })
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress', owner: 'a7' }))).toBe(
    'Updated task #1 status, owner',
  )
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [in_progress] Delegated (owner: a7)')
  expect(json('sid-1', '1')).toMatchObject({ owner: 'a7' })
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', owner: 'a7' }))).toBe('Updated task #1 (no changes)')

  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', owner: '' }))).toBe('Updated task #1 owner')
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [in_progress] Delegated')
  expect(json('sid-1', '1')!.owner).toBeUndefined()
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', owner: '' }))).toBe('Updated task #1 (no changes)')
})

test('an owner in the store is read back on resume', async ($, on) => {
  stub(on, {
    store: {
      'board:sid-1': {
        at: 1,
        lastId: 1,
        tasks: [{ id: '1', subject: 'Kept', description: '', status: 'in_progress', owner: 'abcdef0123456789', blocks: [], blockedBy: [] }],
      },
    },
  })
  await $.session.start(START)
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [in_progress] Kept (owner: abcdef0123456789)')
  // An owner this load never saw spawn: its short id alone.
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: '  └ abcdef01' })).toBeDefined()
})

test('with the language set to Korean, the pane still reads in English and shows Hangul subjects', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out, { language: 'ko-KR' })
  await $.session.start(START)
  expect(out.titles).toEqual(['Manage'])
  let ui = await mountPane($)
  expect((await ui.find({ key: 'pane-title' }))?.text).toBe('Task')
  expect((await ui.find({ key: 'pane-section-rule:prompt' }))?.text).toMatch(/^── Prompt 0 ─/)
  expect(await ui.find({ type: 'Text', text: 'No tasks yet.' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'None loaded yet.' })).toBeDefined()
  await ui.unmount()

  await $.tool.call({ tool: CREATE, tasks: [{ subject: '첫 번째' }, { subject: '두 번째' }, { subject: '격리' }] })
  await $.tool.call({ tool: UPDATE, updates: [{ taskId: '1', status: 'completed' }, { taskId: '2', addBlockedBy: ['3'] }] })
  await $.agent.spawn({ prompt: 'p', subagentType: 'isolated', description: '#3 Def' } as never)
  ui = await mountPane($)
  expect((await ui.find({ key: 'pane-title' }))?.text).toBe('Task 1/3')
  expect((await ui.find({ key: 'filter-all' }))?.props.label).toBe('[all]')
  expect((await ui.find({ key: 'filter-open' }))?.props.label).toBe('[open]')
  expect(await ui.find({ type: 'Text', text: '두 번째' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: ' (blocked by #3)' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '◐ isolated Sonnet 5.5  worktree' })).toBeDefined()
  await ui.unmount()
  // 30 columns leave the label no room: it goes on to the next row.
  ui = await mountRows($, 30, 30)
  expect(await ui.find({ type: 'Text', text: '◐ isolated Sonnet 5.5' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  worktree' })).toBeDefined()
})

test('the pane is drawn whole: no box is sized to the rows, so a long list scrolls', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Owned work', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: 'Owned' } as never)
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress', owner: 'a1' })
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  expect((await ui.findAll({ type: 'Box' })).filter(b => b.props.height !== undefined || b.props.overflow !== undefined)).toEqual([])
})

// Every task is drawn under the key a follow brings into the window, its owner's rows inside it.
test('a claimed task is followed into the window under the header, its owner with it', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  for (let i = 1; i <= 12; i++) await $.tool.call({ tool: CREATE, subject: `Step ${i}`, description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#12 Last one' })
  const ui = await mountRows($, 6)
  expect(await ui.find({ key: 'pane-title' })).toBeDefined()
  expect(await ui.find({ key: 'pane-task:12' })).toBeDefined()
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  expect(await ui.find({ key: 'pane-task:1' })).toBeUndefined()
})

test('task_create returns the made ids and subjects as JSON, in input order', async ($, on) => {
  stub(on)
  await $.session.start(START)
  const r = JSON.parse(said(await $.tool.call({ tool: CREATE, tasks: [{ subject: 'B first' }, { subject: 'A second' }] })))
  expect(r).toEqual({ created: [{ id: '1', subject: 'B first' }, { id: '2', subject: 'A second' }] })
})

test('a numeric taskId and numeric addBlockedBy items are taken as their ids', async ($, on) => {
  const { json } = stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'One' }, { subject: 'Two' }] })
  expect(said(await $.tool.call({ tool: UPDATE, taskId: 2, addBlockedBy: [1] } as never))).toBe('Updated task #2 blockedBy')
  expect(json('sid-1', '2')).toMatchObject({ blockedBy: ['1'] })
  expect(json('sid-1', '1')).toMatchObject({ blocks: ['2'] })
  expect(said(await $.tool.call({ tool: UPDATE, updates: [{ taskId: 1, status: 'completed' }] } as never))).toBe('Updated task #1 status')
  expect(json('sid-1', '1')).toMatchObject({ status: 'completed' })
  expect(said(await $.tool.call({ tool: UPDATE, taskId: 1.5, status: 'completed' } as never))).toMatch(/needs a taskId/)
})

test('task calls fired side by side all land: create with create, create with update', async ($, on) => {
  const { store } = stub(on)
  await $.session.start(START)
  const both = await Promise.all([
    $.tool.call({ tool: CREATE, subject: 'Left' }),
    $.tool.call({ tool: CREATE, subject: 'Right' }),
  ])
  expect(both.map(r => JSON.parse(said(r)).created[0].id).sort()).toEqual(['1', '2'])
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [pending] Left\n#2 [pending] Right')
  await Promise.all([
    $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }),
    $.tool.call({ tool: CREATE, subject: 'Third' }),
    $.tool.call({ tool: UPDATE, taskId: '2', status: 'in_progress' }),
  ])
  const listed = '#2 [in_progress] Right\n#3 [pending] Third\n(1 completed, not listed)'
  expect(said(await $.tool.call({ tool: LIST }))).toBe(listed)
  const stored = (store.get('board:sid-1') as { tasks: { id: string; status: string }[] }).tasks
  expect(stored.map(x => `${x.id}:${x.status}`)).toEqual(['1:completed', '2:in_progress', '3:pending'])
})

// ---- card groups ----

test('card tasks group under their card in list order, loose tasks after; the header keeps its count and cuts its title', () => {
  const mk = (id: string, path?: string, status: PaneTask['status'] = 'pending'): PaneTask => ({ id, subject: `T${id}`, description: '', status, blocks: [], blockedBy: [], ...(path !== undefined ? { card: { path, slug: path.slice(1), item: `t${id}` } } : {}) })
  const list = [mk('1'), mk('2', '/b'), mk('3', '/a', 'completed'), mk('4'), mk('5', '/b')]
  expect(grouped(list).groups.map(g => [g.path, g.tasks.map(x => x.id)])).toEqual([['/b', ['2', '5']], ['/a', ['3']]])
  expect(drawnOrder(list).map(x => x.id)).toEqual(['2', '5', '3', '1', '4'])
  const h = (title: string, columns = 44) => {
    const r = groupHeader([mk('2', '/b')], { path: '/b', file: 'b.md', title, status: 'open', checked: 2, total: 11 }, columns)
    return r.lead + r.title + r.gap + r.count
  }
  expect(h('Short')).toBe('▾ Short                                 2/11')
  expect(h('체크리스트를 작업으로 펼치는 일을 끝까지 마무리')).toBe('▾ 체크리스트를 작업으로 펼치는 일을 끝… 2/11')
  for (const title of ['Short', '가'.repeat(30), 'x'.repeat(80)]) expect(cells(h(title))).toBe(44)
  // A card no longer listed (closed meanwhile): its slug, and the session's own count.
  const gone = groupHeader([mk('3', '/a', 'completed'), mk('6', '/a')], undefined, 44)
  expect([gone.title, gone.count]).toEqual(['a', '1/2'])
  expect(groupKey('/b')).toBe('pane-card:/b')
})

test('nextStarts picks, per card a write completed a task of, its first pending unblocked task in drawn order, unless one of that card is in progress', () => {
  const mk = (id: string, status: PaneTask['status'], path?: string, blockedBy: string[] = []): PaneTask => ({ id, subject: `T${id}`, description: '', status, blocks: [], blockedBy, ...(path !== undefined ? { card: { path, slug: 'c', item: `t${id}` } } : {}) })
  const before = (...pairs: [string, PaneTask['status']][]) => new Map(pairs)
  // #1 just completed; #2 waits on #9, still open; #3 is next; the loose #4 and the other card's #5 are left.
  const list = [mk('1', 'completed', '/a'), mk('4', 'pending'), mk('2', 'pending', '/a', ['9']), mk('9', 'pending'), mk('3', 'pending', '/a'), mk('5', 'pending', '/b')]
  expect(nextStarts(before(['1', 'in_progress']), list)).toEqual(['3'])
  // A blocker that is completed or gone blocks nothing.
  expect(nextStarts(before(['1', 'in_progress']), list.map(x => (x.id === '9' ? { ...x, status: 'completed' as const } : x)))).toEqual(['2'])
  expect(nextStarts(before(['1', 'in_progress']), list.filter(x => x.id !== '9'))).toEqual(['2'])
  // Another task of the card in progress: nothing starts.
  expect(nextStarts(before(['1', 'in_progress']), [...list, mk('6', 'in_progress', '/a')])).toEqual([])
  // A task already completed before the write, or a loose task completed, starts nothing.
  expect(nextStarts(before(['1', 'completed']), list)).toEqual([])
  expect(nextStarts(before(['4', 'in_progress']), [mk('4', 'completed'), mk('7', 'pending')])).toEqual([])
  // The card's last task: nothing left to start.
  expect(nextStarts(before(['1', 'in_progress']), [mk('1', 'completed', '/a'), mk('8', 'completed', '/a')])).toEqual([])
  // A task whose status the write set itself stays as set.
  expect(nextStarts(before(['1', 'in_progress']), list, new Set(['3']))).toEqual([])
  expect(startedLine('3')).toBe('Started task #3 automatically.')
})
