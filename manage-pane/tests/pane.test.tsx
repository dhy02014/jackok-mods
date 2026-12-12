import { expect, mock, test } from 'claude-code/testing'
import { clampOffset, paneView, revealOffset, rowOfKey, rowsBelow, ruleParts, scrolledTop, sliceRows, treeRows, windowed } from '../hooks/pane'
import { EN } from '../hooks/strings'
import { START, CREATE, UPDATE, LIST, PANE_PROPS, stub, mountPane, contextOf, AGENT_DONE, instructionStub, opening, rows, said } from './helpers'

test('no task call, Agent result or report prompt carries a task reminder: the pane is the list', async ($, on) => {
  stub(on)
  on('tool.call', { tool: 'Agent' }, () => ({ result: AGENT_DONE }) as never)
  const seen: (readonly string[] | undefined)[] = []
  on('prompt.submit', (_, e) => {
    seen.push(e.context)
    return { text: e.text }
  })
  await $.session.start(START)
  expect(contextOf(await $.tool.call({ tool: CREATE, tasks: [{ subject: 'First' }, { subject: 'Second' }] }))).toEqual([])
  expect(contextOf(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress', owner: 'a1' }))).toEqual([])
  expect(contextOf(await $.tool.call({ tool: LIST }))).toEqual([])
  expect(contextOf(await $.tool.call({ tool: 'Agent', prompt: 'p', description: 'Do it', subagent_type: 'explorer' } as never))).toEqual([])
  const note = '<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n</task-notification>'
  expect((await $.prompt.submit({ text: note, wait: false, origin: { kind: 'task-notification' } })).text).toBe(note)
  await $.prompt.submit({ text: '<agent-message from="a1">\n  r\n</agent-message>', wait: false, origin: { kind: 'peer' } as never })
  expect(seen).toEqual([undefined, undefined])
})

test('the top row switches between the Task and Prompt tabs; task changes keep the picked tab', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Only task', description: 'd' })
  const ui = await mountPane($)
  expect((await ui.find({ key: 'pane-tab:task' }))?.props.dimColor).toBe(false)
  expect((await ui.find({ key: 'pane-tab:prompt' }))?.props.dimColor).toBe(true)
  expect(await ui.find({ type: 'Text', text: 'Only task' })).toBeDefined()
  expect(await rows(ui)).toEqual([])
  await ui.press({ key: 'pane-tab:prompt' })
  expect((await ui.find({ key: 'pane-tab:prompt' }))?.props.dimColor).toBe(false)
  expect(await ui.find({ type: 'Text', text: 'Only task' })).toBeUndefined()
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md'])
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  await $.tool.call({ tool: CREATE, subject: 'Next list', description: 'd' })
  expect((await ui.find({ key: 'pane-tab:prompt' }))?.props.dimColor).toBe(false)
  expect(await ui.find({ type: 'Text', text: 'Next list' })).toBeUndefined()
  expect((await ui.find({ key: 'pane-tab:task' }))?.props.label).toBe('Task 1/2')
  await ui.press({ key: 'pane-tab:task' })
  expect(await ui.find({ type: 'Text', text: 'Next list' })).toBeDefined()
})

const txt = (key?: string) => ({ type: 'Text', props: key === undefined ? {} : { key }, children: ['a'] })
const col = (...c: unknown[]) => ({ type: 'Box', props: { flexDirection: 'column' }, children: c })
const keyed = (key: string, ...c: unknown[]) => ({ type: 'Box', props: { key, flexDirection: 'column' }, children: c })
const row = (...c: unknown[]) => ({ type: 'Box', children: c })

test('rows are counted as the terminal stacks them: column Boxes add, row Boxes take the tallest', () => {
  expect(treeRows(col(txt(), txt(), row(txt(), col(txt(), txt()))))).toBe(4)
  expect(treeRows(col(txt(), [txt(), [txt()]], undefined, false, ''))).toBe(3)
  expect(treeRows({ type: 'Box', props: { flexDirection: 'column', marginTop: 1 }, children: [txt()] })).toBe(2)
  expect(treeRows({ type: 'Box', props: { display: 'none' }, children: [txt()] })).toBe(0)
  expect(rowsBelow(12, { offset: 0, bodyRows: 5 })).toBe(7)
  expect(rowsBelow(3, { offset: 0, bodyRows: 30 })).toBe(0)
})

test('a slice keeps the rows in range, cutting into nested columns, and finds a keyed block’s rows', () => {
  const tree = col(keyed('t1', txt('a'), txt('b')), keyed('t2', txt('c'), txt('d'), txt('e')), txt('f'))
  const cut = sliceRows(tree, 1, 3) as { children: { props: { key?: string }; children: unknown[] }[] }
  expect(treeRows(cut)).toBe(3)
  expect(cut.children.map(c => c.props.key)).toEqual(['t1', 't2'])
  expect(cut.children[0]!.children).toHaveLength(1)
  expect(sliceRows(tree, 0, 99)).toBe(tree)
  expect(sliceRows(tree, 6, 3)).toBeUndefined()
  expect(rowOfKey(tree, 't2')).toEqual({ top: 2, rows: 3 })
  // A row Box (a running owner's block) is cut by the same window, never kept whole or dropped.
  const owned = col(txt(), row(col(txt(), txt())), txt(), txt())
  expect(treeRows(sliceRows(owned, 2, 3))).toBe(3)
  expect(treeRows(sliceRows(owned, 0, 2))).toBe(2)
  expect(rowOfKey(tree, 'e')).toEqual({ top: 4, rows: 1 })
  expect(rowOfKey(tree, 'nope')).toBeUndefined()
})

test('the window clamps, follows a key the least distance, and counts what lies above and below', () => {
  expect(clampOffset(-3, 10, 4)).toBe(0)
  expect(clampOffset(99, 10, 4)).toBe(6)
  expect(revealOffset(0, { top: 8, rows: 2 }, 4)).toBe(6)
  expect(revealOffset(5, { top: 2, rows: 1 }, 4)).toBe(2)
  expect(revealOffset(3, { top: 4, rows: 1 }, 4)).toBe(3)
  const tree = col(...Array.from({ length: 10 }, (_, i) => txt(`k${i}`))) as never
  // Five body rows: two for the header, three for the window.
  expect(windowed(tree, 5, 0)).toMatchObject({ offset: 0, win: 3, listRows: 10, above: 0, below: 7 })
  expect(windowed(tree, 5, 4)).toMatchObject({ offset: 4, above: 4, below: 3 })
  expect(windowed(tree, 5, 0, 'k9')).toMatchObject({ offset: 7, above: 7, below: 0 })
  expect(windowed(tree, 30, 4)).toMatchObject({ offset: 0, above: 0, below: 0, view: tree })
})

test('the header rule stays its full width with or without the count, and drops the count when too narrow', () => {
  for (const [above, below] of [[0, 0], [0, 7], [3, 7], [4, 0], [120, 120]] as const) {
    const r = ruleParts(44, above, below)
    expect((r.head + r.label + r.tail).length).toBe(44)
  }
  expect(ruleParts(44, 0, 7).label).toBe(' 7 more below ')
  expect(ruleParts(44, 3, 7).label).toBe(' 3 above, 7 below ')
  expect(ruleParts(44, 4, 0).label).toBe(' 4 more above ')
  expect(ruleParts(10, 0, 7)).toEqual({ head: '─'.repeat(10), label: '', tail: '' })
})

test('a task list taller than the pane keeps the header and shows a window under it with the rows left', async ($, on) => {
  stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: Array.from({ length: 10 }, (_, i) => ({ subject: `Task ${i + 1}` })) })
  const mount = (bodyRows: number) =>
    $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'Pane', requestId: 'manage-pane', props: { ...PANE_PROPS, scroll: { offset: 0, bodyRows } } })
  // Two header rows, then a window of three of the ten task rows.
  const short = await mount(5)
  expect(await short.find({ key: 'pane-tab:task' })).toBeDefined()
  expect(await short.find({ type: 'Text', text: ' 7 more below ' })).toBeDefined()
  expect(await short.find({ key: 'pane-task:3' })).toBeDefined()
  expect(await short.find({ key: 'pane-task:4' })).toBeUndefined()
  await short.unmount()
  const tall = await mount(30)
  expect(await tall.find({ type: 'Text', text: /more (below|above)/ })).toBeUndefined()
  expect(await tall.find({ key: 'pane-task:10' })).toBeDefined()
  await tall.unmount()
  // A task going in progress is brought into the window.
  await $.tool.call({ tool: UPDATE, taskId: '9', status: 'in_progress' })
  const followed = await mount(5)
  expect(await followed.find({ key: 'pane-task:9' })).toBeDefined()
  expect(await followed.find({ key: 'pane-task:1' })).toBeUndefined()
})

test('another surface gets the whole list and scrolls it itself, with no count on a phone', async ($, on) => {
  stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: Array.from({ length: 10 }, (_, i) => ({ subject: `Task ${i + 1}` })) })
  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'manage-pane', surface, component: 'Pane', requestId: 'manage-pane', props: { ...PANE_PROPS, scroll: { offset: 0, bodyRows: 5 } } })
    for (let i = 1; i <= 10; i++) expect(await ui.find({ key: `pane-task:${i}` })).toBeDefined()
    if (surface === 'mobile') expect(await ui.find({ type: 'Text', text: /more (below|above)/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('a subject or activeForm holding a newline is drawn on one row', async ($, on) => {
  stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Two\nlines', activeForm: 'Doing\nit', status: 'in_progress' })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Two lines' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Doing it' })).toBeDefined()
})

test('a wheel tick ends a follow on the Task tab and leaves the Prompt tab without one', () => {
  const cur = { task: 0, prompt: 2, follow: 'k1' }
  const task = scrolledTop(cur, { tab: 'task', offset: 3, listRows: 20, win: 5 }, 2)
  expect(task).toEqual({ task: 5, prompt: 2 })
  expect('follow' in task).toBe(false)
  expect(scrolledTop(cur, { tab: 'prompt', offset: 2, listRows: 20, win: 5 }, 1)).toEqual({ task: 0, prompt: 3, follow: 'k1' })
})

test('paneView gives no window on a surface that is not the terminal', () => {
  const draw = { Box: 'Box', Text: 'Text', Button: 'Button' } as never
  const v = {
    columns: 44,
    scroll: { offset: 0, bodyRows: 5 },
    tab: 'task' as const,
    list: [],
    agents: {},
    loads: {},
    isHidden: false,
    isLit: false,
    picked: undefined,
    top: { task: 0, prompt: 0 },
  }
  const cbs = { onTab: () => undefined, onDoneHidden: () => undefined }
  expect(paneView(draw, EN, { ...v, surface: 'mobile' }, cbs).window).toBeUndefined()
  expect(paneView(draw, EN, { ...v, surface: 'desktop' }, cbs).window).toBeUndefined()
})
