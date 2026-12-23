import { expect, test } from 'claude-code/testing'

import type { PaneTask } from '../types'
import { carryIds, checkCounts, openSteps, checklist, checkMarks, itemIdsOf, openedText, relink, setBox, unfoldPlan, withIds } from '../hooks/checklist'

const FILE = [
  '---',
  'title: 통합',
  'status: open',
  'next: - [ ] not an item, a frontmatter value',
  '---',
  '## 남은 일',
  '',
  '- [ ] 첫 단계',
  '- [x] 끝난 단계 <!-- t2 -->',
  '  * [ ] nested step',
  '1. [X] numbered, capital X',
  '',
  'Free text with [ ] brackets and a - dash.',
  '- plain bullet',
  '- [ ]',
  '```',
  '- [ ] inside a fence',
  '```',
  '',
].join('\n')

const task = (id: string, status: PaneTask['status'], item?: string, path = '/r/handoff/c.md'): PaneTask => ({
  id,
  subject: `s${id}`,
  description: '',
  status,
  blocks: [],
  blockedBy: [],
  ...(item !== undefined ? { card: { path, slug: 'c', item } } : {}),
})

test('checklist items are found by structure under any heading or language; frontmatter, fences, plain bullets and empty boxes are none', () => {
  expect(checklist(FILE)).toEqual([
    { text: '첫 단계', isChecked: false },
    { id: 't2', text: '끝난 단계', isChecked: true },
    { text: 'nested step', isChecked: false },
    { text: 'numbered, capital X', isChecked: true },
  ])
  expect(checklist('no list here\n')).toEqual([])
  // A body alone has no frontmatter to skip.
  expect(checkCounts('- [x] a\n- [ ] b\n- [x] c <!-- t9 -->')).toEqual({ checked: 2, total: 3 })
  expect(checkCounts('')).toEqual({ checked: 0, total: 0 })
  expect(openSteps('- [x] a\n- [~] b <!-- t2 -->\n- [ ] c')).toEqual([{ text: 'b', isLive: true }, { text: 'c', isLive: false }])
})

test('withIds gives each item lacking one a trailing id past every id seen, keeps the ids there, and changes no other byte', () => {
  const { text, items } = withIds(FILE)
  expect(items.map(x => x.id)).toEqual(['t3', 't2', 't4', 't5'])
  expect(text).toBe(
    FILE.replace('- [ ] 첫 단계', '- [ ] 첫 단계 <!-- t3 -->')
      .replace('* [ ] nested step', '* [ ] nested step <!-- t4 -->')
      .replace('1. [X] numbered, capital X', '1. [X] numbered, capital X <!-- t5 -->'),
  )
  // A second pass changes nothing: the same string back.
  expect(withIds(text).text).toBe(text)
  // A person moves a line and adds one: the moved line keeps its id, the new one gets the next.
  const lines = text.split('\n')
  const moved = [...lines.slice(0, 7), lines[9]!, lines[7]!, '- [ ] added by hand', ...lines.slice(10)].join('\n')
  expect(withIds(moved).items.map(x => [x.text, x.id])).toEqual([
    ['nested step', 't4'],
    ['첫 단계', 't3'],
    ['added by hand', 't6'],
    ['numbered, capital X', 't5'],
  ])
})

test('withIds never reuses an id: one a task of the session still holds, or one a copied line repeats', () => {
  // t7's line is gone from the file but a task holds it.
  expect(withIds('- [ ] a <!-- t1 -->\n- [ ] b\n', ['t7', 'junk']).items.map(x => x.id)).toEqual(['t1', 't8'])
  // A copied line carries its source's id: the first keeps it, the copy gets a new one in its place.
  const copied = withIds('- [ ] a <!-- t1 -->\n- [x] a copy <!-- t1 -->\n')
  expect(copied.text).toBe('- [ ] a <!-- t1 -->\n- [x] a copy <!-- t2 -->\n')
  // CRLF line ends stay as they are.
  expect(withIds('- [ ] a\r\n- [ ] b\r\n').text).toBe('- [ ] a <!-- t1 -->\r\n- [ ] b <!-- t2 -->\r\n')
})

test('setBox changes the one character between the brackets and nothing else; a missing id is undefined', () => {
  const { text } = withIds(FILE)
  const checked = setBox(text, 't3', 'x')!
  expect(checked.length).toBe(text.length)
  const at = text.indexOf('[ ] 첫 단계') + 1
  expect([...checked].filter((ch, i) => ch !== [...text][i]).length).toBe(1)
  expect(checked.slice(0, at) + ' ' + checked.slice(at + 1)).toBe(text)
  expect(checked[at]).toBe('x')
  expect(setBox(checked, 't3', ' ')).toBe(text)
  // In progress is a ~ in the same cell, and reads as an unchecked item.
  const doing = setBox(text, 't3', '~')!
  expect(doing[at]).toBe('~')
  expect(doing.length).toBe(text.length)
  expect(checklist(doing).find(x => x.id === 't3')).toEqual({ id: 't3', text: '첫 단계', isChecked: false })
  expect(checkCounts(doing.slice(doing.indexOf('\n---\n') + 5))).toEqual(checkCounts(text.slice(text.indexOf('\n---\n') + 5)))
  expect(setBox(doing, 't3', '~')).toBe(doing)
  // With `from`, a box that reads something else is left: an x written by hand is not taken back.
  expect(setBox(checked, 't3', '~', ' ')).toBe(checked)
  expect(setBox(checked, 't3', ' ', '~')).toBe(checked)
  expect(setBox(text, 't3', '~', ' ')).toBe(doing)
  // A box whose own earlier write was lost still takes the next one: only an unexpected x is left.
  expect(setBox(doing, 't3', ' ', 'x')).toBe(text)
  expect(setBox(text, 't3', '~', 'x')).toBe(doing)
  expect(setBox(doing, 't3', ' ')).toBe(text)
  // Already so: the same string back. A capital X counts as checked and is left as written.
  expect(setBox(text, 't5', 'x')).toBe(text)
  expect(setBox(text, 't2', 'x')).toBe(text)
  expect(setBox(text, 't99', 'x')).toBeUndefined()
})

test('checkMarks names a box for each card task whose state moved: x completed, ~ in progress, a space pending; a task deleted in progress is cleared', () => {
  const before = new Map([['2', 'completed'], ['4', 'completed'], ['6', 'in_progress'], ['7', 'in_progress'], ['8', 'pending']] as const)
  expect(
    checkMarks(before, [
      task('1', 'completed', 't1'),
      task('2', 'in_progress', 't2'),
      task('3', 'in_progress', 't3'),
      task('4', 'completed', 't4'),
      task('5', 'completed'),
      task('6', 'pending', 't6'),
      task('7', 'in_progress', 't7'),
      task('8', 'pending', 't8'),
    ]),
  ).toEqual([
    { path: '/r/handoff/c.md', item: 't1', box: 'x' },
    { path: '/r/handoff/c.md', item: 't2', box: '~', from: 'x' },
    { path: '/r/handoff/c.md', item: 't3', box: '~', from: ' ' },
    { path: '/r/handoff/c.md', item: 't6', box: ' ', from: '~' },
  ])
  // Deleted: an in-progress task's box is cleared, a completed one's x and a pending one's space are left.
  expect(checkMarks(before, [], [task('6', 'in_progress', 't6'), task('2', 'completed', 't2'), task('8', 'pending', 't8'), task('9', 'in_progress')])).toEqual([
    { path: '/r/handoff/c.md', item: 't6', box: ' ', from: '~' },
  ])
})

test('unfoldPlan makes a task of each unchecked item that has none yet: a second open adds nothing, a new item adds one', () => {
  const card = { path: '/r/handoff/c.md', slug: 'c', title: 'C', items: [{ id: 't1', text: 'one  two', isChecked: false }, { id: 't2', text: 'done', isChecked: true }, { id: 't3', text: 'three', isChecked: false }] }
  const first = unfoldPlan([task('1', 'pending', 't1', '/other/handoff/c.md')], card)
  // No task in progress: the first one added starts. Each records its item's text as written.
  expect(first.add).toEqual([
    { subject: 'one two', fields: { status: 'in_progress' }, card: { path: '/r/handoff/c.md', slug: 'c', item: 't1', text: 'one  two' } },
    { subject: 'three', fields: {}, card: { path: '/r/handoff/c.md', slug: 'c', item: 't3', text: 'three' } },
  ])
  // A task in progress anywhere in the list: none starts.
  expect(unfoldPlan([task('1', 'in_progress')], card).add.map(x => x.fields)).toEqual([{}, {}])
  expect(first).toMatchObject({ kept: 0, checked: 1 })
  // A task of any status holds its item, completed included.
  const held = [task('2', 'completed', 't1'), task('3', 'pending', 't3')]
  expect(unfoldPlan(held, card)).toEqual({ add: [], kept: 2, checked: 1 })
  expect(itemIdsOf([...held, task('9', 'pending', 't9', '/other/handoff/c.md')], card.path)).toEqual(['t1', 't3'])
  expect(openedText(card, [{ id: '4' }, { id: '5' }], { kept: 0, checked: 1 })).toBe('Opened /r/handoff/c.md: 2 tasks created (#4, #5), 1 already checked.')
  expect(openedText(card, [], { kept: 2, checked: 1 })).toBe('Opened /r/handoff/c.md: no new tasks, 2 already in the list, 1 already checked.')
  expect(openedText(card, [{ id: '4', status: 'in_progress' }, { id: '5', status: 'pending' }], { kept: 0, checked: 1 }, 1)).toBe(
    'Opened /r/handoff/c.md: 2 tasks created (#4, #5), 1 already checked, 1 box re-checked. Started task #4 automatically.',
  )
})

test('a longer fence holds a shorter one as text: an item inside the sample is none and gains no id', () => {
  const inside = ['````md', '```', '- [ ] inside code', '```', '~~~', '- [ ] still inside', '````'].join('\n')
  const body = `- [ ] outside\n${inside}\n- [ ] after\n`
  expect(checklist(body, false).map(x => x.text)).toEqual(['outside', 'after'])
  expect(withIds(body).text).toBe(`- [ ] outside <!-- t1 -->\n${inside}\n- [ ] after <!-- t2 -->\n`)
  // A run of the other character, a shorter run, or a run with text after it closes nothing.
  expect(checklist('~~~~\n````\n~~~\n~~~~ x\n- [ ] in\n~~~~~  \n- [ ] out\n', false).map(x => x.text)).toEqual(['out'])
  // A fence indented under a list item still opens and closes.
  expect(checklist('- [ ] a\n    ```\n    - [ ] sample\n    ```\n- [ ] b\n', false).map(x => x.text)).toEqual(['a', 'b'])
})

test('carryIds puts back the id of each item a rewritten body repeats, once each, and changes no other byte', () => {
  const prev = '- [ ] first  step <!-- t1 -->\n- [x] second <!-- t2 -->\n- [ ] twin <!-- t3 -->\n- [ ] twin <!-- t4 -->\n- [ ] no id yet\n'
  // Whitespace runs read alike; a reworded item and one the old body gave no id get none.
  const next = '## Left\n\n- [ ] first step\n- [x] second, reworded\n- [ ] twin\n- [ ] twin\n- [ ] twin\n- [ ] no id yet\r\n'
  expect(carryIds(prev, next)).toBe(
    '## Left\n\n- [ ] first step <!-- t1 -->\n- [x] second, reworded\n- [ ] twin <!-- t3 -->\n- [ ] twin <!-- t4 -->\n- [ ] twin\n- [ ] no id yet\r\n',
  )
  // An id the new body already carries is not given to a second line.
  expect(carryIds('- [ ] a <!-- t1 -->\n', '- [ ] a\n- [ ] moved <!-- t1 -->')).toBe('- [ ] a\n- [ ] moved <!-- t1 -->')
  expect(carryIds('', '- [ ] a')).toBe('- [ ] a')
  expect(carryIds('- [ ] a <!-- t1 -->', 'free text')).toBe('free text')
})

test('a line that starts with an inline triple-backtick span opens no fence: the items after it are found', () => {
  expect(checklist('Run ```x``` first\n```npm test``` runs the suite\n- [ ] a\n- [ ] b\n', false).map(x => x.text)).toEqual(['a', 'b'])
  // A tilde fence's info string may hold a backtick, and a backtick fence's a tilde.
  expect(checklist('~~~ `sh`\n- [ ] in\n~~~\n``` ~x\n- [ ] in\n```\n- [ ] out\n', false).map(x => x.text)).toEqual(['out'])
})

test('an id in the text too large to count on from is kept and passed over: each new item gets an id of its own', () => {
  const { text, items } = withIds('- [ ] a <!-- t9007199254740993 -->\n- [ ] b\n- [ ] c\n')
  expect(items.map(x => x.id)).toEqual(['t9007199254740993', 't1', 't2'])
  expect(text).toBe('- [ ] a <!-- t9007199254740993 -->\n- [ ] b <!-- t1 -->\n- [ ] c <!-- t2 -->\n')
  expect(withIds('- [ ] a\n- [ ] b\n', ['t9007199254740993', 't4']).items.map(x => x.id)).toEqual(['t5', 't6'])
})

test('openedText counts the boxes an open checked again, after everything else it says; none adds nothing', () => {
  const card = { path: '/r/handoff/c.md', slug: 'c', title: 'C', items: [] }
  expect(openedText(card, [], { kept: 2, checked: 1 }, 0)).toBe(openedText(card, [], { kept: 2, checked: 1 }))
  expect(openedText(card, [], { kept: 2, checked: 1 }, 1)).toBe('Opened /r/handoff/c.md: no new tasks, 2 already in the list, 1 already checked, 1 box re-checked.')
  expect(openedText(card, [{ id: '4' }], { kept: 0, checked: 0 }, 2)).toBe('Opened /r/handoff/c.md: 1 task created (#4), 2 boxes re-checked.')
})

test('relink puts a lost id back on the one item without an id whose text reads the same; none, or two, and nothing is written', () => {
  const text = '---\nt: x\n---\n- [ ] first  step\n- [x] done <!-- t2 -->\n- [ ] twin\n- [ ] twin\n'
  expect(relink(text, 't1', 'first  step')).toBe(text.replace('- [ ] first  step', '- [ ] first  step <!-- t1 -->'))
  // Verbatim: a whitespace or wording change is no match.
  expect(relink(text, 't1', 'first step')).toBeUndefined()
  expect(relink(text, 't1', 'first step, reworded')).toBeUndefined()
  // Two items read the same: never guessed.
  expect(relink(text, 't5', 'twin')).toBeUndefined()
  // An item that carries another id is not taken; an id still in the text is not linked twice.
  expect(relink(text, 't7', 'done')).toBeUndefined()
  expect(relink(text, 't2', 'twin')).toBeUndefined()
  // setBox with the item's text re-links, then sets the box; the comment comes back even when the box already reads so.
  expect(setBox(text, 't1', 'x', undefined, 'first  step')).toBe(text.replace('- [ ] first  step', '- [x] first  step <!-- t1 -->'))
  expect(setBox(text, 't1', ' ', '~', 'first  step')).toBe(text.replace('- [ ] first  step', '- [ ] first  step <!-- t1 -->'))
  expect(setBox(text, 't1', 'x', undefined, 'nothing like it')).toBeUndefined()
  expect(setBox(text, 't1', 'x')).toBeUndefined()
  // checkMarks carries the recorded text to the write.
  const held: PaneTask = { ...task('1', 'completed', 't1'), card: { path: '/r/handoff/c.md', slug: 'c', item: 't1', text: 'first  step' } }
  expect(checkMarks(new Map([['1', 'in_progress']]), [held])).toEqual([{ path: '/r/handoff/c.md', item: 't1', box: 'x', text: 'first  step' }])
})
