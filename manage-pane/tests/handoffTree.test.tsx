import { expect, test } from 'claude-code/testing'

import type { PaneCard } from '../types'
import { byAge, handoffRow, paneCards } from '../hooks/handoffTree'
import { cells } from '../hooks/strings'
import { NOW } from './cardFixture'

const DAY = 86_400_000
const cardAt = (file: string, title: string, days: number, status: PaneCard['status'] = 'open'): PaneCard => ({ path: `/r/handoff/${file}`, file, title, status, mtimeMs: NOW - days * DAY, checked: 0, total: 0 })

test('a Handoff row is exactly the pane wide: the mark, the title giving way with an ellipsis, the age and status at the right edge', () => {
  const row = (c: PaneCard, isOpened: boolean, columns = 44) => {
    const r = handoffRow(c, NOW, isOpened, columns)
    return r.mark + r.title + r.gap + r.right
  }
  expect(row(cardAt('a.md', 'Short title', 0, 'hold'), true)).toBe('● Short title                        0d hold')
  expect(row(cardAt('b.md', 'Short title', 2), false)).toBe('  Short title                        2d open')
  expect(row(cardAt('f.md', 'Short title', 0, 'active'), true)).toBe('● Short title                      0d active')
  const wide = row(cardAt('c.md', '공개 mods 전환을 마무리하고 문서까지 정리하는 긴 제목', 12), false)
  expect(wide).toBe('  공개 mods 전환을 마무리하고 문…   12d open')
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
      { file: 'b.md', title: 'B', status: 'open', next: 'n', body: '' },
    ]),
  ).toEqual([
    { path: '/r/handoff/a.md', file: 'a.md', title: 'A', status: 'hold', mtimeMs: 7, checked: 1, total: 2 },
    { path: '/r/handoff/b.md', file: 'b.md', title: 'B', status: 'open', checked: 0, total: 0 },
  ])
})
