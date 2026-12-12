import { expect, test } from 'claude-code/testing'

import { rootOf } from '../hooks/cards'
import { BAND, card, CARDS, HELD_LOAD, HOME, LIST, MAIN, said, stub, WENT_THROUGH, WORKTREE, WRITE } from './fixture'

test('git before 2.31 echoes --path-format: rootOf refuses it and the toplevel stands', async ($, on) => {
  expect(rootOf(`--path-format=absolute\n.git\n${MAIN}\n`)).toBeUndefined()
  expect(rootOf(`.git\n${MAIN}\n`)).toBeUndefined()
  expect(rootOf('C:/r/.git\nC:/r\n')).toBe('C:/r')
  const { files, runs } = stub(on, { cwd: WORKTREE, isGitOld: true })
  await $.session.start({ cwd: WORKTREE, surface: 'terminal', isInteractive: true })
  // The worktree's own toplevel, not a folder named after the echoed flag.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Old', next: 'n' }))).toBe('Created /home/u/repo/.claude/worktrees/feat/handoff/2026-10-11-old.md\nslug: old')
  expect(files.has(`${WORKTREE}/handoff/2026-10-11-old.md`)).toBe(true)
  expect(runs).toContainEqual(['git', '--no-optional-locks', 'rev-parse', '--show-toplevel'])
})

test('without git the session directory is the workspace: cards in <cwd>/handoff, closed into <cwd>/handoff/closed', { options: { hold_on_exit: true } }, async ($, on) => {
  const PLAIN = `${HOME}/plain`
  const { files } = stub(on, { cwd: PLAIN, isGitMissing: true, dirty: 3, files: { [`${PLAIN}/handoff/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  on('command.run', () => ({ text: 'core' }))
  await $.session.start({ cwd: PLAIN, surface: 'terminal', isInteractive: true })
  // No git, so no uncommitted changes to count: /clear is never held.
  expect((await $.command.run({ command: 'clear', args: '', origin: { kind: 'composer' }, presentation: {} as never })).text).toBe('core')
  expect((await $.session.load({ messages: [] })).skip).toBe(WENT_THROUGH)
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND })
  expect(await ui.find({ type: 'Text', text: '#1 Seen — next of Seen' })).toBeDefined()

  expect(said(await $.tool.call({ tool: WRITE, title: 'No git', next: 'n' }))).toBe('Created /home/u/plain/handoff/2026-10-11-no-git.md\nslug: no-git')
  expect(said(await $.tool.call({ tool: LIST }))).toBe(
    `[open] No git — ${PLAIN}/handoff/2026-10-11-no-git.md\n[open] Seen — ${PLAIN}/handoff/2026-10-10-seen.md`,
  )
  expect(said(await $.tool.call({ tool: WRITE, slug: 'no-git', status: 'done' }))).toBe(
    'Closed /home/u/plain/handoff/2026-10-11-no-git.md into /home/u/plain/handoff/closed/2026-10-11-no-git.md',
  )
  expect(files.has(`${PLAIN}/handoff/closed/2026-10-11-no-git.md`)).toBe(true)
  // Nothing vouches for a doc without git: it stays.
  files.set(`${PLAIN}/notes.md`, 'NOTES')
  await $.tool.call({ tool: WRITE, title: 'With doc', next: 'n', doc: '~/plain/notes.md' })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'with-doc', status: 'done' }))).toBe(
    'Closed /home/u/plain/handoff/2026-10-11-with-doc.md into /home/u/plain/handoff/closed/2026-10-11-with-doc.md\n' +
      'Left its doc ~/plain/notes.md in place: no git repo here to confirm it is tracked.',
  )
  expect(files.get(`${PLAIN}/notes.md`)).toBe('NOTES')
})

test('with hold_on_exit on, changes only in the card folder are not uncommitted work', { options: { hold_on_exit: true } }, async ($, on) => {
  const { runs } = stub(on, { dirtyPaths: ['handoff/', 'src/app.ts'] })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  // handoff/ is left out by the pathspec: one change counts, not two.
  expect((await $.session.load({ messages: [] })).skip).toBe(HELD_LOAD(1))
  expect(runs.find(r => r.includes('status'))).toEqual(['git', '--no-optional-locks', 'status', '--porcelain', '--', ':/', ':(top,exclude)handoff/'])
})

test('with hold_on_exit on, a tree whose only change is handoff/ is not held', { options: { hold_on_exit: true } }, async ($, on) => {
  stub(on, { dirtyPaths: ['handoff/'] })
  on('command.run', () => ({ text: 'core' }))
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ command: 'exit', args: '', origin: { kind: 'composer' }, presentation: {} as never })).text).toBe('core')
  expect((await $.session.load({ messages: [] })).skip).toBe(WENT_THROUGH)
})

const NOT_IGNORED =
  '~/repo/handoff/ is not git-ignored, so git status lists the cards. Tell the user they can add /handoff/ to .gitignore or .git/info/exclude to keep them local; do not edit either file unless asked.'

test('the first card in a handoff/ git does not ignore says so, once; .gitignore and .git are never written', async ($, on) => {
  const { files, runs } = stub(on, { isCardDirUnignored: true })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Local', next: 'n' }))).toBe(`Created ${CARDS}/2026-10-11-local.md\nslug: local\n${NOT_IGNORED}`)
  expect(runs).toContainEqual(['git', '--no-optional-locks', 'check-ignore', '-q', '--', `${CARDS}/2026-10-11-local.md`])
  // The folder now has an entry: a second create, an update or a close says nothing more.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Second', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-second.md\nslug: second')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'local', next: 'm' }))).toBe('Updated /home/u/repo/handoff/2026-10-11-local.md\nslug: local')
  expect(runs.filter(r => r.includes('check-ignore'))).toHaveLength(1)
  expect([...files.keys()].filter(p => p.endsWith('.gitignore') || p.includes('/.git/'))).toEqual([])
})

test('a card created where git ignores handoff/, or outside git, gets no note', async ($, on) => {
  const PLAIN = `${HOME}/plain`
  const { runs, session } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Ignored', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-ignored.md\nslug: ignored')
  session.cwd = PLAIN
  expect(said(await $.tool.call({ tool: WRITE, title: 'Plain', next: 'n' }))).toBe('Created /home/u/plain/handoff/2026-10-11-plain.md\nslug: plain')
  expect(runs.filter(r => r.includes('check-ignore'))).toHaveLength(1)
})

const GIT_SLOW = 'card: git did not answer within 5 s; no card written. Call it again.'
const LIST_SLOW = 'list: git did not answer within 5 s; nothing listed. Call it again.'

test('git that answers only after its 5 s limit writes no card in the session directory; create, update and close say so', async ($, on) => {
  const { files, clock, gitHang } = stub(on, { cwd: WORKTREE, files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: WORKTREE, surface: 'terminal', isInteractive: true })
  const before = new Map(files)
  gitHang.ms = 5000
  for (const call of [{ title: 'New', next: 'n' }, { slug: 'seen', next: 'm' }, { slug: 'seen', status: 'done' }]) {
    const answer = $.tool.call({ tool: WRITE, ...call })
    await clock.settle()
    await clock.advance(5000)
    expect(said(await answer)).toBe(GIT_SLOW)
  }
  // list refuses too, rather than listing the session directory's cards.
  const listed = $.tool.call({ tool: LIST })
  await clock.settle()
  await clock.advance(5000)
  expect(said(await listed)).toBe(LIST_SLOW)
  expect(files).toEqual(before)
  // A git that fails at once (no repo) still makes the session directory the workspace.
  gitHang.ms = 0
  expect(said(await $.tool.call({ tool: WRITE, title: 'New', next: 'n' }))).toBe(`Created ${CARDS}/2026-10-11-new.md\nslug: new`)
})

test('a non-interactive session runs no git on start or on a state change, and the card tool still finds the root', async ($, on) => {
  const { runs, clock } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: false })
  await $.session.state({ status: 'idle' })
  await $.session.state({ status: 'waiting' })
  await $.classic.CwdChanged({ old_cwd: MAIN, new_cwd: `${MAIN}/sub` })
  // The band draws nothing of its own, and mounting it starts no load.
  const ui = await $.ui.mount({ plugin: 'handoff', surface: 'terminal', ...BAND, props: { ...BAND.props, isCollapsed: false } })
  expect(await ui.find({ key: 'fold' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /──|No cards/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
  await clock.settle()
  expect(runs).toEqual([])
  expect(said(await $.tool.call({ tool: WRITE, title: 'Quiet', next: 'n' }))).toBe(`Created ${CARDS}/2026-10-11-quiet.md\nslug: quiet`)
  expect(runs.some(argv => argv.includes('rev-parse'))).toBe(true)
})
