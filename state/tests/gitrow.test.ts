import { expect, test } from 'claude-code/testing'
import { cells } from '../hooks/fit'
import { fitGitRow } from '../hooks/gitrow'
import { t } from '../hooks/strings'

const L = t.band.git
const LONG = 'feature/JIRA-1234-very-long-branch-name-here'
const busy = { branch: LONG, ahead: 0, behind: 0, changed: 12, staged: 0, unstaged: 9, untracked: 3 }

// The cells a fitted row takes: the branch, the gap, the count and the breakdown after its two cells.
const width = (f: ReturnType<typeof fitGitRow>) => cells(f.left) + 1 + cells(f.count) + (f.breakdown === null ? 0 : 2 + cells(f.breakdown.join(' ')))

test('a row with room shows everything', () => {
  expect(fitGitRow({ branch: 'feat/x', ahead: 1, behind: 2, changed: 7, staged: 2, unstaged: 4, untracked: 1 }, 42, L)).toEqual({
    left: 'feat/x ↑1 ↓2',
    count: '7 files',
    breakdown: ['S2', 'M4', '?1'],
  })
  expect(fitGitRow({ branch: 'main', ahead: 0, behind: 0, changed: 1, staged: 0, unstaged: 1, untracked: 0 }, 42, L).count).toBe('1 file')
})

test('a clean tree says so, with no breakdown', () => {
  expect(fitGitRow({ branch: 'main', ahead: 2, behind: 1, changed: 0, staged: 0, unstaged: 0, untracked: 0 }, 42, L)).toEqual({ left: 'main ↑2 ↓1', count: 'clean', breakdown: null })
})

test('the branch is cut first, the breakdown goes next, and the count stays', () => {
  const at42 = fitGitRow(busy, 42, L)
  expect(at42).toEqual({ left: 'feature/JIRA-1234-very…', count: '12 files', breakdown: ['S0', 'M9', '?3'] })
  expect(width(at42)).toBe(42)
  const at22 = fitGitRow(busy, 22, L)
  expect(at22).toEqual({ left: 'feature/JIRA…', count: '12 files', breakdown: null })
  expect(width(at22)).toBe(22)
  const wide = [busy, { ...busy, branch: '기능/아주-긴-한글-브랜치-이름', ahead: 123, behind: 4567 }, { ...busy, branch: 'a한b한c한d한', ahead: 1 }]
  for (const g of wide) {
    for (let room = 0; room <= 80; room++) {
      const f = fitGitRow(g, room, L)
      expect(f.count).toBe('12 files')
      // Narrower than a gap and the count, the count alone overruns: it never gives way.
      if (room >= 1 + cells(f.count)) expect(width(f)).toBeLessThanOrEqual(room)
    }
  }
})

test('a cut branch keeps its ahead and behind marks while the name has room', () => {
  const g = { branch: 'feature/long-branch-name', ahead: 1, behind: 0, changed: 0, staged: 0, unstaged: 0, untracked: 0 }
  expect(fitGitRow(g, 20, L).left).toBe('feature/lo… ↑1')
  expect(fitGitRow(g, 12, L).left).toBe('featu…')
  // The name fits and the marks do not: the cut mark says something is hidden.
  expect(fitGitRow({ branch: 'main', ahead: 12, behind: 3, changed: 0 }, 12, L).left).toBe('main…')
  expect(fitGitRow({ branch: 'main', ahead: 1, behind: 0, changed: 0 }, 10, L).left).toBe('mai…')
})

test('a value stored without the three counts shows the count alone', () => {
  expect(fitGitRow({ branch: 'main', ahead: 0, behind: 0, changed: 3 }, 42, L)).toEqual({ left: 'main', count: '3 files', breakdown: null })
})

test('a double-width branch name never overruns', () => {
  const f = fitGitRow({ ...busy, branch: '기능/아주-긴-한글-브랜치-이름-입니다-정말로' }, 42, L)
  expect(width(f)).toBeLessThanOrEqual(42)
  expect(f.left.endsWith('…')).toBe(true)
})
