import { expect, mock, test } from 'claude-code/testing'
import { clampOffset, paneView, regionAt, revealOffset, rowOfKey, rowsBelow, ruleParts, scrolledTop, sectionRows, sliceRows, treeRows, windowed } from '../hooks/pane'
import { EN } from '../hooks/strings'
import { START, CREATE, UPDATE, LIST, PANE_PROPS, stub, mountPane, mountRows, contextOf, AGENT_DONE, instructionStub, opening, afterRead, rows, said, MEASURE, promptTitle } from './helpers'
import { card, CARDS, MAIN, mountDock, paneRows, stub as cardStub, WRITE } from './cardFixture'
import { cells } from '../hooks/strings'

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

test('the pane shows the tasks under the Task title and the Prompt section under its own rule, no tabs', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Only task', description: 'd' })
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-tab:task' })).toBeUndefined()
  expect((await ui.find({ key: 'pane-title' }))?.text).toBe('Task 0/1')
  expect(await promptTitle(ui)).toBe('Prompt 1 (4B, 1 line)')
  expect(await ui.find({ type: 'Text', text: 'Only task' })).toBeDefined()
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md'])
  // Every section line is the pane's width; the label is ASCII.
  const rule = await ui.find({ key: 'pane-section-rule:prompt' })
  expect(rule?.text.length).toBe(PANE_PROPS.bodyColumns)
  expect(rule?.text.startsWith('── Prompt 1 (4B, 1 line) ─')).toBe(true)
})

test('the Prompt section sits at the foot, a quarter of the pane at most, its rule counting the rows past it', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  await $.session.start(START)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md'), ...['a', 'b', 'c', 'd', 'e', 'f'].map(n => afterRead(`/home/u/.claude/rules/${n}.md`))]
  await $.session.measure(MEASURE)
  await $.tool.call({ tool: CREATE, subject: 'Only task', description: 'd' })
  // 20 rows: the header 2, the Prompt section 5 (its rule and 4 of its 8 rows), the tasks the 13 left.
  const ui = await mountRows($, 20)
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md', 'rules/a.md', 'rules/b.md'])
  expect(await ui.find({ type: 'Text', text: ' 4 more below ' })).toBeDefined()
  const tree = (await ui.drawn()) as never
  expect(treeRows(tree)).toBe(20)
  expect(rowOfKey(tree, 'pane-section-rule:prompt')).toEqual({ top: 15, rows: 1 })
})

test('each later section takes what it holds up to a quarter; the first fills the rest', () => {
  expect(sectionRows(30, [3, 2])).toEqual([{ top: 2, win: 25, ruled: false }, { top: 28, win: 2, ruled: true }])
  expect(sectionRows(30, [3, 20])).toEqual([{ top: 2, win: 21, ruled: false }, { top: 24, win: 6, ruled: true }])
  // Never under the rule and one row, however short the pane.
  expect(sectionRows(5, [10, 4])).toEqual([{ top: 2, win: 1, ruled: false }, { top: 4, win: 1, ruled: true }])
  // Under five rows the later section gives way whole, rule and all: the tree never outgrows the pane.
  for (const rows of [3, 4]) {
    const placed = sectionRows(rows, [10, 4])
    expect(placed[1]).toMatchObject({ win: 0, ruled: false })
    expect(2 + placed[0]!.win).toBe(rows)
  }
  // Generalised: a third section stacks under the second.
  expect(sectionRows(40, [3, 2, 30])).toEqual([{ top: 2, win: 25, ruled: false }, { top: 28, win: 2, ruled: true }, { top: 31, win: 9, ruled: true }])
})

test('a wheel tick moves the section under the pointer, its rule included; a key moves the first', () => {
  const s = { regions: [{ id: 'task' as const, top: 2, offset: 0, listRows: 30, win: 13 }, { id: 'prompt' as const, top: 16, offset: 0, listRows: 8, win: 4 }] }
  expect(regionAt(s, undefined)?.id).toBe('task')
  expect(regionAt(s, 0)?.id).toBe('task')
  expect(regionAt(s, 14)?.id).toBe('task')
  expect(regionAt(s, 15)?.id).toBe('prompt')
  expect(regionAt(s, 19)?.id).toBe('prompt')
  expect(regionAt(s, 40)?.id).toBe('prompt')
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
  // A three-row window.
  expect(windowed(tree, 3, 0)).toMatchObject({ offset: 0, win: 3, listRows: 10, above: 0, below: 7 })
  expect(windowed(tree, 3, 4)).toMatchObject({ offset: 4, above: 4, below: 3 })
  expect(windowed(tree, 3, 0, 'k9')).toMatchObject({ offset: 7, above: 7, below: 0 })
  expect(windowed(tree, 28, 4)).toMatchObject({ offset: 0, above: 0, below: 0, view: tree })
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
  // Two header rows, a window of three of the ten task rows, and the Handoff and Prompt sections' two each.
  const short = await mount(9)
  expect(await short.find({ key: 'pane-title' })).toBeDefined()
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
  const followed = await mount(9)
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

test('a wheel tick ends a follow in the Task section and leaves the Prompt section without one', () => {
  const cur = { task: 0, handoff: 1, prompt: 2, follow: 'k1' }
  const task = scrolledTop(cur, { id: 'task', top: 2, offset: 3, listRows: 20, win: 5 }, 2)
  expect(task).toEqual({ task: 5, handoff: 1, prompt: 2 })
  expect('follow' in task).toBe(false)
  expect(scrolledTop(cur, { id: 'prompt', top: 9, offset: 2, listRows: 20, win: 5 }, 1)).toEqual({ task: 0, handoff: 1, prompt: 3, follow: 'k1' })
  // The Handoff section scrolls by the wheel alone, like Prompt, and keeps the follow.
  expect(scrolledTop(cur, { id: 'handoff', top: 7, offset: 1, listRows: 9, win: 3 }, 2)).toEqual({ task: 0, handoff: 3, prompt: 2, follow: 'k1' })
})

test('paneView gives no window on a surface that is not the terminal', () => {
  const draw = { Box: 'Box', Text: 'Text', Button: 'Button' } as never
  const v = {
    columns: 44,
    scroll: { offset: 0, bodyRows: 5 },
    list: [],
    agents: {},
    loads: {},
    cards: [],
    now: 0,
    isHidden: false,
    isLit: false,
    picked: undefined,
    top: { task: 0, handoff: 0, prompt: 0 },
  }
  const cbs = { onDoneHidden: () => undefined }
  expect(paneView(draw, EN, { ...v, surface: 'mobile' }, cbs).window).toBeUndefined()
  expect(paneView(draw, EN, { ...v, surface: 'desktop' }, cbs).window).toBeUndefined()
})

// ---- the three sections at the dock's 44 columns ----

const PLAN_TITLE = '핸드오프를 pane으로 합치는 작업 마무리하기'
const PLAN_FILE = `${CARDS}/2026-10-11-merge.md`
const PLAN = card({ title: PLAN_TITLE, status: 'hold' }) + '- [x] 카드 코드 옮기기\n- [x] 밴드 걷어내기\n- [ ] 체크리스트를 Task로 펼치기\n- [ ] 문서 고치기\n'
const OTHERS = {
  [`${CARDS}/2026-10-09-release.md`]: card({ title: 'Release notes for the next tag' }),
  [`${CARDS}/2026-10-06-windows.md`]: card({ title: 'Windows 경로 점검' }),
}

test('at 44 columns a card’s tasks sit under its header row, loose tasks after them, and the Handoff section lists the open cards', async ($, on) => {
  cardStub(on, { files: { [PLAN_FILE]: PLAN, ...OTHERS } })
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'Task without a card' }, { subject: 'Done without a card' }] })
  await $.tool.call({ tool: UPDATE, taskId: '2', status: 'completed' })
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  await $.agent.spawn({ prompt: 'p', subagentType: 'implementer', description: '#3 unfold the checklist' } as never)
  const ui = await mountDock($, 24)
  const drawn = await paneRows(ui)
  expect(drawn).toEqual([
    'Task 1/4                        [all] [open]',
    '────────────────────────────────────────────',
    '▾ 핸드오프를 pane으로 합치는 작업 마무…  2/4',
    '  ◐ #3 체크리스트를 Task로 펼치기',
    '    ◐ implementer Sonnet 5.5  ~/repo',
    '      unfold the checklist · 0s',
    '  ○ #4 문서 고치기',
    '○ #1 Task without a card',
    '✓ #2 Done without a card',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '── Handoff 3 ───────────────────────────────',
    '● 핸드오프를 pane으로 합치는 작업 …  0d hold',
    '  Release notes for the next tag     2d open',
    '  Windows 경로 점검                  5d open',
    '── Prompt 0 ────────────────────────────────',
    'None loaded yet.',
  ])
  for (const r of drawn) expect(cells(r)).toBeLessThanOrEqual(44)
  // The header row is no task: j/k walk the card's tasks, then the loose ones.
  expect(await ui.find({ key: `pane-card:${PLAN_FILE}` })).toBeDefined()
  // Under [open] a group with no task left to show draws no header; the count stays the card's.
  await $.tool.call({ tool: UPDATE, updates: [{ taskId: '3', status: 'completed' }, { taskId: '4', status: 'completed' }] })
  expect((await paneRows(ui))[2]).toBe('▾ 핸드오프를 pane으로 합치는 작업 마무…  4/4')
  await ui.unmount()
  const open = await mountDock($, 24)
  await open.press({ key: 'filter-open' })
  expect((await paneRows(open)).slice(0, 4)).toEqual(['Task 3/4                        [all] [open]', '────────────────────────────────────────────', '○ #1 Task without a card', ''])
})

test('at 44 columns a workspace with no open card draws the Handoff rule and one line', async ($, on) => {
  cardStub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: CREATE, subject: '카드 없는 작업' })
  const shown = async (rows: number) => {
    const ui = await mountDock($, rows)
    const drawn = await paneRows(ui)
    await ui.unmount()
    return drawn
  }
  expect(await shown(9)).toEqual([
    'Task 0/1',
    '────────────────────────────────────────────',
    '○ #1 카드 없는 작업',
    '',
    '',
    '── Handoff 0 ───────────────────────────────',
    'No open cards.',
    '── Prompt 0 ────────────────────────────────',
    'None loaded yet.',
  ])
})

test('at 44 columns a pane too short drops the Prompt section first, then Handoff; the tasks stay; Handoff is cut at a quarter with its count', async ($, on) => {
  cardStub(on, { files: { [PLAN_FILE]: PLAN, ...OTHERS } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const shown = async (rows: number) => {
    const ui = await mountDock($, rows)
    const drawn = await paneRows(ui)
    await ui.unmount()
    return drawn
  }
  // Six rows: the header's two, two task rows, Handoff's rule and one card; no room for Prompt.
  expect(await shown(6)).toEqual([
    'Task 0/2',
    '──────────────────────────── 1 more below ──',
    '▾ 핸드오프를 pane으로 합치는 작업 마무…  2/4',
    '  ◐ #1 체크리스트를 Task로 펼치기',
    '── Handoff 3 ─────────────── 2 more below ──',
    '● 핸드오프를 pane으로 합치는 작업 …  0d hold',
  ])
  // Four rows: Handoff goes too.
  expect(await shown(4)).toEqual([
    'Task 0/2',
    '──────────────────────────── 1 more below ──',
    '▾ 핸드오프를 pane으로 합치는 작업 마무…  2/4',
    '  ◐ #1 체크리스트를 Task로 펼치기',
  ])
  // Twelve rows: a quarter is three, so Handoff shows its rule and two of its three cards.
  const twelve = await shown(12)
  expect(twelve.slice(7)).toEqual([
    '── Handoff 3 ─────────────── 1 more below ──',
    '● 핸드오프를 pane으로 합치는 작업 …  0d hold',
    '  Release notes for the next tag     2d open',
    '── Prompt 0 ────────────────────────────────',
    'None loaded yet.',
  ])
})

test('pressing a card’s title, on its group header or in the Handoff section, copies the card file’s path', async ($, on) => {
  cardStub(on, { files: { [PLAN_FILE]: PLAN, ...OTHERS } })
  const copied: string[] = []
  on('ui.copy', async ($, e) => {
    copied.push(e.text)
    return { value: { isCopied: true as const } }
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const ui = await mountDock($, 24)
  await ui.press({ key: `copy-group:${PLAN_FILE}` })
  await ui.press({ key: 'copy-card:2026-10-09-release.md' })
  expect(copied).toEqual([PLAN_FILE, `${CARDS}/2026-10-09-release.md`])
})
