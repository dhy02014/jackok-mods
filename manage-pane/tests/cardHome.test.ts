import { expect, test } from 'claude-code/testing'

import { card, CARDS, LIST, MAIN, OTHER, onlyGit, said, stub, WORKTREE, WRITE } from './cardFixture'

const START = { cwd: MAIN, surface: 'terminal', isInteractive: true } as const
const AWAY = `${OTHER}/.claude/worktrees/fix`
const THERE = `${OTHER}/handoff`
const two = {
  git: { [AWAY]: `${OTHER}/.git\n${AWAY}` },
  files: {
    [`${CARDS}/2026-10-10-mine.md`]: `${card({ title: 'Mine' })}- [ ] step one\n`,
    [`${CARDS}/2026-10-10-both.md`]: card({ title: 'Both here' }),
    [`${THERE}/2026-10-10-both.md`]: card({ title: 'Both there' }),
  },
}

test('in a worktree of another repo card_list lists its cards, then those of the repo the session started in; a worktree of its own repo lists them once', async ($, on) => {
  const { session, runs } = stub(on, two)
  await $.session.start(START)
  session.cwd = WORKTREE
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[open] Both here — ${CARDS}/2026-10-10-both.md\n[open] Mine — ${CARDS}/2026-10-10-mine.md`)
  session.cwd = AWAY
  expect(said(await $.tool.call({ tool: LIST }))).toBe(
    `[open] Both there — ${THERE}/2026-10-10-both.md\nIn repo, where this session started:\n[open] Both here — ${CARDS}/2026-10-10-both.md\n[open] Mine — ${CARDS}/2026-10-10-mine.md`,
  )
  expect(onlyGit(runs)).toBe(true)
})

test('from another repo a card of the starting one is updated, opened and closed where it is; a name both hold is the current repo’s, and a new card is written there', async ($, on) => {
  const { session, files } = stub(on, two)
  await $.session.start(START)
  session.cwd = AWAY
  expect(said(await $.tool.call({ tool: WRITE, slug: 'mine', next: 'later' }))).toContain(`Updated ${CARDS}/2026-10-10-mine.md`)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'mine', open: true }))).toContain(`Opened ${CARDS}/2026-10-10-mine.md: 1 task created`)
  expect(files.get(`${CARDS}/2026-10-10-mine.md`)).toContain('status: active')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'mine', status: 'done' }))).toContain(`Closed ${CARDS}/2026-10-10-mine.md into ${CARDS}/closed/`)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'both', status: 'done' }))).toContain(`Closed ${THERE}/2026-10-10-both.md`)
  expect(files.has(`${CARDS}/2026-10-10-both.md`)).toBe(true)
  expect(said(await $.tool.call({ tool: WRITE, title: 'Fresh', next: 'n' }))).toContain(`Created ${THERE}/2026-10-11-fresh.md`)
})

test('a session that never moved, or whose starting repo has no card, lists its own alone; a non-interactive one keeps the starting repo’s too', async ($, on) => {
  const { session, files } = stub(on, two)
  await $.session.start({ ...START, isInteractive: false })
  session.cwd = AWAY
  expect(said(await $.tool.call({ tool: LIST }))).toContain('In repo, where this session started:')
  for (const f of ['mine', 'both']) files.delete(`${CARDS}/2026-10-10-${f}.md`)
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[open] Both there — ${THERE}/2026-10-10-both.md`)
})
