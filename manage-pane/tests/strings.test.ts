import { expect, test } from 'claude-code/testing'
import { cells, headFit, tailFit } from '../hooks/strings'

test('widths are terminal cells: Hangul takes two, and a cut keeps the end', () => {
  expect([cells('worktree'), cells('워크트리'), cells('é')]).toEqual([8, 8, 1])
  expect([tailFit('워크트리', 8), tailFit('워크트리', 5), tailFit('워크트리', 6), tailFit('abcdef', 4)]).toEqual(['워크트리', '…트리', '…트리', '…def'])
})

test('a cut from the end keeps the start within the room, a wide character never split', () => {
  expect([headFit('워크트리', 8), headFit('워크트리', 5), headFit('워크트리', 6), headFit('abcdef', 4), headFit('abc', 0)]).toEqual(['워크트리', '워크…', '워크…', 'abc…', ''])
  for (const room of [1, 2, 3, 7, 9]) expect(cells(headFit('가나다라마바사', room))).toBeLessThanOrEqual(room)
})
