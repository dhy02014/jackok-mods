import { expect, test } from 'claude-code/testing'

import { parseCard } from '../hooks/cards'
import { card, CARDS, MAIN, said, stub, WRITE } from './cardFixture'

// A script may run several card calls at once (Promise.all): titles that slug alike each get their own file.
test('two creates at once whose titles slug alike write two cards, neither over the other', async ($, on) => {
  const { files } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const made = await Promise.all([
    $.tool.call({ tool: WRITE, title: '첫 카드', next: 'n1' }),
    $.tool.call({ tool: WRITE, title: '둘째 카드', next: 'n2' }),
  ])
  expect(made.map(said)).toEqual([
    `Created ${CARDS}/2026-10-11-handoff.md\nslug: handoff`,
    `Created ${CARDS}/2026-10-11-handoff-2.md\nslug: handoff-2`,
  ])
  expect([`${CARDS}/2026-10-11-handoff.md`, `${CARDS}/2026-10-11-handoff-2.md`].map(p => parseCard('f', files.get(p) ?? '')?.title)).toEqual(['첫 카드', '둘째 카드'])
})

// A card already in the folder: the listing a call starts with has a folder to list, so it can be held.
const SEED = `${CARDS}/2026-10-01-seed.md`

test('a card call that waited out its time limit behind an earlier one writes nothing', async ($, on) => {
  const { files, clock, holdNextList } = stub(on, { files: { [SEED]: card({ title: 'Seed' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  // The start's own view read, left running, lists the folder first.
  await clock.settle()
  // The first call's folder listing answers only after 39.5 s: past the second call's queue
  // limit (its 40 s budget less the margin), short of the 40 s bound that would make the first late.
  holdNextList(39_500)
  const first = $.tool.call({ tool: WRITE, title: 'Slow', next: 'n1' })
  const second = $.tool.call({ tool: WRITE, title: 'Queued', next: 'n2' })
  await clock.settle()
  await clock.advance(39_500)
  const [a, b] = await Promise.all([first, second])
  expect(said(a)).toBe(`Created ${CARDS}/2026-10-11-slow.md\nslug: slow`)
  expect(said(b)).toBe('card: earlier card calls took too long, so this one did not run; no card changed. Call it again.')
  expect([...files.keys()].filter(p => p.startsWith(`${CARDS}/`))).toEqual([SEED, `${CARDS}/2026-10-11-slow.md`])
})

const QUEUED = 'card: earlier card calls took too long, so this one did not run; no card changed. Call it again.'

// The engine's own 40 s hook limit runs on real time, so this test waits it out. Time the
// running call spends inside `$` calls does not count, so it alone is not timed out; its listing
// answers at 39.5 s of the mock clock, short of the 40 s bound that would make it late.
test('calls the engine times out while queued are told to call again and never write later', { timeoutMs: 45_000 }, async ($, on) => {
  const { files, clock, holdNextList } = stub(on, { files: { [SEED]: card({ title: 'Seed' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await clock.settle()
  holdNextList(39_500)
  const slow = $.tool.call({ tool: WRITE, tool_use_id: 's1', title: 'Slow', next: 'n' } as never)
  const queued = [
    $.tool.call({ tool: WRITE, tool_use_id: 'q2', title: 'Queued', next: 'n' } as never),
    $.tool.call({ tool: WRITE, tool_use_id: 'q3', title: 'Later', next: 'n' } as never),
  ]
  await clock.settle()
  expect((await Promise.all(queued)).map(said)).toEqual([QUEUED, QUEUED])
  await clock.advance(39_500)
  expect(said(await slow)).toBe(`Created ${CARDS}/2026-10-11-slow.md\nslug: slow`)
  await clock.settle()
  expect([...files.keys()].filter(p => p.startsWith(`${CARDS}/`))).toEqual([SEED, `${CARDS}/2026-10-11-slow.md`])
})

test('a card call whose write never settles holds later calls for no longer than the hook limit', async ($, on) => {
  const { files, clock, writeHang, afters } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  writeHang.isOn = true
  void $.tool.call({ tool: WRITE, tool_use_id: 's1', title: 'Stuck', next: 'n' } as never)
  await clock.settle()
  // One timer bounds the stuck call, set for its hook limit; the pane's own 1 ms timers are not it.
  expect(afters.filter(a => (a as { ms?: number }).ms !== 1)).toEqual([expect.objectContaining({ ms: 40_000 })])
  await clock.advance(40_000)
  writeHang.isOn = false
  expect(said(await $.tool.call({ tool: WRITE, title: 'Later', next: 'n' }))).toBe(`Created ${CARDS}/2026-10-11-later.md\nslug: later`)
  expect(files.has(`${CARDS}/2026-10-11-later.md`)).toBe(true)
})

test('a card call in a non-interactive session starts no timer', async ($, on) => {
  const { afters } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: false })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Quiet', next: 'n' }))).toBe(`Created ${CARDS}/2026-10-11-quiet.md\nslug: quiet`)
  expect(afters).toEqual([])
})

test('a call the bound lets past a stuck write never writes the same card file', async ($, on) => {
  const { files, clock, writeHang } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  writeHang.isOn = true
  void $.tool.call({ tool: WRITE, tool_use_id: 's1', title: 'Stuck', next: 'n' } as never)
  await clock.settle()
  await clock.advance(40_000)
  writeHang.isOn = false
  // Same title, same day: the stuck write still holds that path, so this one is refused.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Stuck', next: 'm' }))).toMatch(/^card: earlier card calls took too long/)
  expect(files.has(`${CARDS}/2026-10-11-stuck.md`)).toBe(false)
})

test('a call that resumes after the bound let the queue past it writes nothing over a later card', async ($, on) => {
  const { files, clock, existsHang } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  existsHang.ms = 45_000
  const first = $.tool.call({ tool: WRITE, tool_use_id: 's1', title: 'Slow', next: 'first' } as never)
  await clock.settle()
  await clock.advance(40_000)
  expect(said(await $.tool.call({ tool: WRITE, title: 'Slow', next: 'second' }))).toBe(`Created ${CARDS}/2026-10-11-slow.md\nslug: slow`)
  await clock.advance(5_000)
  expect(said(await first)).toMatch(/^card: earlier card calls took too long/)
  expect(files.get(`${CARDS}/2026-10-11-slow.md`)).toMatch(/second/)
})

test('closing a card while a write to it is still pending is refused; the card stays open', async ($, on) => {
  const { files, clock, writeHang } = stub(on, { files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  writeHang.isOn = true
  void $.tool.call({ tool: WRITE, tool_use_id: 's1', slug: 'seen', next: 'm' } as never)
  await clock.settle()
  await clock.advance(40_000)
  writeHang.isOn = false
  expect(said(await $.tool.call({ tool: WRITE, slug: 'seen', status: 'done' }))).toMatch(/^card: earlier card calls took too long/)
  expect(files.has(`${CARDS}/2026-10-10-seen.md`)).toBe(true)
})
