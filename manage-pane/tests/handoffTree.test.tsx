import { expect, test } from 'claude-code/testing'

import type { PaneCard } from '../types'
import { byAge, detailRows, DETAILS, handoffRow, handoffTree, isElsewhere, NO_STEPS, paneCards } from '../hooks/handoffTree'
import { cells, EN } from '../hooks/strings'
import { NOW } from './cardFixture'

const DAY = 86_400_000
const cardAt = (file: string, title: string, days: number, status: PaneCard['status'] = 'open'): PaneCard => ({ path: `/r/handoff/${file}`, file, title, status, mtimeMs: NOW - days * DAY, next: '', checked: 0, total: 0, steps: [] })

test('a Handoff row is exactly the pane wide: the mark, the title giving way with an ellipsis, the age and status at the right edge', () => {
  const row = (c: PaneCard, isOpened: boolean, columns = 44) => {
    const r = handoffRow(c, NOW, isOpened, columns)
    return r.mark + r.title + r.gap + r.right
  }
  expect(row(cardAt('a.md', 'Short title', 0, 'hold'), true)).toBe('● Short title                       <1h hold')
  expect(row(cardAt('b.md', 'Short title', 2), false)).toBe('  Short title                        2d open')
  expect(row(cardAt('f.md', 'Short title', 0, 'active'), true)).toBe('● Short title                     <1h active')
  const wide = row(cardAt('c.md', '공개 mods 전환을 마무리하고 문서까지 정리하는 긴 제목', 12), false)
  expect(wide).toBe('  공개 mods 전환을 마무리하고 문…   12d open')
  const inUse = handoffRow(cardAt('g.md', 'Held', 2, 'active'), NOW, false, 44, EN.cardInUse)
  expect(cells(inUse.mark + inUse.title + inUse.gap + inUse.right)).toBe(44)
  for (const r of [row(cardAt('a.md', 'x', 0), true), wide, row(cardAt('d.md', '가'.repeat(40), 100, 'hold'), true)]) expect(cells(r)).toBe(44)
  // Narrower than the dock: the title goes first, never the age or status.
  expect(row(cardAt('e.md', 'A long enough title', 3), false, 20)).toBe('  A long e…  3d open')
})

test('the rows run from the most recently changed card; paneCards counts each card\'s boxes and names its file', () => {
  const cards = [cardAt('old.md', 'Old', 5), cardAt('new.md', 'New', 0), cardAt('mid.md', 'Mid', 2)]
  expect(byAge(cards, NOW).map(c => c.title)).toEqual(['New', 'Mid', 'Old'])
  expect(
    paneCards('/r', [
      { file: 'a.md', title: 'A', status: 'hold', next: 'n', body: '- [x] one\n- [ ] two <!-- t2 -->\nfree text', mtimeMs: 7 },
      { file: 'b.md', title: 'B', status: 'open', next: 'n', session: 's9', body: '' },
    ]),
  ).toEqual([
    { path: '/r/handoff/a.md', file: 'a.md', title: 'A', status: 'hold', next: 'n', mtimeMs: 7, checked: 1, total: 2, steps: [{ text: 'two', isLive: false }] },
    { path: '/r/handoff/b.md', file: 'b.md', title: 'B', status: 'open', next: 'n', session: 's9', checked: 0, total: 0, steps: [] },
  ])
})

test('under a title: the count and the next step, or an opened card’s steps with the one in progress first, each row at most the pane wide', () => {
  const step = (n: number, isLive = false) => ({ text: `step ${n}`, isLive })
  const c = { ...cardAt('a.md', 'A', 0), next: 'Wire  the\ncount', checked: 3, total: 7, steps: [step(1), step(2, true), step(3), step(4)] }
  const rows = (x: PaneCard, isOpened: boolean, detail = DETAILS[0]!, columns = 44) => detailRows(x, isOpened, columns, detail).map(r => r.text)
  expect(rows(c, false)).toEqual(['  3/7 · Wire the count'])
  expect(rows(c, true)).toEqual(['  3/7', '    [~] step 2', '    [ ] step 1', '    [ ] step 3', '    [ ] step 4'])
  expect(rows(c, true, DETAILS[1]!)).toEqual(['  3/7', '    [~] step 2', '    [ ] step 1', '    +2'])
  // One left over is drawn: its count would take the same row.
  expect(rows({ ...c, steps: c.steps.slice(0, 3) }, true, DETAILS[1]!)).toHaveLength(4)
  expect(rows(c, true, NO_STEPS)).toEqual(['  3/7 · Wire the count'])
  expect(rows(c, false, DETAILS[2]!)).toEqual([])
  expect(rows(c, true, DETAILS[3]!)).toEqual([])
  // Each part only where the card has it.
  expect(rows({ ...c, total: 0, checked: 0, steps: [] }, true)).toEqual(['  Wire the count'])
  expect(rows({ ...c, next: '' }, false)).toEqual(['  3/7'])
  expect(rows(cardAt('b.md', 'B', 0), true)).toEqual([])
  for (const r of rows({ ...c, next: '가'.repeat(40), steps: [{ text: '나'.repeat(40), isLive: false }] }, true)) expect(cells(r)).toBeLessThanOrEqual(44)
  expect(cells(rows({ ...c, next: '가'.repeat(40) }, false)[0]!)).toBeLessThanOrEqual(44)
})

test('a card is in use elsewhere only when it is active under a known session that is not this one', () => {
  expect(isElsewhere({ status: 'active', session: 's2' }, 's1')).toBe(true)
  expect(isElsewhere({ status: 'active', session: 's1' }, 's1')).toBe(false)
  expect(isElsewhere({ status: 'active', session: 's2' }, undefined)).toBe(false)
  expect(isElsewhere({ status: 'active' }, 's1')).toBe(false)
  expect(isElsewhere({ status: 'open', session: 's2' }, 's1')).toBe(false)
})

test('colours: a stale age yellow, this session’s active card green, another’s cyan, hold dim, the step in progress at full strength', () => {
  type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown }
  const kids = (n: Node) => [n.children ?? n.props?.children].flat(Infinity as 1)
  const texts = (n: unknown): Node[] => {
    if (Array.isArray(n)) return n.flatMap(texts)
    if (n === null || typeof n !== 'object') return []
    const el = n as Node
    return [...(el.type === 'Text' ? [el] : []), ...kids(el).flatMap(texts)]
  }
  const styleOf = (c: PaneCard, said: string) => {
    const draw = { Box: 'Box', Text: 'Text', Button: 'Button' } as never
    const tree = handoffTree(draw, EN, [c], { opened: new Set(['/r/handoff/mine.md']), now: NOW, columns: 44, session: 's1' }, DETAILS[0]!)
    const hit = texts(tree).find(x => kids(x).length === 1 && kids(x)[0] === said)
    expect(hit).toBeDefined()
    return { color: hit!.props?.color, isDim: hit!.props?.dimColor === true }
  }
  expect(styleOf(cardAt('old.md', 'Old', 15), '15d')).toEqual({ color: 'yellow', isDim: false })
  expect(styleOf(cardAt('new.md', 'New', 14), '14d')).toEqual({ color: undefined, isDim: true })
  const mine = { ...cardAt('mine.md', 'Mine', 0, 'active'), session: 's1', total: 2, steps: [{ text: 'a', isLive: true }, { text: 'b', isLive: false }] }
  expect(styleOf(mine, 'active')).toEqual({ color: 'green', isDim: false })
  expect(styleOf(mine, '    [~] a').isDim).toBe(false)
  expect(styleOf(mine, '    [ ] b').isDim).toBe(true)
  expect(styleOf({ ...cardAt('theirs.md', 'Theirs', 0, 'active'), session: 's2' }, 'in use')).toEqual({ color: 'cyan', isDim: false })
  expect(styleOf(cardAt('held.md', 'Held', 0, 'hold'), 'hold')).toEqual({ color: undefined, isDim: true })
})
