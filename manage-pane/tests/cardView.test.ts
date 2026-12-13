import { expect, test } from 'claude-code/testing'

import { card, CARDS, LIST, MAIN, mountDock, paneRows, said, stub, WORKTREE, WRITE } from './cardFixture'

const START = { cwd: MAIN, surface: 'terminal', isInteractive: true } as const
const shows = async (ui: { drawn: () => Promise<unknown> }, title: string) => (await paneRows(ui)).some(r => r.includes(title))

test('a background refresh that ends after a newer one leaves the newer cards in the pane', async ($, on) => {
  const { files, clock, holdNextList } = stub(on, { files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start(START)
  const ui = await mountDock($, 30)
  holdNextList(1000)
  // Going idle starts a refresh and does not wait: its listing, which saw only Seen, is held.
  await $.session.state({ status: 'busy' })
  await $.session.state({ status: 'idle' })
  // This session's own write reloads the view after it.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Later', next: 'n' }))).toMatch(/^Created/)
  expect(await shows(ui, 'Later')).toBe(true)
  await clock.advance(1000)
  expect(await shows(ui, 'Later')).toBe(true)
  expect(files.size).toBe(2)
})

test('the Handoff section refreshes when the session turns idle or waiting, once per change, never while busy', async ($, on) => {
  const { files, clock } = stub(on, { files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start(START)
  const ui = await mountDock($, 30)
  const state = async (e: { status: 'busy' | 'waiting' | 'idle'; waitingFor?: 'permission prompt' }) => {
    await $.session.state(e)
    await clock.settle()
  }
  expect(await shows(ui, 'Seen')).toBe(true)
  files.set(`${CARDS}/2026-10-11-busy.md`, card({ title: 'Busy' }))
  await state({ status: 'busy' })
  expect(await shows(ui, 'Busy')).toBe(false)
  // Waiting on a permission prompt: another session's card shows while the person is looking.
  await state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(await shows(ui, 'Busy')).toBe(true)
  files.set(`${CARDS}/2026-10-11-idle.md`, card({ title: 'Idle' }))
  await state({ status: 'idle' })
  expect(await shows(ui, 'Idle')).toBe(true)
  // A second idle with no change between is no transition: the pane keeps what it read.
  files.delete(`${CARDS}/2026-10-11-busy.md`)
  files.set(`${CARDS}/2026-10-11-again.md`, card({ title: 'Again' }))
  await state({ status: 'idle' })
  expect(await shows(ui, 'Again')).toBe(false)
  expect(await shows(ui, 'Busy')).toBe(true)
})

test('a cwd change reads the cards of the workspace the session moved to; a card_list call changes nothing drawn', async ($, on) => {
  const OUT = '/home/u/other'
  stub(on, { files: { [`${CARDS}/2026-10-10-main.md`]: card({ title: 'Main card' }), [`${OUT}/handoff/2026-10-10-out.md`]: card({ title: 'Outside card' }) } })
  await $.session.start(START)
  const ui = await mountDock($, 30)
  expect(await shows(ui, 'Main card')).toBe(true)
  // A worktree of the repo keeps the main checkout's cards.
  await $.classic.CwdChanged({ old_cwd: MAIN, new_cwd: WORKTREE })
  expect(await shows(ui, 'Main card')).toBe(true)
  await $.classic.CwdChanged({ old_cwd: WORKTREE, new_cwd: OUT })
  expect(await shows(ui, 'Outside card')).toBe(true)
  expect(await shows(ui, 'Main card')).toBe(false)
  await $.tool.call({ tool: LIST })
  expect(await shows(ui, 'Outside card')).toBe(true)
})

test('a git that does not answer within its limit leaves the view as it was and holds no turn', async ($, on) => {
  const { files, clock, gitHang } = stub(on, { files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start(START)
  const ui = await mountDock($, 30)
  gitHang.ms = 6000
  files.set(`${CARDS}/2026-10-11-new.md`, card({ title: 'Newer' }))
  // The state change returns at once, the probe still out.
  await $.session.state({ status: 'busy' })
  await $.session.state({ status: 'idle' })
  await clock.advance(6000)
  expect(await shows(ui, 'Seen')).toBe(true)
  expect(await shows(ui, 'Newer')).toBe(false)
})

test('a non-interactive session reads no cards for a pane: no git, no listing, no timer, on start, a state change, a cwd change or a card write', async ($, on) => {
  const { runs, afters, clock, panes, lists } = stub(on, { files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: false })
  await $.session.state({ status: 'idle' })
  await $.session.state({ status: 'waiting' })
  await $.classic.CwdChanged({ old_cwd: MAIN, new_cwd: `${MAIN}/sub` })
  await clock.settle()
  expect(runs).toEqual([])
  expect(lists).toEqual([])
  expect(afters).toEqual([])
  expect([...panes]).toEqual([])
  // The card tool lists the folder once for its own answer and not again for a view.
  await $.tool.call({ tool: WRITE, title: 'Quiet', next: 'n' })
  expect(lists).toHaveLength(1)
  expect(afters).toEqual([])
})
