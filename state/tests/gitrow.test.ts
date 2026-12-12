import { expect, test } from 'claude-code/testing'
import { cells } from '../hooks/fit'
import { cutBranch, gitParts, statusCells, statusText } from '../hooks/gitrow'
import { t } from '../hooks/strings'

const L = t.band.git

test('the status spells out each kind of change, zero counts left out', () => {
  const p = gitParts({ branch: 'feat/x', ahead: 1, behind: 2, changed: 7, staged: 2, unstaged: 4, untracked: 1 }, L)
  expect(statusText(p, 'words', L)).toBe('7 files  staged 2 · modified 4 · new 1')
  expect(statusText(p, 'short', L)).toBe('7 files  S2 M4 ?1')
  expect(statusText(p, 'none', L)).toBe('7 files')
  expect(statusCells(p, 'words', L)).toBe(1 + cells('7 files  staged 2 · modified 4 · new 1'))
  const one = gitParts({ branch: 'main', ahead: 0, behind: 0, changed: 1, staged: 0, unstaged: 1, untracked: 0 }, L)
  expect(statusText(one, 'words', L)).toBe('1 file  modified 1')
})

test('a clean tree says so, with no breakdown', () => {
  const p = gitParts({ branch: 'main', ahead: 2, behind: 1, changed: 0, staged: 0, unstaged: 0, untracked: 0 }, L)
  expect(statusText(p, 'words', L)).toBe('clean')
  expect(cutBranch(p, 40)).toBe('main ↑2 ↓1')
})

test('a value stored without the three counts shows the count alone', () => {
  const p = gitParts({ branch: 'main', ahead: 0, behind: 0, changed: 3 }, L)
  expect(statusText(p, 'words', L)).toBe('3 files')
})

test('a cut branch keeps its ahead and behind marks while the name has room', () => {
  const p = gitParts({ branch: 'feature/long-branch-name', ahead: 1, behind: 0, changed: 0 }, L)
  expect(cutBranch(p, 14)).toBe('feature/lo… ↑1')
  expect(cutBranch(p, 6)).toBe('featu…')
  // The name fits and the marks do not: the cut mark says something is hidden.
  expect(cutBranch(gitParts({ branch: 'main', ahead: 12, behind: 3, changed: 0 }, L), 5)).toBe('main…')
})

test('a double-width branch name never overruns', () => {
  const p = gitParts({ branch: '기능/아주-긴-한글-브랜치-이름-입니다-정말로', ahead: 0, behind: 0, changed: 0 }, L)
  for (let w = 0; w <= 40; w++) expect(cells(cutBranch(p, w))).toBeLessThanOrEqual(w)
})
