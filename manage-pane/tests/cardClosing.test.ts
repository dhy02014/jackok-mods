import { expect, test } from 'claude-code/testing'

import { freeName, parseCard } from '../hooks/cards'
import { card, CARDS, CLOSED, HOME, LIST, MAIN, onlyGit, said, stub, WRITE } from './cardFixture'

test('closing moves the card into handoff/closed/ with the engine’s rename, the folder made by the claim on its name; no process runs but git', async ($, on) => {
  const { files, runs, renames } = stub(on, {
    files: { [`${CARDS}/2026-10-01-a.md`]: card({ title: 'A' }), [`${CARDS}/2026-10-02-b.md`]: card({ title: 'B' }) },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: WRITE, slug: 'a', status: 'done' })
  expect(files.get(`${CLOSED}/2026-10-01-a.md`)).toBe(card({ title: 'A' }))
  expect(files.has(`${CARDS}/2026-10-01-a.md`)).toBe(false)
  expect(renames).toEqual([[`${CARDS}/2026-10-01-a.md`, `${CLOSED}/2026-10-01-a.md`]])
  await $.tool.call({ tool: WRITE, slug: 'b', status: 'done' })
  expect(files.get(`${CLOSED}/2026-10-02-b.md`)).toBe(card({ title: 'B' }))
  expect(onlyGit(runs)).toBe(true)
})

test('a file that takes the closed name after the listing is never replaced: the claim fails and the card stays', async ($, on) => {
  const { files, renames } = stub(on, {
    files: { [`${CARDS}/2026-10-01-a.md`]: card({ title: 'A' }), [`${CLOSED}/2026-10-01-a.md`]: 'THEIRS' },
    unlisted: [`${CLOSED}/2026-10-01-a.md`],
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'a', status: 'done' }))).toBe(
    'card: left ~/repo/handoff/2026-10-01-a.md in place: a file took the name 2026-10-01-a.md in its folder meanwhile',
  )
  expect(files.get(`${CLOSED}/2026-10-01-a.md`)).toBe('THEIRS')
  expect(files.get(`${CARDS}/2026-10-01-a.md`)).toBe(card({ title: 'A' }))
  expect(renames).toEqual([])
})

test('a card or doc whose name is taken in closed/ moves under the next free -2, -3 name; both files are kept', async ($, on) => {
  const withDoc = (title: string, doc: string) => card({ title }).replace('---\n', `---\ndoc: ${doc}\n`)
  const { files } = stub(on, {
    files: {
      [`${CARDS}/2026-10-01-moved.md`]: withDoc('Moved', '~/repo/plans/mine.md'),
      [`${MAIN}/plans/mine.md`]: 'MINE',
      [`${CLOSED}/2026-10-01-moved.md`]: 'OLD CARD',
      [`${CLOSED}/mine.md`]: 'OLD DOC',
      [`${CLOSED}/mine-2.md`]: 'OLDER DOC',
    },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'moved', status: 'done' }))).toBe(
    'Closed /home/u/repo/handoff/2026-10-01-moved.md into /home/u/repo/handoff/closed/2026-10-01-moved-2.md\n' +
      'Moved its doc ~/repo/plans/mine.md to ~/repo/handoff/closed/mine-3.md',
  )
  expect(files.get(`${CLOSED}/2026-10-01-moved.md`)).toBe('OLD CARD')
  expect(parseCard('f', files.get(`${CLOSED}/2026-10-01-moved-2.md`)!)?.title).toBe('Moved')
  expect(files.get(`${CLOSED}/mine.md`)).toBe('OLD DOC')
  expect(files.get(`${CLOSED}/mine-2.md`)).toBe('OLDER DOC')
  expect(files.get(`${CLOSED}/mine-3.md`)).toBe('MINE')
  expect(parseCard('f', files.get(`${CLOSED}/2026-10-01-moved-2.md`)!)?.doc).toBe('~/repo/handoff/closed/mine-3.md')
  expect(files.has(`${MAIN}/plans/mine.md`)).toBe(false)
})

test('a rename that fails leaves the card where it was, says why, and drops its empty claim on the closed name', async ($, on) => {
  const { files } = stub(on, { fail: 'rename', files: { [`${CARDS}/2026-10-01-a.md`]: card({ title: 'A' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'a', status: 'done' }))).toMatch(
    /^card: left ~\/repo\/handoff\/2026-10-01-a\.md in place: move failed: .*EACCES: permission denied, rename/,
  )
  expect(files.get(`${CARDS}/2026-10-01-a.md`)).toBe(card({ title: 'A' }))
  expect([...files.keys()].some(p => p.startsWith(`${CLOSED}/`))).toBe(false)
  // Still open, so still listed.
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[open] A — ${CARDS}/2026-10-01-a.md`)
})

test('a closed folder that cannot be written leaves the card in place and renames nothing', async ($, on) => {
  const { files, renames } = stub(on, { fail: 'closed', files: { [`${CARDS}/2026-10-01-a.md`]: card({ title: 'A' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'a', status: 'done' }))).toMatch(
    /^card: left ~\/repo\/handoff\/2026-10-01-a\.md in place: could not claim 2026-10-01-a\.md in its folder: .*EACCES/,
  )
  expect(files.has(`${CARDS}/2026-10-01-a.md`)).toBe(true)
  expect(renames).toEqual([])
})

test('done moves the doc into closed/ only from inside the repo and when no open card still names it', async ($, on) => {
  const withDoc = (title: string, doc: string) => card({ title }).replace('---\n', `---\ndoc: ${doc}\n`)
  const PLAN = `${MAIN}/plans`
  const { files } = stub(on, {
    files: {
      [`${CARDS}/2026-10-01-moved.md`]: withDoc('Moved', '~/repo/plans/mine.md'),
      [`${PLAN}/mine.md`]: 'MINE',
      [`${PLAN}/sibling.md`]: 'SIBLING',
      [`${CARDS}/2026-10-02-outside.md`]: withDoc('Outside', '~/elsewhere/notes.md'),
      [`${HOME}/elsewhere/notes.md`]: 'NOTES',
      [`${CARDS}/2026-10-03-shared-a.md`]: withDoc('Shared A', `${PLAN}/shared.md`),
      [`${CARDS}/2026-10-04-shared-b.md`]: withDoc('Shared B', '~/repo/plans/shared.md'),
      [`${PLAN}/shared.md`]: 'SHARED',
      [`${CARDS}/2026-10-05-gone.md`]: withDoc('Gone', '~/repo/plans/gone.md'),
      [`${CARDS}/2026-10-06-again.md`]: withDoc('Again', '~/repo/handoff/closed/old.md'),
      [`${CLOSED}/old.md`]: 'OLD',
    },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const close = async (slug: string) => said(await $.tool.call({ tool: WRITE, slug, status: 'done' }))

  // Only the file moves; its folder and siblings stay.
  expect(await close('moved')).toBe(
    'Closed /home/u/repo/handoff/2026-10-01-moved.md into /home/u/repo/handoff/closed/2026-10-01-moved.md\n' +
      'Moved its doc ~/repo/plans/mine.md to ~/repo/handoff/closed/mine.md',
  )
  expect(files.has(`${PLAN}/mine.md`)).toBe(false)
  expect(files.get(`${CLOSED}/mine.md`)).toBe('MINE')
  expect(files.get(`${PLAN}/sibling.md`)).toBe('SIBLING')

  expect(await close('outside')).toBe(
    'Closed /home/u/repo/handoff/2026-10-02-outside.md into /home/u/repo/handoff/closed/2026-10-02-outside.md\n' +
      'Left its doc ~/elsewhere/notes.md in place: outside this repo.',
  )
  expect(files.get(`${HOME}/elsewhere/notes.md`)).toBe('NOTES')

  // One card names the doc absolute, the other with `~`: the same file, kept for the open one.
  expect(await close('shared-a')).toBe(
    'Closed /home/u/repo/handoff/2026-10-03-shared-a.md into /home/u/repo/handoff/closed/2026-10-03-shared-a.md\n' +
      'Left its doc ~/repo/plans/shared.md in place: card 2026-10-04-shared-b.md still names it.',
  )
  expect(files.get(`${PLAN}/shared.md`)).toBe('SHARED')
  // The last card naming it takes it along.
  expect(await close('shared-b')).toMatch(/\nMoved its doc ~\/repo\/plans\/shared\.md to ~\/repo\/handoff\/closed\/shared\.md$/)
  expect(files.get(`${CLOSED}/shared.md`)).toBe('SHARED')

  expect(await close('gone')).toBe(
    'Closed /home/u/repo/handoff/2026-10-05-gone.md into /home/u/repo/handoff/closed/2026-10-05-gone.md\n' +
      'Left its doc ~/repo/plans/gone.md in place: not found.',
  )
  expect(await close('again')).toMatch(/\nLeft its doc ~\/repo\/handoff\/closed\/old\.md in place: it is inside handoff\/\.$/)
  expect(files.get(`${CLOSED}/old.md`)).toBe('OLD')
})

test('a doc moves only as a tracked file outside handoff/ that no open card overlaps; anything else stays', async ($, on) => {
  const withDoc = (title: string, doc: string) => card({ title }).replace('---\n', `---\ndoc: ${doc}\n`)
  const PLAN = `${MAIN}/plans`
  const { files, renames } = stub(on, {
    untracked: [`${PLAN}/untracked.md`],
    files: {
      [`${CARDS}/2026-10-01-dots.md`]: withDoc('Dots', '~/repo/plans/../plans/x.md'),
      [`${PLAN}/x.md`]: 'X',
      [`${CARDS}/2026-10-02-card.md`]: withDoc('Card', '~/repo/handoff/2026-10-03-target.md'),
      [`${CARDS}/2026-10-03-target.md`]: card({ title: 'Target' }),
      [`${CARDS}/2026-10-04-untracked.md`]: withDoc('Untracked', '~/repo/plans/untracked.md'),
      [`${PLAN}/untracked.md`]: 'UNTRACKED',
      [`${CARDS}/2026-10-05-inner.md`]: withDoc('Inner', '~/repo/notes/a.md'),
      [`${CARDS}/2026-10-06-outer.md`]: withDoc('Outer', '~/repo/notes'),
      [`${MAIN}/notes/a.md`]: 'A',
      [`${MAIN}/notes/b.md`]: 'B',
    },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const docLine = async (slug: string) => said(await $.tool.call({ tool: WRITE, slug, status: 'done' })).split('\n')[1]
  expect(await docLine('dots')).toBe('Left its doc ~/repo/plans/../plans/x.md in place: the path has a . or .. segment.')
  // Another card is no doc to retire: anything under handoff/ stays.
  expect(await docLine('card')).toBe('Left its doc ~/repo/handoff/2026-10-03-target.md in place: it is inside handoff/.')
  expect(files.get(`${CARDS}/2026-10-03-target.md`)).toBe(card({ title: 'Target' }))
  expect(await docLine('untracked')).toBe('Left its doc ~/repo/plans/untracked.md in place: git does not track it in this repo.')
  // An open card naming the folder that holds the doc keeps it, as one naming the doc itself would.
  expect(await docLine('inner')).toBe('Left its doc ~/repo/notes/a.md in place: card 2026-10-06-outer.md names ~/repo/notes, which overlaps it.')
  // A folder is never moved, even when no other card names it.
  expect(await docLine('outer')).toBe('Left its doc ~/repo/notes in place: it is a folder.')
  for (const [p, text] of [[`${PLAN}/x.md`, 'X'], [`${PLAN}/untracked.md`, 'UNTRACKED'], [`${MAIN}/notes/a.md`, 'A'], [`${MAIN}/notes/b.md`, 'B']]) {
    expect(files.get(p!)).toBe(text)
  }
  // Only the five cards moved.
  expect(renames.map(([from]) => from)).toEqual(
    ['01-dots', '02-card', '04-untracked', '05-inner', '06-outer'].map(s => `${CARDS}/2026-10-${s}.md`),
  )
})

test('a closed card whose doc moved names the doc’s new path; a doc: line it cannot edit is said, the copy untouched', async ($, on) => {
  const twoDocs = card({ title: 'Two' }).replace('---\n', '---\ndoc: ~/repo/plans/old.md\ndoc: ~/repo/plans/two.md\n')
  const { files } = stub(on, {
    files: {
      [`${CARDS}/2026-10-01-one.md`]: card({ title: 'One' }).replace('---\n', '---\ndoc: ~/repo/plans/one.md\n') + 'Body\n',
      [`${MAIN}/plans/one.md`]: 'ONE',
      [`${CARDS}/2026-10-02-two.md`]: twoDocs,
      [`${MAIN}/plans/two.md`]: 'TWO',
    },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'one', status: 'done' }))).toBe(
    'Closed /home/u/repo/handoff/2026-10-01-one.md into /home/u/repo/handoff/closed/2026-10-01-one.md\n' +
      'Moved its doc ~/repo/plans/one.md to ~/repo/handoff/closed/one.md',
  )
  // Only the doc: line changed.
  expect(files.get(`${CLOSED}/2026-10-01-one.md`)).toBe(card({ title: 'One' }).replace('---\n', '---\ndoc: ~/repo/handoff/closed/one.md\n') + 'Body\n')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'two', status: 'done' }))).toBe(
    'Closed /home/u/repo/handoff/2026-10-02-two.md into /home/u/repo/handoff/closed/2026-10-02-two.md\n' +
      'Moved its doc ~/repo/plans/two.md to ~/repo/handoff/closed/two.md\n' +
      'The closed card ~/repo/handoff/closed/2026-10-02-two.md still names its old doc path: its doc: line could not be edited.',
  )
  expect(files.get(`${CLOSED}/2026-10-02-two.md`)).toBe(twoDocs)
  expect(files.get(`${CLOSED}/two.md`)).toBe('TWO')
})

test('a doc whose name differs only in case from one in closed/ takes the next free name', async ($, on) => {
  const { files } = stub(on, {
    files: {
      [`${CARDS}/2026-10-01-a.md`]: card({ title: 'A' }).replace('---\n', '---\ndoc: ~/repo/plans/Plan.md\n'),
      [`${MAIN}/plans/Plan.md`]: 'NEW',
      [`${CLOSED}/plan.md`]: 'OLD',
    },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'a', status: 'done' }))).toMatch(/\nMoved its doc ~\/repo\/plans\/Plan\.md to ~\/repo\/handoff\/closed\/Plan-2\.md$/)
  expect(files.get(`${CLOSED}/plan.md`)).toBe('OLD')
  expect(files.get(`${CLOSED}/Plan-2.md`)).toBe('NEW')
  expect(freeName('Plan.md', new Set(['plan.md', 'PLAN-2.md']))).toBe('Plan-3.md')
})

test('native Windows: USERPROFILE for home, the card and doc closed into handoff\\closed by the engine’s rename, no process but git', async ($, on) => {
  const cwd = 'C:\\Users\\u\\repo'
  const { files, runs } = stub(on, {
    cwd,
    env: { OS: 'Windows_NT', USERPROFILE: 'C:\\Users\\u' },
    git: { 'C:/Users/u/repo': 'C:/Users/u/repo/.git\nC:/Users/u/repo' },
    files: { '/Users/u/repo/plans/plan.md': 'PLAN' },
  })
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Port', next: 'Test it', doc: 'C:\\Users\\u\\repo\\plans\\plan.md' }))).toBe(
    'Created C:/Users/u/repo/handoff/2026-10-11-port.md\nslug: port',
  )
  expect(files.has('/Users/u/repo/handoff/2026-10-11-port.md')).toBe(true)
  expect(said(await $.tool.call({ tool: LIST }))).toBe(
    '[open] Port — C:/Users/u/repo/handoff/2026-10-11-port.md (doc: C:/Users/u/repo/plans/plan.md)',
  )
  expect(said(await $.tool.call({ tool: WRITE, slug: 'port', status: 'done' }))).toBe(
    'Closed C:/Users/u/repo/handoff/2026-10-11-port.md into C:/Users/u/repo/handoff/closed/2026-10-11-port.md\n' +
      'Moved its doc ~/repo/plans/plan.md to ~/repo/handoff/closed/plan.md',
  )
  expect(files.has('/Users/u/repo/handoff/2026-10-11-port.md')).toBe(false)
  expect(files.has('/Users/u/repo/handoff/closed/2026-10-11-port.md')).toBe(true)
  expect(files.has('/Users/u/repo/plans/plan.md')).toBe(false)
  expect(files.get('/Users/u/repo/handoff/closed/plan.md')).toBe('PLAN')
  expect(parseCard('f', files.get('/Users/u/repo/handoff/closed/2026-10-11-port.md')!)?.doc).toBe('~/repo/handoff/closed/plan.md')
  expect(onlyGit(runs)).toBe(true)
  expect(runs.some(argv => argv.some(a => a.startsWith('/bin/')))).toBe(false)
  expect([...files.keys()].some(p => p.endsWith('.tmp'))).toBe(false)
})

test('native Windows: a path holding a character cmd would run as a command still closes, since no shell sees it', async ($, on) => {
  const cwd = 'C:\\Users\\Tom&Jerry\\repo'
  const { files } = stub(on, {
    cwd,
    env: { USERPROFILE: 'C:\\Users\\Tom&Jerry' },
    git: { 'C:/Users/Tom&Jerry/repo': 'C:/Users/Tom&Jerry/repo/.git\nC:/Users/Tom&Jerry/repo' },
    files: { '/Users/Tom&Jerry/repo/handoff/2026-10-10-a.md': card({ title: 'A' }) },
  })
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'a', status: 'done' }))).toBe(
    'Closed C:/Users/Tom&Jerry/repo/handoff/2026-10-10-a.md into C:/Users/Tom&Jerry/repo/handoff/closed/2026-10-10-a.md',
  )
  expect(files.get('/Users/Tom&Jerry/repo/handoff/closed/2026-10-10-a.md')).toBe(card({ title: 'A' }))
})
