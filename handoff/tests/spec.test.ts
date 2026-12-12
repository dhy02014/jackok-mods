import { expect, test } from 'claude-code/testing'

import { cells } from '../hooks/cells'
import { NEXT_CELLS, TITLE_CELLS, TOOLS, toolsFor, tooWide } from '../hooks/spec'

test('the language setting asks for every text field of a card in that language, once, in card', () => {
  const write = toolsFor('korean').find(t => t.name === 'card')!
  expect(write.description).toContain('Write title, next, summary and body in korean')
  expect(JSON.stringify(write.inputSchema)).not.toContain('korean')
  expect(toolsFor('korean').find(t => t.name === 'list')).toEqual(TOOLS[1])
  // Closing a card is `card` with status done; no separate close tool.
  expect(TOOLS.map(t => t.name)).toEqual(['card', 'list'])
  expect(toolsFor(undefined)).toBe(TOOLS)
  expect(toolsFor('  ')).toBe(TOOLS)
})

test('widths count terminal cells: Hangul is 2, so the caps hold 20 Hangul in a title and 30 in next', () => {
  expect(cells('abc')).toBe(3)
  expect(cells('가나다')).toBe(6)
  expect(cells('#1 개인 mods')).toBe(12)
  expect(tooWide('title', '가'.repeat(TITLE_CELLS / 2))).toBeUndefined()
  expect(tooWide('title', '가'.repeat(TITLE_CELLS / 2 + 1))).toBe(
    `card: title is ${TITLE_CELLS + 2} cells wide; the limit is ${TITLE_CELLS} (a Hangul or CJK character is 2). Write it shorter.`,
  )
  expect(tooWide('next', 'x'.repeat(NEXT_CELLS))).toBeUndefined()
  expect(tooWide('next', '나'.repeat(NEXT_CELLS / 2 + 1))).toContain(`next is ${NEXT_CELLS + 2} cells wide; the limit is ${NEXT_CELLS}`)
  // The spec names both caps.
  const spec = JSON.stringify(TOOLS[0].inputSchema)
  expect(spec).toContain(`at most ${TITLE_CELLS} cells`)
  expect(spec).toContain(`at most ${NEXT_CELLS} cells`)
})

test('the card spec asks for a card only when the user wants one, never on the model’s own initiative', () => {
  const card = TOOLS.find(t => t.name === 'card')!.description
  expect(card).toMatch(/only when the user asks for a handoff or to save work for a later session/)
  expect(card).not.toMatch(/session end|when work remains/)
  // A doc is named, never one the model creates on its own.
  expect(card).not.toMatch(/Put a long body/)
  expect(card).toMatch(/an existing doc via `doc`/)
})

test('the model-facing specs stay small, language suffix included, and name no workflow', () => {
  const spec = toolsFor('korean').map(t => t.description + JSON.stringify(t.inputSchema)).join('')
  expect(spec.length).toBeLessThan(1800)
  // Character classes keep this guard out of a plain-text grep for the same words.
  expect(spec).not.toMatch(/worktree|ff[-]only|_unuse[d]|docs\/handoff/)
})
