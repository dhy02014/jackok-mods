import { expect, test } from 'claude-code/testing'
import { cells, headFit, tailFit, wrapCells } from '../hooks/strings'

test('widths are terminal cells: Hangul takes two, and a cut keeps the end', () => {
  expect([cells('worktree'), cells('워크트리'), cells('é')]).toEqual([8, 8, 1])
  expect(cells('Ship it 🚀✅ now')).toBe(16)
  expect([tailFit('워크트리', 8), tailFit('워크트리', 5), tailFit('워크트리', 6), tailFit('abcdef', 4)]).toEqual(['워크트리', '…트리', '…트리', '…def'])
})

test('a cut from the end keeps the start within the room, a wide character never split', () => {
  expect([headFit('워크트리', 8), headFit('워크트리', 5), headFit('워크트리', 6), headFit('abcdef', 4), headFit('abc', 0)]).toEqual(['워크트리', '워크…', '워크…', 'abc…', ''])
  for (const room of [1, 2, 3, 7, 9]) expect(cells(headFit('가나다라마바사', room))).toBeLessThanOrEqual(room)
})

test('a 60-character subject wraps at the 44-column dock at spaces, every line within the room', () => {
  const subject = 'Rewrite the parser so that nested blocks keep their own span'
  expect(subject.length).toBe(60)
  const lines = wrapCells(subject, 44 - 2)
  expect(lines).toEqual(['Rewrite the parser so that nested blocks', 'keep their own span'])
  expect(lines.join(' ')).toBe(subject)
  // A word longer than a line is cut inside; Hangul counts two cells.
  expect(wrapCells('x'.repeat(50), 42)).toEqual(['x'.repeat(42), 'x'.repeat(8)])
  for (const line of wrapCells('작업 목록을 다시 정리하고 상태를 확인한 뒤 결과를 보고합니다 그리고 다음 단계로', 20)) expect(cells(line)).toBeLessThanOrEqual(20)
  expect(wrapCells('two\nlines  here', 44)).toEqual(['two lines here'])
})
