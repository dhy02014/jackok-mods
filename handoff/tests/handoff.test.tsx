import { expect, test } from 'claude-code/testing'

import { absDir, cardAge, cardText, freeName, isNoProject, isPath, isStale, parseCard, rootOf, shownDir } from '../hooks/cards'
import { cells } from '../hooks/cells'
import { NEXT_CELLS, TITLE_CELLS, TOOLS, toolsFor } from '../hooks/spec'
import { BAND, card, CARDS, CLOSED, HELD_LOAD, HOME, LIST, MAIN, NOW, onlyGit, OTHER, said, stub, WENT_THROUGH, WORKTREE, WRITE } from './fixture'

// ---- the card format ----

test('shownDir puts ~ in front of a card folder under home and leaves the rest as given', () => {
  expect(shownDir(MAIN, HOME)).toBe('~/repo/handoff')
  expect(shownDir('/srv/repo', HOME)).toBe('/srv/repo/handoff')
  expect(shownDir(MAIN, undefined)).toBe(`${MAIN}/handoff`)
})

test('absDir gives the card folder absolute with / separators, a Windows root included', () => {
  expect(absDir(MAIN)).toBe(CARDS)
  expect(absDir('C:\\Users\\u\\repo')).toBe('C:/Users/u/repo/handoff')
})

test('isPath takes a ~-prefixed, POSIX or Windows absolute path and nothing relative', () => {
  for (const p of ['~', '~/plans/x.md', '/srv/x.md', 'C:\\x.md', 'c:/x.md', '\\\\host\\share\\x.md']) expect(isPath(p)).toBe(true)
  for (const p of ['plans/x.md', './x.md', '~other/x.md', 'x.md', '']) expect(isPath(p)).toBe(false)
})

test('a valid card parses, comments and quotes stripped, and writes back the same', () => {
  const text =
    '---\ntitle: "Fix: the band"\nstatus: hold            # open | hold\nnext: Read the types\nsummary: "Half done: the rule"\ndoc: ~/repo/plans/x.md\n---\nBody line\n'
  const c = parseCard('2026-10-01-fix-band.md', text)
  expect(c).toEqual({
    file: '2026-10-01-fix-band.md',
    title: 'Fix: the band',
    status: 'hold',
    next: 'Read the types',
    summary: 'Half done: the rule',
    doc: '~/repo/plans/x.md',
    body: 'Body line',
  })
  expect(parseCard(c!.file, cardText(c!))).toEqual(c)
  expect(cardText(c!)).not.toContain('updated')
})

test('a malformed card is skipped, never thrown', () => {
  expect(parseCard('a.md', 'no frontmatter at all')).toBeUndefined()
  expect(parseCard('a.md', '---\ntitle: x\nnext: y\n')).toBeUndefined() // unclosed
  expect(parseCard('a.md', card({ title: 'x', status: 'done' }))).toBeUndefined()
  expect(parseCard('a.md', '---\ntitle: x\n---\n')).toBeUndefined() // no next
  expect(parseCard('a.md', '---\n: : :\n[[[\n---\n')).toBeUndefined()
})

test('a card missing its optional fields parses with none of them; old `updated` and `workspaces` lines are ignored', () => {
  const c = parseCard('a.md', '---\ntitle: T\nworkspaces: [~/x]\nnext: N\nupdated: 2026-10-01\n---')
  expect(c).toEqual({ file: 'a.md', title: 'T', status: 'open', next: 'N', body: '' })
  // An older card's `on-hold` reads as `hold`, and is written back as `hold`.
  const old = parseCard('b.md', card({ title: 'T', status: 'on-hold' }))
  expect(old?.status).toBe('hold')
  expect(cardText(old!)).toContain('status: hold\n')
})

// ---- the workspace ----

test('a worktree resolves to its main checkout', () => {
  expect(rootOf(`${MAIN}/.git\n${MAIN}\n`)).toBe(MAIN)
  expect(rootOf(`${MAIN}/.git\n${WORKTREE}\n`)).toBe(MAIN)
  // A submodule's common dir is not named .git: its toplevel stands.
  expect(rootOf(`${MAIN}/.git/modules/sub\n${MAIN}/sub\n`)).toBe(`${MAIN}/sub`)
})

// ---- staleness ----

test('a card’s age counts from its file’s mtime, the filename’s date only when no mtime came; stale past 14 days', () => {
  const c = parseCard('2026-08-01-x.md', card({ title: 'x' }))!
  // Edited at 23:00 on 10-09: two days, not the seventy-one since it was created.
  expect(cardAge({ ...c, mtimeMs: new Date(2026, 9, 9, 23).getTime() }, NOW)).toBe(2)
  expect(cardAge({ ...c, mtimeMs: NOW }, NOW)).toBe(0)
  expect(cardAge(c, NOW)).toBe(71)
  expect(isStale({ ...c, mtimeMs: new Date(2026, 8, 27, 12).getTime() }, NOW)).toBe(false)
  expect(isStale({ ...c, mtimeMs: new Date(2026, 8, 26, 12).getTime() }, NOW)).toBe(true)
})

test('the band: matching cards over what sits below, stale age in yellow, hold dim, [more] shows all, /handoff hides and shows it', async ($, on) => {
  stub(on, {
    files: {
      [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }),
      [`${CARDS}/2026-09-20-b.md`]: card({ title: 'Old' }),
      [`${CARDS}/2026-10-09-c.md`]: card({ title: 'Held', status: 'hold' }),
      [`${CARDS}/2026-10-08-d.md`]: card({ title: 'Fourth' }),
      [`${OTHER}/handoff/2026-10-08-e.md`]: card({ title: 'Elsewhere' }),
      [`${CARDS}/broken.md`]: 'not a card',
    },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  // Past three cards the last row ends in a button naming the hidden count; the rule gives way to the filter buttons.
  // The rule's label is its fold button; the rule gives way to the filter buttons beside it: 2 cells of gap, then 19 of buttons.
  expect(await ui.find({ type: 'Text', text: ` ${'─'.repeat(60 - 2 - 19 - 11)}` })).toBeDefined()
  // The rule's row holds the title and the three filter buttons, the last card row the expand button;
  // each card's text is a copy button between them.
  expect((await ui.findAll({ type: 'Button' })).map(b => b.props.label)).toEqual([
    'handoff', '[all]', '[open]', '[hold]',
    '#1 Fresh — next of Fresh', '#2 Fourth — next of Fourth', '#3 Old — next of Old', '[more +1]',
  ])
  // Rows are numbered in the order shown: newest open card first.
  expect(await ui.find({ type: 'Text', text: '#1 Fresh — next of Fresh' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '#2 Fourth — next of Fourth' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '#3 Old — next of Old' })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: ' 21 days' }))?.props.color).toBe('yellow')
  // A fresh card's age is yellow too, and singular.
  expect((await ui.find({ type: 'Text', text: ' 1 day' }))?.props.color).toBe('yellow')
  // Each age is followed by the card's status.
  const open = await ui.findAll({ type: 'Text', text: ' [open]' })
  expect(open.map(t => t.props.color)).toEqual(['green', 'green', 'green'])
  expect((await ui.find({ type: 'Text', text: '#1 Fresh — next of Fresh' }))?.props.dimColor).not.toBe(true)
  // On-hold sorts after open, so it is the one past the three shown.
  expect(await ui.find({ type: 'Text', text: /Held/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Elsewhere/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()

  // The last row's [more]/[less] button shows every matching card, and collapses them back.
  await ui.press({ key: 'expand' })
  const all = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect((await all.find({ type: 'Text', text: '#4 Held — next of Held' }))?.props.dimColor).toBe(true)
  // A row spells its status as the filter button does.
  expect((await all.find({ type: 'Text', text: ' [hold]' }))?.props.color).toBe('magenta')
  // Same width in both states, so the button stays under the pointer.
  expect((await all.findAll({ type: 'Button' })).filter(b => !String(b.key).startsWith('copy-')).map(b => b.props.label)).toEqual([
    'handoff', '[all]', '[open]', '[hold]', '[less -1]',
  ])
  expect(await all.find({ type: 'Text', text: /Elsewhere/ })).toBeUndefined()
  await all.press({ key: 'expand' })
  const less = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(await less.find({ type: 'Text', text: /Held/ })).toBeUndefined()

  expect(
    await $.command.run({ command: 'handoff', args: '', origin: { kind: 'composer' }, presentation: {} as never }),
  ).toMatchObject({ text: 'Handoff band hidden.' })
  const hidden = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(await hidden.find({ key: 'fold' })).toBeUndefined()
  expect(await hidden.find({ type: 'Text', text: /──/ })).toBeUndefined()
  expect(await hidden.find({ type: 'Text', text: /Fresh/ })).toBeUndefined()
  expect(await hidden.find({ type: 'Text', text: 'below' })).toBeDefined()
  // Run again, the band is back.
  expect(
    await $.command.run({ command: 'handoff', args: '', origin: { kind: 'composer' }, presentation: {} as never }),
  ).toMatchObject({ text: 'Handoff band shown.' })
  const shown = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect((await shown.find({ key: 'fold' }))?.props.label).toBe('handoff')
})

test('expanded past five cards, [^]/[v] page a five-row window, clamped at the ends; collapsing starts it over', async ($, on) => {
  const files: Record<string, string> = {}
  for (let d = 1; d <= 12; d++) files[`${CARDS}/2026-09-${String(30 - d)}-c${d}.md`] = card({ title: `Card${d}` })
  stub(on, { files })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const mount = () => $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  // Each card's copy button left out: only the band's controls.
  const labels = async (ui: Awaited<ReturnType<typeof mount>>) =>
    (await ui.findAll({ type: 'Button' })).filter(b => !String(b.key).startsWith('copy-')).map(b => b.props.label)
  const dims = async (ui: Awaited<ReturnType<typeof mount>>) =>
    [await ui.find({ key: 'page-up' }), await ui.find({ key: 'page-down' })].map(b => b?.props.dimColor === true)

  let ui = await mount()
  // Folded: no page buttons, the expand button as before.
  expect((await labels(ui)).slice(4)).toEqual(['[more +9]'])
  await ui.press({ key: 'expand' })

  ui = await mount()
  expect((await labels(ui)).slice(4)).toEqual(['[^]', '[v]', '[less -9]'])
  expect(await ui.find({ type: 'Text', text: '1-5/12 ' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^#5 Card5/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^#6 / })).toBeUndefined()
  // [^] and [v] end their rows at the right edge: no padding after them (the filters' one-space gaps aside).
  expect(await ui.findAll({ type: 'Text', text: /^ {2,}$/ })).toHaveLength(0)
  // On the first page [^] has nowhere to go.
  expect(await dims(ui)).toEqual([true, false])

  await ui.press({ key: 'page-down' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: '6-10/12 ' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^#6 Card6/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^#5 / })).toBeUndefined()
  expect(await dims(ui)).toEqual([false, false])

  // The last page stops at the last five, and [v] dims.
  await ui.press({ key: 'page-down' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: '8-12/12 ' })).toBeDefined()
  expect(await dims(ui)).toEqual([false, true])
  await ui.press({ key: 'page-down' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: '8-12/12 ' })).toBeDefined()

  await ui.press({ key: 'page-up' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: '3-7/12 ' })).toBeDefined()

  // Folding and expanding again starts on the first page.
  await ui.press({ key: 'expand' })
  ui = await mount()
  await ui.press({ key: 'expand' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: '1-5/12 ' })).toBeDefined()
})

test('hold rows are dimmed; with no matching card the band still shows its rule and one dim row', async ($, on) => {
  stub(on, {
    files: { [`${CARDS}/2026-10-09-c.md`]: card({ title: 'Held', status: 'hold' }) },
    cwd: `${HOME}/elsewhere`,
  })
  await $.session.start({ cwd: `${HOME}/elsewhere`, surface: 'terminal', isInteractive: true })
  let ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  // Shown with nothing to list reads apart from hidden: the rule and filters stay, no card row.
  expect((await ui.find({ key: 'fold' }))?.props.label).toBe('handoff')
  expect((await ui.find({ type: 'Text', text: 'No cards.' }))?.props.dimColor).toBe(true)
  expect(await ui.find({ type: 'Text', text: /^#\d/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()

  // EnterWorktree moves the cwd: the worktree matches its main checkout's cards. The
  // session's cwd is left stale here, so only the event's new_cwd can find them.
  await $.classic.CwdChanged({ old_cwd: `${HOME}/elsewhere`, new_cwd: WORKTREE })
  ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect((await ui.find({ type: 'Text', text: '#1 Held — next of Held' }))?.props.dimColor).toBe(true)
})

test('a band drawn over a view never loaded, as a /clear leaves it, loads the cards itself', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  // No session.start and no turn: the state a /clear leaves is the empty one.
  await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: '#1 Fresh — next of Fresh' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'No cards.' })).toBeUndefined()
})

test('each filter button sets its filter directly, keeps each card’s number, and /handoff sets it', async ($, on) => {
  stub(on, {
    files: {
      [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }),
      [`${CARDS}/2026-10-09-c.md`]: card({ title: 'Held', status: 'hold' }),
    },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const mount = () => $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  // Only the active filter's button is drawn at full strength.
  const active = async () => (await ui.findAll({ type: 'Button' })).filter(b => b.props.dimColor === false).map(b => b.props.label)
  let ui = await mount()
  expect(await ui.find({ type: 'Text', text: '#2 Held — next of Held' })).toBeDefined()
  expect(await active()).toEqual(['[all]'])

  // Hold is one press away, not two.
  await ui.press({ key: 'filter-hold' })
  ui = await mount()
  expect((await ui.find({ key: 'fold' }))?.props.label).toBe('handoff: hold')
  expect(await active()).toEqual(['[hold]'])
  // Filtered, the card keeps the number it has among all cards.
  expect(await ui.find({ type: 'Text', text: '#2 Held — next of Held' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Fresh/ })).toBeUndefined()

  await ui.press({ key: 'filter-open' })
  ui = await mount()
  expect((await ui.find({ key: 'fold' }))?.props.label).toBe('handoff: open')
  expect(await active()).toEqual(['[open]'])
  expect(await ui.find({ type: 'Text', text: '#1 Fresh — next of Fresh' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Held/ })).toBeUndefined()

  await ui.press({ key: 'filter-all' })
  ui = await mount()
  expect(await active()).toEqual(['[all]'])

  const run = (args: string) => $.command.run({ command: 'handoff', args, origin: { kind: 'composer' }, presentation: {} as never })
  expect(await run('hold')).toMatchObject({ text: 'Handoff band shows hold cards.' })
  ui = await mount()
  expect((await ui.find({ key: 'fold' }))?.props.label).toBe('handoff: hold')
  expect(await run('bogus')).toMatchObject({ text: 'Unknown filter "bogus": use open, hold or all.' })
  expect(await run('all')).toMatchObject({ text: 'Handoff band shows every card.' })
})

test('a filter that matches nothing keeps a dim row under the buttons', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'handoff', args: 'hold', origin: { kind: 'composer' }, presentation: {} as never })
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'No hold cards.' })).toBeDefined()
  expect((await ui.findAll({ type: 'Button' })).map(b => b.props.label)).toEqual(['handoff: hold', '[all]', '[open]', '[hold]'])
})

test('pressing the rule’s title folds the band to its full-width rule, and again brings every row back', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const mount = () => $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  let ui = await mount()
  await ui.press({ key: 'fold' })
  ui = await mount()
  // Folded: the rule runs the full width, its title the only button; no card row, what sits below stays.
  expect(await ui.find({ type: 'Text', text: ` ${'─'.repeat(60 - 11)}` })).toBeDefined()
  expect((await ui.findAll({ type: 'Button' })).map(b => b.props.label)).toEqual(['handoff'])
  expect(await ui.find({ type: 'Text', text: /Fresh/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
  await ui.press({ key: 'fold' })
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: '#1 Fresh — next of Fresh' })).toBeDefined()
})

test('pressing a card row copies the card file’s full path, file name included', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  const copied: string[] = []
  on('ui.copy', async ($, e) => {
    copied.push(e.text)
    return { value: { isCopied: true as const } }
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  await ui.press({ key: 'copy-2026-10-10-a.md' })
  expect(copied).toEqual([`${CARDS}/2026-10-10-a.md`])
})

// The user's row #3 under 1.1.2: its age and status went past the terminal's edge.
const LONG_TITLE = '개인 mods → 공개 jackok-mods 전환 마무리'
const LONG_NEXT =
  '사용자가 `! cp ~/.claude/settings.darwin.json ~/.claude/settings.json`로 live 설정을 동기화하면 jackok-mods를 GitHub 소스로 다시 받고 spawn-gate@khko-mods를 설치한 뒤 `/reload-plugins`로 실동작 확인'
const longCard = (file: string, title = LONG_TITLE) => cardText({ file, title, status: 'open', next: LONG_NEXT, body: '' })

test('a long card stays one row: its text is cut by cells so the age and status fit inside bodyColumns', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: longCard('2026-10-10-a.md') } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  for (const columns of [40, 80, 170]) {
    const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: columns } })
    const text = String((await ui.find({ key: 'copy-2026-10-10-a.md' }))?.props.label)
    expect(text.startsWith('#1 ')).toBe(true)
    expect(text.endsWith('…')).toBe(true)
    expect(await ui.find({ type: 'Text', text: ' 1 day' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: ' [open]' })).toBeDefined()
    // Indent, the card text, ` 1 day` and ` [open]`: never past the band's width.
    expect(2 + cells(text) + cells(' 1 day') + cells(' [open]')).toBeLessThanOrEqual(columns)
    expect(2 + cells(text) + cells(' 1 day') + cells(' [open]')).toBeGreaterThan(columns - 2)
    // At 80 and 170 the title stays whole and next gives way; at 40 the title is cut too.
    if (columns >= 80) expect(text.startsWith(`#1 ${LONG_TITLE} — `)).toBe(true)
    else expect(text).not.toContain(' — ')
  }
})

test('the tightest row, the last one with [more +N], is cut so its age, status and button fit', async ($, on) => {
  const files: Record<string, string> = {}
  for (const n of [1, 2, 3, 4]) files[`${CARDS}/2026-10-02-c${n}.md`] = longCard(`2026-10-02-c${n}.md`)
  stub(on, { files })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  for (const columns of [80, 170]) {
    const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: columns } })
    const rows = (await ui.findAll({ type: 'Button' })).filter(b => String(b.key).startsWith('copy-')).map(b => String(b.props.label))
    expect(rows).toHaveLength(3)
    expect(await ui.findAll({ type: 'Text', text: ' 9 days' })).toHaveLength(3)
    expect(await ui.find({ key: 'expand' })).toBeDefined()
    // Indent, text, age, status, then one cell and `[more +1]`.
    expect(2 + cells(rows[2]!) + cells(' 9 days') + cells(' [open]') + 1 + cells('[more +1]')).toBeLessThanOrEqual(columns)
    expect(2 + cells(rows[0]!) + cells(' 9 days') + cells(' [open]')).toBeLessThanOrEqual(columns)
    expect(cells(rows[2]!)).toBeLessThan(cells(rows[0]!))
  }
})

test('on a narrow band the title is cut so the rule row stays bodyColumns wide', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'handoff', args: 'hold', origin: { kind: 'composer' }, presentation: {} as never })
  let ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: 35 } })
  // 35 - 2 gap - 19 filters = 14 cells: `── ` + a 10-cell title + ` `.
  expect((await ui.find({ key: 'fold' }))?.props.label).toBe('handoff: h')
  expect(await ui.find({ type: 'Text', text: ' ' })).toBeDefined()
  await ui.press({ key: 'fold' })
  // Folded, the rule takes every cell: 8 = `── ` + a 4-cell title + ` `.
  ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: 8 } })
  expect((await ui.find({ key: 'fold' }))?.props.label).toBe('hand')
})

// ---- the tools ----

test('an over-long title or next is denied on create and update, naming the field, its width and the limit; nothing is written', async ($, on) => {
  const { files } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: LONG_TITLE + ' 정리', next: 'Run the tests' }))).toBe(
    `card: title is ${cells(LONG_TITLE + ' 정리')} cells wide; the limit is ${TITLE_CELLS} (a Hangul or CJK character is 2). Write it shorter.`,
  )
  expect(said(await $.tool.call({ tool: WRITE, title: 'Short', next: LONG_NEXT }))).toContain(
    `card: next is ${cells(LONG_NEXT)} cells wide; the limit is ${NEXT_CELLS}`,
  )
  expect([...files.keys()].filter(p => p.startsWith(`${CARDS}/`))).toEqual([])

  expect(said(await $.tool.call({ tool: WRITE, title: 'Short', next: 'Run the tests' }))).toBe('Created /home/u/repo/handoff/2026-10-11-short.md\nslug: short')
  const before = files.get(`${CARDS}/2026-10-11-short.md`)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'short', next: LONG_NEXT }))).toContain('card: next is')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'short', title: '가'.repeat(21) }))).toContain('card: title is 42 cells wide')
  expect(files.get(`${CARDS}/2026-10-11-short.md`)).toBe(before)
})

test('a card already wider than the caps still lists, draws, and takes an update that leaves its text alone', async ($, on) => {
  const file = '2026-10-10-long.md'
  const { files } = stub(on, { files: { [`${CARDS}/${file}`]: longCard(file) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[open] ${LONG_TITLE} — ${CARDS}/${file}`)
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(String((await ui.find({ key: `copy-${file}` }))?.props.label)).toMatch(/^#1 개인 mods/)
  // Fields left out, or repeated as the card has them, are not new text: no cap applies.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'long', status: 'hold' }))).toBe(`Updated ${CARDS}/${file}\nslug: long`)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'long', title: LONG_TITLE, next: LONG_NEXT, summary: 'x' }))).toBe(
    `Updated ${CARDS}/${file}\nslug: long`,
  )
  expect(parseCard(file, files.get(`${CARDS}/${file}`)!)).toMatchObject({ next: LONG_NEXT, status: 'hold', summary: 'x' })
  // New text for that field is held to the cap.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'long', next: `${LONG_NEXT} 추가` }))).toContain('card: next is')
})

test('write → update → list → close: the card on disk and the tool results agree', async ($, on) => {
  const { files, session, runs } = stub(on, { cwd: WORKTREE })
  await $.session.start({ cwd: WORKTREE, surface: 'terminal', isInteractive: true })

  expect(said(await $.tool.call({ tool: WRITE, title: 'Port the band', next: 'Write the tests', body: '## State\nhalf done' }))).toBe(
    'Created /home/u/repo/handoff/2026-10-11-port-the-band.md\nslug: port-the-band',
  )
  const path = `${CARDS}/2026-10-11-port-the-band.md`
  // From a worktree the card lands in the main checkout's handoff/.
  expect(parseCard('2026-10-11-port-the-band.md', files.get(path)!)).toMatchObject({
    status: 'open',
    body: '## State\nhalf done',
  })
  expect(files.get(path)).not.toContain('workspaces')
  // A second card of the same title gets a slug of its own rather than overwriting.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Port the band', next: 'x' }))).toBe(
    'Created /home/u/repo/handoff/2026-10-11-port-the-band-2.md\nslug: port-the-band-2',
  )

  expect(
    said(
      await $.tool.call({
        tool: WRITE,
        slug: 'port-the-band',
        next: 'Run the tests',
        summary: 'Rule done,\nrows left',
        status: 'hold',
        doc: `${MAIN}/plans/x.md`,
      }),
    ),
  ).toBe('Updated /home/u/repo/handoff/2026-10-11-port-the-band.md\nslug: port-the-band')
  expect(parseCard('f', files.get(path)!)).toMatchObject({
    title: 'Port the band',
    next: 'Run the tests',
    summary: 'Rule done, rows left',
    status: 'hold',
    doc: '~/repo/plans/x.md',
    body: '## State\nhalf done',
  })

  // One line per card: status, title and the absolute path the model can Read, then the doc;
  // no summary, next or age, and never a `~` path.
  const listed = said(await $.tool.call({ tool: LIST }))
  expect(listed).toBe(
    `[open] Port the band — ${CARDS}/2026-10-11-port-the-band-2.md\n` +
      `[hold] Port the band — ${CARDS}/2026-10-11-port-the-band.md (doc: ${MAIN}/plans/x.md)`,
  )
  expect(listed).not.toContain('~')
  // "" clears the summary.
  await $.tool.call({ tool: WRITE, slug: 'port-the-band', summary: '' })
  expect(parseCard('f', files.get(path)!)?.summary).toBeUndefined()

  const before = files.get(path)
  // done moves the card as it is: the other fields of the call are ignored. Its doc was never written.
  expect(said(await $.tool.call({ tool: WRITE, slug: '2026-10-11-port-the-band.md', status: 'done', next: 'ignored' }))).toBe(
    'Closed /home/u/repo/handoff/2026-10-11-port-the-band.md into /home/u/repo/handoff/closed/2026-10-11-port-the-band.md\n' +
      'Left its doc ~/repo/plans/x.md in place: not found.',
  )
  expect(files.has(path)).toBe(false)
  expect(files.get(`${CLOSED}/2026-10-11-port-the-band.md`)).toBe(before)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'port-the-band', status: 'done' }))).toMatch(/No handoff card "port-the-band"/)
  await $.tool.call({ tool: WRITE, slug: 'port-the-band-2', status: 'done' })
  // The closed/ folder is not a card, and neither is anything in it.
  expect(said(await $.tool.call({ tool: LIST }))).toBe('No handoff cards for this workspace.')
  // No .gitignore is touched, nothing is removed.
  expect(files.has(`${MAIN}/.gitignore`)).toBe(false)
  expect(onlyGit(runs)).toBe(true)

  // Another repo's cards are never this workspace's.
  files.set(`${OTHER}/handoff/2026-10-01-other.md`, card({ title: 'Other' }))
  expect(said(await $.tool.call({ tool: LIST }))).toBe('No handoff cards for this workspace.')
  // Outside a repo the session's directory is the workspace.
  session.cwd = `${HOME}/elsewhere`
  expect(said(await $.tool.call({ tool: LIST }))).toBe('No handoff cards for this workspace.')
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n' }))).toBe('Created /home/u/elsewhere/handoff/2026-10-11-t.md\nslug: t')
  expect(files.has(`${HOME}/elsewhere/handoff/2026-10-11-t.md`)).toBe(true)
})

test('freeName keeps the name when free, else numbers the stem before its extension', () => {
  expect(freeName('a.md', new Set())).toBe('a.md')
  expect(freeName('a.md', new Set(['a.md', 'a-2.md']))).toBe('a-3.md')
  expect(freeName('notes', new Set(['notes']))).toBe('notes-2')
  expect(freeName('.env', new Set(['.env']))).toBe('.env-2')
})

test('create never writes over a file in handoff/: an unreadable one is skipped, named by list, and refused by key', async ($, on) => {
  const BROKEN = `${CARDS}/2026-10-11-port.md`
  const { files } = stub(on, {
    files: { [BROKEN]: 'not a card', [`${CARDS}/2026-10-11-hidden.md`]: card({ title: 'Hidden' }) },
    unlisted: [`${CARDS}/2026-10-11-hidden.md`],
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Port', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-port-2.md\nslug: port-2')
  expect(files.get(BROKEN)).toBe('not a card')
  // `port` names the unreadable file, by slug or by filename: refused, never created over it.
  for (const slug of ['port', '2026-10-11-port.md']) {
    expect(said(await $.tool.call({ tool: WRITE, slug, title: 'Port', next: 'n' }))).toBe(
      'card: ~/repo/handoff/2026-10-11-port.md exists but is not a readable card; fix or rename it.',
    )
  }
  expect(said(await $.tool.call({ tool: WRITE, slug: 'port-2', next: 'm' }))).toBe('Updated /home/u/repo/handoff/2026-10-11-port-2.md\nslug: port-2')
  expect(files.get(BROKEN)).toBe('not a card')
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[open] Port — ${CARDS}/2026-10-11-port-2.md\n[unreadable] ${BROKEN}`)
  // A file the listing missed is still not written over.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Hidden', next: 'n' }))).toBe(
    'card: ~/repo/handoff/2026-10-11-hidden.md already exists; no card written.',
  )
  expect(files.get(`${CARDS}/2026-10-11-hidden.md`)).toBe(card({ title: 'Hidden' }))
})

// Another session writes the same card file between this call's read and its write.
test('an update loses to another session’s write since the card was read: refused, their text kept', async ($, on) => {
  const SEEN = `${CARDS}/2026-10-10-seen.md`
  const { files, race, put } = stub(on, { files: { [SEEN]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  race.at = () => put(SEEN, card({ title: 'Theirs' }))
  expect(said(await $.tool.call({ tool: WRITE, slug: 'seen', next: 'mine' }))).toBe(
    'card: ~/repo/handoff/2026-10-10-seen.md changed since it was read, likely in another session; no card written. Call it again.',
  )
  expect(parseCard('f', files.get(SEEN)!)?.title).toBe('Theirs')
  // Called again, it updates the card as it now is.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'seen', next: 'mine' }))).toBe(`Updated ${SEEN}\nslug: seen`)
  expect(parseCard('f', files.get(SEEN)!)).toMatchObject({ title: 'Theirs', next: 'mine' })
})

test('a create whose file another session wrote after the check is refused, their file kept', async ($, on) => {
  const NEW = `${CARDS}/2026-10-11-new.md`
  const { files, race, put } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  race.at = () => put(NEW, card({ title: 'Theirs' }))
  expect(said(await $.tool.call({ tool: WRITE, title: 'New', next: 'n' }))).toBe('card: ~/repo/handoff/2026-10-11-new.md already exists; no card written.')
  expect(parseCard('f', files.get(NEW)!)?.title).toBe('Theirs')
})

test('a language setting leaves the mod’s own text English; only the card spec asks for that language', { options: { hold_on_exit: true } }, async ($, on) => {
  const { registered } = stub(on, { dirty: 1, language: 'korean', files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  on('command.run', () => ({ text: 'core' }))
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(registered).toEqual([
    { name: '/handoff', description: 'Show or hide the handoff band; open|hold|all sets its filter' },
    { name: 'card', description: toolsFor('korean')[0]!.description },
    { name: 'list', description: TOOLS[1]!.description },
  ])
  expect(registered[1]!.description).toContain('Write title, next, summary and body in korean')
  let ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: ' 1 day' })).toBeDefined()
  const run = (command: string, args = '') => $.command.run({ command, args, origin: { kind: 'composer' }, presentation: {} as never })
  expect((await run('handoff', 'hold')).text).toBe('Handoff band shows hold cards.')
  ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: 'No hold cards.' })).toBeDefined()
  expect((await run('exit')).text).toBe(
    '1 uncommitted change is left. If the work goes on later, ask Claude to write a handoff card. To go ahead anyway, enter /exit again.',
  )
})

test('bad input is denied with the reason, and nothing is written', async ($, on) => {
  const { files } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Only a title' }))).toMatch(/needs a title and next/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', status: 'done' }))).toMatch(/status done needs slug/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', status: 'on-hold' }))).toMatch(/use open, hold or done/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', doc: 'relative/x.md' }))).toMatch(/doc must be/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', slug: 'Bad Slug' }))).toMatch(/is no slug/)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'missing', next: 'n' }))).toMatch(/No card "missing" to update/)
  expect(said(await $.tool.call({ tool: WRITE, status: 'done' }))).toMatch(/status done needs slug/)
  expect(files.size).toBe(0)
})

// ---- the model's pointer ----

test('the first user prompt carries pointers only — no next, STALE past 14 days — once per session', async ($, on) => {
  stub(on, {
    files: {
      [`${CARDS}/2026-09-26-old.md`]: card({ title: 'Old work', next: 'SECRET-NEXT-STEP' }),
      [`${CARDS}/2026-10-10-new.md`]: `${card({ title: 'New work', next: 'ANOTHER-NEXT' })}BODY-TEXT\n`,
    },
  })
  const seen: { text: string; context?: readonly string[] }[] = []
  on('prompt.submit', ($, e) => {
    seen.push({ text: e.text, context: e.context })
    return { text: e.text }
  })
  const kept: string[] = []
  on('state.set', ($, e, next) => {
    if (e.lasts === 'transcript') kept.push(e.key)
    return next(e)
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })

  await $.prompt.submit({ text: '<task-notification>x</task-notification>', wait: false, origin: { kind: 'task-notification' } })
  expect(seen.at(-1)?.context).toBeUndefined()

  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  expect(seen.at(-1)?.text).toBe('hello')
  const line = seen.at(-1)?.context?.[0] ?? ''
  expect(line).toBe(
    'Handoff cards exist for this workspace (pointers only — do not read or act on them unless the user asks to resume that work): ' +
      '~/repo/handoff/2026-10-10-new.md "New work" [open, updated 1d ago]; ' +
      '~/repo/handoff/2026-09-26-old.md "Old work" [open, updated 15d ago, STALE — verify current state before acting]',
  )
  expect(line).not.toMatch(/SECRET-NEXT-STEP|ANOTHER-NEXT|BODY-TEXT/)

  await $.prompt.submit({ text: 'again', wait: false, origin: { kind: 'composer' } })
  expect(seen.at(-1)?.context).toBeUndefined()

  // The flag lasts with the transcript: a resume or fork brings it back, a /clear starts without it.
  expect(kept).toContain('isAnnounced')
})

// ---- the hold on /clear, /resume, /branch and /exit; never on /rewind ----

// Each session.load the engine raises: /clear (no id, no messages kept), /resume (another id),
// /branch (the messages kept, no id), /rewind (this id, the messages before the rewind point).
const LOADS = { '/clear': { messages: [] }, '/resume': { id: 'sid-other' }, '/branch': { messages: [] }, '/rewind': { id: 'sid-1', messages: [] } } as const
const HELD = Object.fromEntries(Object.entries(LOADS).filter(([c]) => c !== '/rewind'))

test('with hold_on_exit off (the default) /exit and every load go straight through, uncommitted changes or not', async ($, on) => {
  const { loads } = stub(on, { dirty: 2 })
  let ran = 0
  on('command.run', () => {
    ran++
    return { text: 'core' }
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const run = (command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: {} as never })
  expect((await run('clear')).text).toBe('core')
  expect((await run('exit')).text).toBe('core')
  expect(ran).toBe(2)
  for (const load of Object.values(LOADS)) expect((await $.session.load(load)).skip).toBe(WENT_THROUGH)
  expect(loads).toHaveLength(Object.keys(LOADS).length)
})

for (const [command, load] of Object.entries(HELD)) {
  test(`with hold_on_exit on, ${command}'s load with uncommitted changes and no card is held once, then goes through`, { options: { hold_on_exit: true } }, async ($, on) => {
    const { loads } = stub(on, { dirty: 2 })
    await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
    expect(await $.session.load(load)).toEqual({ skip: HELD_LOAD(2) })
    expect(loads).toEqual([])
    expect((await $.session.load(load)).skip).toBe(WENT_THROUGH)
    expect(loads).toHaveLength(1)
  })
}

test('with hold_on_exit on, /rewind loads this same transcript, so it goes through and leaves the hold for a later load', { options: { hold_on_exit: true } }, async ($, on) => {
  const { loads } = stub(on, { dirty: 2 })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect((await $.session.load(LOADS['/rewind'])).skip).toBe(WENT_THROUGH)
  expect(loads).toHaveLength(1)
  expect(await $.session.load(LOADS['/clear'])).toEqual({ skip: HELD_LOAD(2) })
})

test('with hold_on_exit on, /exit with uncommitted changes and no card is held once, then goes through; /clear is left to its load', { options: { hold_on_exit: true } }, async ($, on) => {
  stub(on, { dirty: 2 })
  const ran: string[] = []
  on('command.run', ($, e) => {
    ran.push(e.command)
    return { text: 'core' }
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const run = (command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: {} as never })
  // The command itself runs: the engine's /clear raises session.load, where the hold is.
  expect((await run('clear')).text).toBe('core')
  expect((await run('exit')).text).toBe(
    '2 uncommitted changes are left. If the work goes on later, ask Claude to write a handoff card. To go ahead anyway, enter /exit again.',
  )
  expect(ran).toEqual(['clear'])
  expect((await run('exit')).text).toBe('core')
  expect(ran).toEqual(['clear', 'exit'])
})

test('with hold_on_exit on, the hold’s flags last with the transcript, so a resume or fork keeps them and a /clear starts without', { options: { hold_on_exit: true } }, async ($, on) => {
  stub(on, { dirty: 2 })
  const kept: string[] = []
  on('state.set', ($, e, next) => {
    if (e.lasts === 'transcript') kept.push(e.key)
    return next(e)
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.session.load({ messages: [] })
  await $.tool.call({ tool: WRITE, title: 'Left', next: 'do it' })
  expect([...new Set(kept)].sort()).toEqual(['isTouched', 'isWarned'])
})

test('with hold_on_exit on, a clean tree or a transcript that wrote a card is not held', { options: { hold_on_exit: true } }, async ($, on) => {
  const { session } = stub(on, { dirty: 2, git: { [`${HOME}/clean`]: `${HOME}/clean/.git\n${HOME}/clean` } })
  on('command.run', () => ({ text: 'core' }))
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const run = (command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: {} as never })
  await $.tool.call({ tool: WRITE, title: 'Left', next: 'do it' })
  expect((await run('exit')).text).toBe('core')
  expect((await $.session.load({ messages: [] })).skip).toBe(WENT_THROUGH)
  // A repo with no uncommitted changes.
  session.cwd = `${HOME}/clean`
  expect((await $.session.load({ id: 'sid-other' })).skip).toBe(WENT_THROUGH)
})

// ---- what a card write may touch ----

test('outside git, the home folder or a filesystem root is no place for a card; a repo at home is', async ($, on) => {
  const { files, session } = stub(on, { cwd: HOME })
  await $.session.start({ cwd: HOME, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'T', next: 'n' }))).toBe(
    'card: ~ is the home folder or a filesystem root, not a project; start the session in a project folder to write a card.',
  )
  session.cwd = '/'
  expect(said(await $.tool.call({ tool: WRITE, title: 'T', next: 'n' }))).toMatch(/^card: \/ is the home folder or a filesystem root/)
  expect(files.size).toBe(0)
  expect([isNoProject('C:\\', 'C:/Users/u'), isNoProject('c:/users/u', 'C:/Users/u'), isNoProject('C:/Users/u/p', 'C:/Users/u')]).toEqual([true, true, false])
})

test('a slug two cards share comes back as the file stem, which names only this one', async ($, on) => {
  stub(on, {
    files: { [`${CARDS}/2026-10-09-dup.md`]: card({ title: 'Older' }), [`${CARDS}/2026-10-10-dup.md`]: card({ title: 'Newer' }) },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: '2026-10-10-dup', next: 'm' }))).toBe(`Updated ${CARDS}/2026-10-10-dup.md\nslug: 2026-10-10-dup`)
})

test('a git repo at home still takes a card', async ($, on) => {
  stub(on, { cwd: HOME, git: { [HOME]: `${HOME}/.git\n${HOME}` } })
  await $.session.start({ cwd: HOME, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Dots', next: 'n' }))).toBe('Created /home/u/handoff/2026-10-11-dots.md\nslug: dots')
})

test('a deny verdict for card refuses create, update and close; nothing is written', async ($, on) => {
  const { files, checks } = stub(on, { check: 'deny', files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const before = new Map(files)
  for (const call of [{ title: 'T', next: 'n' }, { slug: 'seen', next: 'm' }, { slug: 'seen', status: 'done' }]) {
    expect(said(await $.tool.call({ tool: WRITE, ...call }))).toBe(
      'card: a permission rule or hook denies this tool (deny rule mcp__handoff__card); no card changed.',
    )
  }
  expect(files).toEqual(before)
  expect(checks[0]).toEqual({ tool: WRITE, input: { title: 'T', next: 'n' } })
})

// 'ask' is the stub's default, so every other create test writes under an ask verdict.
test('an allow verdict writes the card', async ($, on) => {
  stub(on, { check: 'allow' })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Allowed', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-allowed.md\nslug: allowed')
})

test('fails open: a permission check the engine cannot answer refuses nothing, and the card is written', async ($, on) => {
  const { checks } = stub(on, { check: 'throw' })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Unchecked', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-unchecked.md\nslug: unchecked')
  expect(checks).toHaveLength(1)
})

test('a background refresh that ends after a newer one leaves the newer cards in the band', async ($, on) => {
  const { files, clock, holdNextList } = stub(on, { files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  holdNextList(1000)
  // Going idle starts a refresh and does not wait: its listing, which saw only Seen, is held.
  await $.session.state({ status: 'busy' })
  await $.session.state({ status: 'idle' })
  files.set(`${CARDS}/2026-10-11-later.md`, card({ title: 'Later' }))
  expect(said(await $.tool.call({ tool: LIST }))).toMatch(/Later/)
  await clock.advance(1000)
  expect(await ui.find({ type: 'Text', text: /Later/ })).toBeDefined()
})

test('the band refreshes when the session turns idle or waiting, once per change, never while busy', async ($, on) => {
  const { files, clock } = stub(on, { files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  const state = async (e: { status: 'busy' | 'waiting' | 'idle'; waitingFor?: 'permission prompt' }) => {
    await $.session.state(e)
    await clock.settle()
  }
  const shows = async (title: string) => (await ui.find({ type: 'Text', text: new RegExp(title) })) !== undefined
  files.set(`${CARDS}/2026-10-11-busy.md`, card({ title: 'Busy' }))
  await state({ status: 'busy' })
  expect(await shows('Busy')).toBe(false)
  // Waiting on a permission prompt: another session's card shows while the person is looking.
  await state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(await shows('Busy')).toBe(true)
  files.set(`${CARDS}/2026-10-11-idle.md`, card({ title: 'Idle' }))
  await state({ status: 'idle' })
  expect(await shows('Idle')).toBe(true)
  // A second idle with no change between is no transition: the band keeps what it read.
  files.delete(`${CARDS}/2026-10-11-busy.md`)
  files.set(`${CARDS}/2026-10-11-again.md`, card({ title: 'Again' }))
  await state({ status: 'idle' })
  expect(await shows('Again')).toBe(false)
  expect(await shows('Busy')).toBe(true)
})

test('the tools register with their traits: list read-only and safe to run alongside others, card destructive; each titled with when to use it', async ($, on) => {
  const { specs } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const [card, list] = specs
  expect(list).toMatchObject({ name: 'list', isReadOnly: true, isConcurrencySafe: true, title: 'List handoff cards' })
  expect(list!.isDestructive).toBeUndefined()
  expect(card).toMatchObject({ name: 'card', isDestructive: true, title: 'Write handoff card' })
  expect(card!.isReadOnly).toBeUndefined()
  expect(card!.isConcurrencySafe).toBeUndefined()
  // The engine takes a whenToUse of one line, at most 400 characters; it never asks for a card unasked.
  for (const s of specs) expect(String(s.whenToUse)).toMatch(/^When [^\n]{10,390}$/)
  expect(String(card!.whenToUse)).toMatch(/only when the user asks/)
})

test('card and list results read one card per line, mark first, as the call left them; the model keeps its text', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  const seen: unknown[] = []
  on('ui.render', { component: 'ToolResult' }, ($, e) => {
    seen.push(e.props.output)
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const result = async (tool: string, id: string, output: unknown, isErrored = false) => {
    const props = { tool_use_id: id, tool, output, isErrored }
    const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', component: 'ToolResult', requestId: id, props } as never)
    await ui.unmount()
    return seen[seen.length - 1]
  }
  const made = await $.tool.call({ tool: WRITE, tool_use_id: 'w1', title: '새 카드', next: '다음 단계', status: 'hold' } as never)
  expect(said(made)).toBe('Created /home/u/repo/handoff/2026-10-11-handoff.md\nslug: handoff')
  expect(await result(WRITE, 'w1', 'Created …')).toBe('◌ 새 카드 (new)\n→ 다음 단계')
  // The shape the output came in is kept.
  expect(await result(WRITE, 'w1', [{ type: 'text', text: 'x' }])).toEqual([{ type: 'text', text: '◌ 새 카드 (new)\n→ 다음 단계' }])
  await $.tool.call({ tool: WRITE, tool_use_id: 'w2', slug: 'a', next: 'Go on', status: 'open' } as never)
  expect(await result(WRITE, 'w2', 'Updated …')).toBe('● Fresh (updated)\n→ Go on')
  await $.tool.call({ tool: LIST, tool_use_id: 'l1' } as never)
  expect(await result(LIST, 'l1', '[open] …')).toBe('● Fresh\n◌ 새 카드')
  await $.tool.call({ tool: WRITE, tool_use_id: 'w3', slug: 'a', status: 'done' } as never)
  expect(await result(WRITE, 'w3', 'Closed …')).toBe('✓ Fresh (closed)')
  // A later edit does not change what an earlier call showed.
  expect(await result(WRITE, 'w2', 'Updated …')).toBe('● Fresh (updated)\n→ Go on')
  // Errored, another tool, or a call with no lines kept: drawn as it came.
  expect(await result(WRITE, 'w1', 'boom', true)).toBe('boom')
  expect(await result('Bash', 'w1', 'ls')).toBe('ls')
  expect(await result(WRITE, 'unknown', 'as is')).toBe('as is')
  // A call, and its result row, that carry no tool_use_id keep nothing and draw the engine's text.
  await $.tool.call({ tool: WRITE, title: 'No id', next: 'n' })
  const props = { tool: WRITE, output: 'engine text', isErrored: false }
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', component: 'ToolResult', requestId: 'no-id', props } as never)
  await ui.unmount()
  expect(seen[seen.length - 1]).toBe('engine text')
})
