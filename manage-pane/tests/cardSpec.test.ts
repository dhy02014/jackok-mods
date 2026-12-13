import { expect, test } from 'claude-code/testing'

import { cells } from '../hooks/strings'
import { CARD_TOOLS, cardToolsFor, NEXT_CELLS, TITLE_CELLS, tooWide } from '../hooks/cardSpec'
import { MAIN, stub } from './cardFixture'

test('the language setting asks for every text field of a card in that language, once, in card', () => {
  const write = cardToolsFor('korean').find(t => t.name === 'card')!
  expect(write.description).toContain('Write title, next, summary and body in korean')
  expect(JSON.stringify(write.inputSchema)).not.toContain('korean')
  expect(cardToolsFor('korean').find(t => t.name === 'card_list')).toEqual(CARD_TOOLS[1])
  // Closing a card is `card` with status done; no separate close tool.
  expect(CARD_TOOLS.map(t => t.name)).toEqual(['card', 'card_list'])
  expect(cardToolsFor(undefined)).toBe(CARD_TOOLS)
  expect(cardToolsFor('  ')).toBe(CARD_TOOLS)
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
  const spec = JSON.stringify(CARD_TOOLS[0].inputSchema)
  expect(spec).toContain(`at most ${TITLE_CELLS} cells`)
  expect(spec).toContain(`at most ${NEXT_CELLS} cells`)
})

test('the card spec asks for a card only when the user wants one, never on the model’s own initiative', () => {
  const card = CARD_TOOLS.find(t => t.name === 'card')!.description
  expect(card).toMatch(/only when the user asks for a handoff or to save work for a later session/)
  expect(card).not.toMatch(/session end|when work remains/)
  // A doc is named, never one the model creates on its own.
  expect(card).not.toMatch(/Put a long body/)
  expect(card).toMatch(/an existing doc via `doc`/)
})

test('the model-facing specs stay small, language suffix included, and name no workflow', () => {
  const spec = cardToolsFor('korean').map(t => t.description + JSON.stringify(t.inputSchema)).join('')
  expect(spec.length).toBeLessThan(1950)
  // open is a boolean beside slug; the body field says which items make a card openable.
  const card = CARD_TOOLS[0].inputSchema.properties
  expect(card.open.type).toBe('boolean')
  expect(card.open.description).toMatch(/`slug`.*`- \[ \]`/)
  expect(card.body.description).toContain('`- [ ]` items')
  // Character classes keep this guard out of a plain-text grep for the same words.
  expect(spec).not.toMatch(/worktree|ff[-]only|_unuse[d]|docs\/handoff/)
})

test('the card tools register with their traits: card_list read-only and safe to run alongside others, card destructive; each titled with when to use it', async ($, on) => {
  const { specs } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const cardSpecs = specs.filter(s => String(s.name).startsWith('card'))
  const [card, list] = cardSpecs
  expect(list).toMatchObject({ name: 'card_list', isReadOnly: true, isConcurrencySafe: true, title: 'List handoff cards' })
  expect(list!.isDestructive).toBeUndefined()
  expect(card).toMatchObject({ name: 'card', isDestructive: true, title: 'Write handoff card' })
  expect(card!.isReadOnly).toBeUndefined()
  expect(card!.isConcurrencySafe).toBeUndefined()
  // The engine takes a whenToUse of one line, at most 400 characters; it never asks for a card unasked.
  for (const s of cardSpecs) expect(String(s.whenToUse)).toMatch(/^When [^\n]{10,390}$/)
  expect(String(card!.whenToUse)).toMatch(/only when the user asks/)
})
