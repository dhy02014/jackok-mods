import { expect, test } from 'claude-code/testing'

import { isNoProject, cardText, parseCard } from '../hooks/cards'
import { CARD_TOOLS, cardToolsFor, NEXT_CELLS, TITLE_CELLS } from '../hooks/cardSpec'
import { cells } from '../hooks/strings'
import { card, CARDS, CLOSED, HELD_LOAD, HOME, LIST, MAIN, onlyGit, OTHER, said, stub, WENT_THROUGH, WORKTREE, WRITE } from './cardFixture'

const LONG_TITLE = '개인 mods → 공개 jackok-mods 전환 마무리'
const LONG_NEXT =
  '사용자가 `! cp ~/.claude/settings.darwin.json ~/.claude/settings.json`로 live 설정을 동기화하면 jackok-mods를 GitHub 소스로 다시 받고 spawn-gate@khko-mods를 설치한 뒤 `/reload-plugins`로 실동작 확인'
const longCard = (file: string, title = LONG_TITLE) => cardText({ file, title, status: 'open', next: LONG_NEXT, body: '' })

test('an over-long title or next is denied on create and update, naming the field, its width and the limit; nothing is written', async ($, on) => {
  const { files } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: LONG_TITLE + ' 정리', next: 'Run the tests' }))).toBe(
    `card: title is ${cells(LONG_TITLE + ' 정리')} cells wide; the limit is ${TITLE_CELLS} (a Hangul or CJK character is 2). Write it shorter.`,
  )
  expect(said(await $.tool.call({ tool: WRITE, title: 'Short', next: LONG_NEXT }))).toContain(
    `card: next is ${cells(LONG_NEXT)} cells wide; the limit is ${NEXT_CELLS}`,
  )
  expect([...files.keys()].filter(p => p.startsWith(`${CARDS}/`))).toEqual([])

  expect(said(await $.tool.call({ tool: WRITE, title: 'Short', next: 'Run the tests' }))).toBe('Created /home/u/repo/handoff/2026-10-11-short.md\nslug: short')
  const before = files.get(`${CARDS}/2026-10-11-short.md`)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'short', next: LONG_NEXT }))).toContain('card: next is')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'short', title: '가'.repeat(21) }))).toContain('card: title is 42 cells wide')
  expect(files.get(`${CARDS}/2026-10-11-short.md`)).toBe(before)
})

test('a card already wider than the caps still lists and takes an update that leaves its text alone', async ($, on) => {
  const file = '2026-10-10-long.md'
  const { files } = stub(on, { files: { [`${CARDS}/${file}`]: longCard(file) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[open] ${LONG_TITLE} — ${CARDS}/${file}`)
  // Fields left out, or repeated as the card has them, are not new text: no cap applies.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'long', status: 'hold' }))).toBe(`Updated ${CARDS}/${file}\nslug: long`)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'long', title: LONG_TITLE, next: LONG_NEXT, summary: 'x' }))).toBe(
    `Updated ${CARDS}/${file}\nslug: long`,
  )
  expect(parseCard(file, files.get(`${CARDS}/${file}`)!)).toMatchObject({ next: LONG_NEXT, status: 'hold', summary: 'x' })
  // New text for that field is held to the cap.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'long', next: `${LONG_NEXT} 추가` }))).toContain('card: next is')
})

test('write → update → list → close: the card on disk and the tool results agree', async ($, on) => {
  const { files, session, runs } = stub(on, { cwd: WORKTREE })
  await $.session.start({ cwd: WORKTREE, surface: 'terminal', isInteractive: true })

  expect(said(await $.tool.call({ tool: WRITE, title: 'Port the band', next: 'Write the tests', body: '## State\nhalf done' }))).toBe(
    'Created /home/u/repo/handoff/2026-10-11-port-the-band.md\nslug: port-the-band',
  )
  const path = `${CARDS}/2026-10-11-port-the-band.md`
  // From a worktree the card lands in the main checkout's handoff/.
  expect(parseCard('2026-10-11-port-the-band.md', files.get(path)!)).toMatchObject({
    status: 'open',
    body: '## State\nhalf done',
  })
  expect(files.get(path)).not.toContain('workspaces')
  // A second card of the same title gets a slug of its own rather than overwriting.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Port the band', next: 'x' }))).toBe(
    'Created /home/u/repo/handoff/2026-10-11-port-the-band-2.md\nslug: port-the-band-2',
  )

  expect(
    said(
      await $.tool.call({
        tool: WRITE,
        slug: 'port-the-band',
        next: 'Run the tests',
        summary: 'Rule done,\nrows left',
        status: 'hold',
        doc: `${MAIN}/plans/x.md`,
      }),
    ),
  ).toBe('Updated /home/u/repo/handoff/2026-10-11-port-the-band.md\nslug: port-the-band')
  expect(parseCard('f', files.get(path)!)).toMatchObject({
    title: 'Port the band',
    next: 'Run the tests',
    summary: 'Rule done, rows left',
    status: 'hold',
    doc: '~/repo/plans/x.md',
    body: '## State\nhalf done',
  })

  // One line per card: status, title and the absolute path the model can Read, then the doc;
  // no summary, next or age, and never a `~` path.
  const listed = said(await $.tool.call({ tool: LIST }))
  expect(listed).toBe(
    `[open] Port the band — ${CARDS}/2026-10-11-port-the-band-2.md\n` +
      `[hold] Port the band — ${CARDS}/2026-10-11-port-the-band.md (doc: ${MAIN}/plans/x.md)`,
  )
  expect(listed).not.toContain('~')
  // "" clears the summary.
  await $.tool.call({ tool: WRITE, slug: 'port-the-band', summary: '' })
  expect(parseCard('f', files.get(path)!)?.summary).toBeUndefined()

  const before = files.get(path)
  // done moves the card as it is: the other fields of the call are ignored. Its doc was never written.
  expect(said(await $.tool.call({ tool: WRITE, slug: '2026-10-11-port-the-band.md', status: 'done', next: 'ignored' }))).toBe(
    'Closed /home/u/repo/handoff/2026-10-11-port-the-band.md into /home/u/repo/handoff/closed/2026-10-11-port-the-band.md\n' +
      'Left its doc ~/repo/plans/x.md in place: not found.',
  )
  expect(files.has(path)).toBe(false)
  expect(files.get(`${CLOSED}/2026-10-11-port-the-band.md`)).toBe(before)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'port-the-band', status: 'done' }))).toMatch(/No handoff card "port-the-band"/)
  await $.tool.call({ tool: WRITE, slug: 'port-the-band-2', status: 'done' })
  // The closed/ folder is not a card, and neither is anything in it.
  expect(said(await $.tool.call({ tool: LIST }))).toBe('No handoff cards for this workspace.')
  // No .gitignore is touched, nothing is removed.
  expect(files.has(`${MAIN}/.gitignore`)).toBe(false)
  expect(onlyGit(runs)).toBe(true)

  // Another repo's cards are never this workspace's.
  files.set(`${OTHER}/handoff/2026-10-01-other.md`, card({ title: 'Other' }))
  expect(said(await $.tool.call({ tool: LIST }))).toBe('No handoff cards for this workspace.')
  // Outside a repo the session's directory is the workspace.
  session.cwd = `${HOME}/elsewhere`
  expect(said(await $.tool.call({ tool: LIST }))).toBe('No handoff cards for this workspace.')
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n' }))).toBe('Created /home/u/elsewhere/handoff/2026-10-11-t.md\nslug: t')
  expect(files.has(`${HOME}/elsewhere/handoff/2026-10-11-t.md`)).toBe(true)
})

test('create never writes over a file in handoff/: an unreadable one is skipped, named by list, and refused by key', async ($, on) => {
  const BROKEN = `${CARDS}/2026-10-11-port.md`
  const { files } = stub(on, {
    files: { [BROKEN]: 'not a card', [`${CARDS}/2026-10-11-hidden.md`]: card({ title: 'Hidden' }) },
    unlisted: [`${CARDS}/2026-10-11-hidden.md`],
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Port', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-port-2.md\nslug: port-2')
  expect(files.get(BROKEN)).toBe('not a card')
  // `port` names the unreadable file, by slug or by filename: refused, never created over it.
  for (const slug of ['port', '2026-10-11-port.md']) {
    expect(said(await $.tool.call({ tool: WRITE, slug, title: 'Port', next: 'n' }))).toBe(
      'card: ~/repo/handoff/2026-10-11-port.md exists but is not a readable card; fix or rename it.',
    )
  }
  expect(said(await $.tool.call({ tool: WRITE, slug: 'port-2', next: 'm' }))).toBe('Updated /home/u/repo/handoff/2026-10-11-port-2.md\nslug: port-2')
  expect(files.get(BROKEN)).toBe('not a card')
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[open] Port — ${CARDS}/2026-10-11-port-2.md\n[unreadable] ${BROKEN}`)
  // A file the listing missed is still not written over.
  expect(said(await $.tool.call({ tool: WRITE, title: 'Hidden', next: 'n' }))).toBe(
    'card: ~/repo/handoff/2026-10-11-hidden.md already exists; no card written.',
  )
  expect(files.get(`${CARDS}/2026-10-11-hidden.md`)).toBe(card({ title: 'Hidden' }))
})

// Another session writes the same card file between this call's read and its write.
test('an update loses to another session’s write since the card was read: refused, their text kept', async ($, on) => {
  const SEEN = `${CARDS}/2026-10-10-seen.md`
  const { files, race, put } = stub(on, { files: { [SEEN]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  race.at = () => put(SEEN, card({ title: 'Theirs' }))
  expect(said(await $.tool.call({ tool: WRITE, slug: 'seen', next: 'mine' }))).toBe(
    'card: ~/repo/handoff/2026-10-10-seen.md changed since it was read, likely in another session; no card written. Call it again.',
  )
  expect(parseCard('f', files.get(SEEN)!)?.title).toBe('Theirs')
  // Called again, it updates the card as it now is.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'seen', next: 'mine' }))).toBe(`Updated ${SEEN}\nslug: seen`)
  expect(parseCard('f', files.get(SEEN)!)).toMatchObject({ title: 'Theirs', next: 'mine' })
})

test('a create whose file another session wrote after the check is refused, their file kept', async ($, on) => {
  const NEW = `${CARDS}/2026-10-11-new.md`
  const { files, race, put } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  race.at = () => put(NEW, card({ title: 'Theirs' }))
  expect(said(await $.tool.call({ tool: WRITE, title: 'New', next: 'n' }))).toBe('card: ~/repo/handoff/2026-10-11-new.md already exists; no card written.')
  expect(parseCard('f', files.get(NEW)!)?.title).toBe('Theirs')
})

test('a language setting leaves the mod’s own text English; only the card spec asks for that language', { options: { hold_on_exit: true } }, async ($, on) => {
  const { registered } = stub(on, { dirty: 1, language: 'korean' })
  on('command.run', () => ({ text: 'core' }))
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(registered.filter(r => r.name.startsWith('card'))).toEqual([
    { name: 'card', description: cardToolsFor('korean')[0]!.description },
    { name: 'card_list', description: CARD_TOOLS[1]!.description },
  ])
  expect(registered.find(r => r.name === 'card')!.description).toContain('Write title, next, summary and body in korean')
  const run = (command: string, args = '') => $.command.run({ command, args, origin: { kind: 'composer' }, presentation: {} as never })
  expect((await run('exit')).text).toBe(
    '1 uncommitted change is left. If the work goes on later, ask Claude to write a handoff card. To go ahead anyway, enter /exit again.',
  )
})

test('bad input is denied with the reason, and nothing is written', async ($, on) => {
  const { files } = stub(on)
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Only a title' }))).toMatch(/needs a title and next/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', status: 'done' }))).toMatch(/status done needs slug/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', status: 'on-hold' }))).toMatch(/use open, hold or done/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', doc: 'relative/x.md' }))).toMatch(/doc must be/)
  expect(said(await $.tool.call({ tool: WRITE, title: 't', next: 'n', slug: 'Bad Slug' }))).toMatch(/is no slug/)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'missing', next: 'n' }))).toMatch(/No card "missing" to update/)
  expect(said(await $.tool.call({ tool: WRITE, status: 'done' }))).toMatch(/status done needs slug/)
  expect(files.size).toBe(0)
})

// ---- the model's pointer ----

test('the first user prompt carries pointers only — no next, STALE past 14 days — once per session', async ($, on) => {
  stub(on, {
    files: {
      [`${CARDS}/2026-09-26-old.md`]: card({ title: 'Old work', next: 'SECRET-NEXT-STEP' }),
      [`${CARDS}/2026-10-10-new.md`]: `${card({ title: 'New work', next: 'ANOTHER-NEXT' })}BODY-TEXT\n`,
    },
  })
  const seen: { text: string; context?: readonly string[] }[] = []
  on('prompt.submit', ($, e) => {
    seen.push({ text: e.text, context: e.context })
    return { text: e.text }
  })
  const kept: string[] = []
  on('state.set', ($, e, next) => {
    if (e.lasts === 'transcript') kept.push(e.key)
    return next(e)
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })

  await $.prompt.submit({ text: '<task-notification>x</task-notification>', wait: false, origin: { kind: 'task-notification' } })
  expect(seen.at(-1)?.context).toBeUndefined()

  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  expect(seen.at(-1)?.text).toBe('hello')
  const line = seen.at(-1)?.context?.[0] ?? ''
  expect(line).toBe(
    'Handoff cards exist for this workspace (pointers only — do not read or act on them unless the user asks to resume that work): ' +
      '~/repo/handoff/2026-10-10-new.md "New work" [open, updated 1d ago]; ' +
      '~/repo/handoff/2026-09-26-old.md "Old work" [open, updated 15d ago, STALE — verify current state before acting]',
  )
  expect(line).not.toMatch(/SECRET-NEXT-STEP|ANOTHER-NEXT|BODY-TEXT/)

  await $.prompt.submit({ text: 'again', wait: false, origin: { kind: 'composer' } })
  expect(seen.at(-1)?.context).toBeUndefined()

  // The flag lasts with the transcript: a resume or fork brings it back, a /clear starts without it.
  expect(kept).toContain('isCardAnnounced')
})

// ---- the hold on /clear, /resume, /branch and /exit; never on /rewind ----

// Each session.load the engine raises: /clear (no id, no messages kept), /resume (another id),
// /branch (the messages kept, no id), /rewind (this id, the messages before the rewind point).
const LOADS = { '/clear': { messages: [] }, '/resume': { id: 'sid-other' }, '/branch': { messages: [] }, '/rewind': { id: 'sid-1', messages: [] } } as const
const HELD = Object.fromEntries(Object.entries(LOADS).filter(([c]) => c !== '/rewind'))

test('with hold_on_exit off (the default) /exit and every load go straight through, uncommitted changes or not', async ($, on) => {
  const { loads } = stub(on, { dirty: 2 })
  let ran = 0
  on('command.run', () => {
    ran++
    return { text: 'core' }
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const run = (command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: {} as never })
  expect((await run('clear')).text).toBe('core')
  expect((await run('exit')).text).toBe('core')
  expect(ran).toBe(2)
  for (const load of Object.values(LOADS)) expect((await $.session.load(load)).skip).toBe(WENT_THROUGH)
  expect(loads).toHaveLength(Object.keys(LOADS).length)
})

for (const [command, load] of Object.entries(HELD)) {
  test(`with hold_on_exit on, ${command}'s load with uncommitted changes and no card is held once, then goes through`, { options: { hold_on_exit: true } }, async ($, on) => {
    const { loads } = stub(on, { dirty: 2 })
    await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
    expect(await $.session.load(load)).toEqual({ skip: HELD_LOAD(2) })
    expect(loads).toEqual([])
    expect((await $.session.load(load)).skip).toBe(WENT_THROUGH)
    expect(loads).toHaveLength(1)
  })
}

test('with hold_on_exit on, /rewind loads this same transcript, so it goes through and leaves the hold for a later load', { options: { hold_on_exit: true } }, async ($, on) => {
  const { loads } = stub(on, { dirty: 2 })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect((await $.session.load(LOADS['/rewind'])).skip).toBe(WENT_THROUGH)
  expect(loads).toHaveLength(1)
  expect(await $.session.load(LOADS['/clear'])).toEqual({ skip: HELD_LOAD(2) })
})

test('with hold_on_exit on, /exit with uncommitted changes and no card is held once, then goes through; /clear is left to its load', { options: { hold_on_exit: true } }, async ($, on) => {
  stub(on, { dirty: 2 })
  const ran: string[] = []
  on('command.run', ($, e) => {
    ran.push(e.command)
    return { text: 'core' }
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const run = (command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: {} as never })
  // The command itself runs: the engine's /clear raises session.load, where the hold is.
  expect((await run('clear')).text).toBe('core')
  expect((await run('exit')).text).toBe(
    '2 uncommitted changes are left. If the work goes on later, ask Claude to write a handoff card. To go ahead anyway, enter /exit again.',
  )
  expect(ran).toEqual(['clear'])
  expect((await run('exit')).text).toBe('core')
  expect(ran).toEqual(['clear', 'exit'])
})

test('with hold_on_exit on, the hold’s flags last with the transcript, so a resume or fork keeps them and a /clear starts without', { options: { hold_on_exit: true } }, async ($, on) => {
  stub(on, { dirty: 2 })
  const kept: string[] = []
  on('state.set', ($, e, next) => {
    if (e.lasts === 'transcript') kept.push(e.key)
    return next(e)
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  await $.session.load({ messages: [] })
  await $.tool.call({ tool: WRITE, title: 'Left', next: 'do it' })
  expect([...new Set(kept)].sort()).toEqual(['isCardTouched', 'isLeaveWarned'])
})

test('with hold_on_exit on, a clean tree or a transcript that wrote a card is not held', { options: { hold_on_exit: true } }, async ($, on) => {
  const { session } = stub(on, { dirty: 2, git: { [`${HOME}/clean`]: `${HOME}/clean/.git\n${HOME}/clean` } })
  on('command.run', () => ({ text: 'core' }))
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const run = (command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: {} as never })
  await $.tool.call({ tool: WRITE, title: 'Left', next: 'do it' })
  expect((await run('exit')).text).toBe('core')
  expect((await $.session.load({ messages: [] })).skip).toBe(WENT_THROUGH)
  // A repo with no uncommitted changes.
  session.cwd = `${HOME}/clean`
  expect((await $.session.load({ id: 'sid-other' })).skip).toBe(WENT_THROUGH)
})

// ---- what a card write may touch ----

test('outside git, the home folder or a filesystem root is no place for a card; a repo at home is', async ($, on) => {
  const { files, session } = stub(on, { cwd: HOME })
  await $.session.start({ cwd: HOME, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'T', next: 'n' }))).toBe(
    'card: ~ is the home folder or a filesystem root, not a project; start the session in a project folder to write a card.',
  )
  session.cwd = '/'
  expect(said(await $.tool.call({ tool: WRITE, title: 'T', next: 'n' }))).toMatch(/^card: \/ is the home folder or a filesystem root/)
  expect(files.size).toBe(0)
  expect([isNoProject('C:\\', 'C:/Users/u'), isNoProject('c:/users/u', 'C:/Users/u'), isNoProject('C:/Users/u/p', 'C:/Users/u')]).toEqual([true, true, false])
})

test('a slug two cards share comes back as the file stem, which names only this one', async ($, on) => {
  stub(on, {
    files: { [`${CARDS}/2026-10-09-dup.md`]: card({ title: 'Older' }), [`${CARDS}/2026-10-10-dup.md`]: card({ title: 'Newer' }) },
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: '2026-10-10-dup', next: 'm' }))).toBe(`Updated ${CARDS}/2026-10-10-dup.md\nslug: 2026-10-10-dup`)
})

test('a git repo at home still takes a card', async ($, on) => {
  stub(on, { cwd: HOME, git: { [HOME]: `${HOME}/.git\n${HOME}` } })
  await $.session.start({ cwd: HOME, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Dots', next: 'n' }))).toBe('Created /home/u/handoff/2026-10-11-dots.md\nslug: dots')
})

test('a deny verdict for card refuses create, update and close; nothing is written', async ($, on) => {
  const { files, checks } = stub(on, { check: 'deny', files: { [`${CARDS}/2026-10-10-seen.md`]: card({ title: 'Seen' }) } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const before = new Map(files)
  for (const call of [{ title: 'T', next: 'n' }, { slug: 'seen', next: 'm' }, { slug: 'seen', status: 'done' }]) {
    expect(said(await $.tool.call({ tool: WRITE, ...call }))).toBe(
      'card: a permission rule or hook denies this tool (deny rule mcp__manage-pane__card); no card changed.',
    )
  }
  expect(files).toEqual(before)
  expect(checks[0]).toEqual({ tool: WRITE, input: { title: 'T', next: 'n' } })
})

// 'ask' is the stub's default, so every other create test writes under an ask verdict.
test('an allow verdict writes the card', async ($, on) => {
  stub(on, { check: 'allow' })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Allowed', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-allowed.md\nslug: allowed')
})

test('fails open: a permission check the engine cannot answer refuses nothing, and the card is written', async ($, on) => {
  const { checks } = stub(on, { check: 'throw' })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, title: 'Unchecked', next: 'n' }))).toBe('Created /home/u/repo/handoff/2026-10-11-unchecked.md\nslug: unchecked')
  expect(checks).toHaveLength(1)
})
