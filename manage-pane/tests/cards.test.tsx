import { expect, test } from 'claude-code/testing'

import { absDir, ageLabel, cardAge, cardText, freeName, isPath, isStale, listText, ordered, parseCard, rootOf, shownDir, withStatusLine } from '../hooks/cards'
import { card, CARDS, HOME, MAIN, NOW, WORKTREE } from './cardFixture'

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

test('a card reading status: active parses with its session, writes back the same, lists first as [active]; a session line on any other status is dropped', () => {
  const text = '---\ntitle: Live\nstatus: active\nsession: 1f0c-aa\nnext: N\n---\n- [ ] a\n'
  const live = parseCard('2026-10-01-live.md', text)
  expect(live).toMatchObject({ status: 'active', session: '1f0c-aa' })
  expect(cardText(live!)).toBe(text)
  expect(parseCard('a.md', '---\ntitle: T\nstatus: open\nsession: x\nnext: N\n---')).toEqual({ file: 'a.md', title: 'T', status: 'open', next: 'N', body: '' })
  const held = parseCard('2026-10-02-held.md', card({ title: 'Held', status: 'hold' }))!
  const open = parseCard('2026-10-03-open.md', card({ title: 'Open' }))!
  expect(ordered([held, open, live!]).map(c => c.status)).toEqual(['active', 'open', 'hold'])
  expect(listText(CARDS, [open, live!], HOME).split('\n')[0]).toBe(`[active] Live — ${CARDS}/2026-10-01-live.md`)
})

test('withStatusLine sets the status line, puts the session line right after it or drops it, and leaves every other byte', () => {
  const text = '---\r\ntitle: T\r\nstatus: open\r\nnext: N\r\n---\r\nbody\r\n'
  const on = withStatusLine(text, 'active', 'sid-1')
  expect(on).toBe('---\r\ntitle: T\r\nstatus: active\r\nsession: sid-1\r\nnext: N\r\n---\r\nbody\r\n')
  expect(withStatusLine(on!, 'active', 'sid-1')).toBe(on)
  expect(withStatusLine(on!, 'open')).toBe(text)
  // No status line (the default open): one is added at the end of the frontmatter.
  expect(withStatusLine('---\ntitle: T\nnext: N\n---\n', 'active', 's')).toBe('---\ntitle: T\nnext: N\nstatus: active\nsession: s\n---\n')
  expect(withStatusLine('no frontmatter', 'open')).toBeUndefined()
})

test('withStatusLine keeps each untouched line ending in a file mixing CRLF and LF; a new line ends as the line it replaced', () => {
  const mixed = '---\ntitle: T\r\nstatus: open\nnext: N\n---\nb\n'
  const on = withStatusLine(mixed, 'active', 's')
  expect(on).toBe('---\ntitle: T\r\nstatus: active\nsession: s\nnext: N\n---\nb\n')
  expect(withStatusLine(on!, 'open')).toBe(mixed)
  expect(withStatusLine('---\ntitle: T\nstatus: open\r\nnext: N\n---\n', 'active', 's')).toBe('---\ntitle: T\nstatus: active\r\nsession: s\r\nnext: N\n---\n')
  // Appended with no status line: the new line ends as the old last line did, which keeps its own.
  expect(withStatusLine('---\r\ntitle: T\r\nnext: N\n---\n', 'open')).toBe('---\r\ntitle: T\r\nnext: N\nstatus: open\n---\n')
})

test('withStatusLine replaces every status line with one where the last stood, the one the parser reads', () => {
  const twice = '---\ntitle: T\nstatus: hold\nnext: N\nstatus: open\n---\nb\n'
  expect(parseCard('a.md', twice)?.status).toBe('open')
  const on = withStatusLine(twice, 'active', 's')
  expect(on).toBe('---\ntitle: T\nnext: N\nstatus: active\nsession: s\n---\nb\n')
  expect(parseCard('a.md', on!)).toMatchObject({ status: 'active', session: 's' })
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
  // The pane's label: hours inside a day of a known mtime, calendar days past it or without one.
  const HOUR = 3_600_000
  expect([0.5, 3.9, 23.9, 24, 72].map(h => ageLabel({ ...c, mtimeMs: NOW - h * HOUR }, NOW))).toEqual(['<1h', '3h', '23h', '1d', '3d'])
  expect(ageLabel({ ...c, mtimeMs: NOW + HOUR }, NOW)).toBe('<1h')
  expect(ageLabel(c, NOW)).toBe('71d')
  expect(isStale({ ...c, mtimeMs: new Date(2026, 8, 27, 12).getTime() }, NOW)).toBe(false)
  expect(isStale({ ...c, mtimeMs: new Date(2026, 8, 26, 12).getTime() }, NOW)).toBe(true)
})

test('freeName keeps the name when free, else numbers the stem before its extension', () => {
  expect(freeName('a.md', new Set())).toBe('a.md')
  expect(freeName('a.md', new Set(['a.md', 'a-2.md']))).toBe('a-3.md')
  expect(freeName('notes', new Set(['notes']))).toBe('notes-2')
  expect(freeName('.env', new Set(['.env']))).toBe('.env-2')
})
