import { expect, test } from 'claude-code/testing'

import { isNoProject, cardText, parseCard } from '../hooks/cards'
import { CARD_TOOLS, cardToolsFor, NEXT_CELLS, TITLE_CELLS } from '../hooks/cardSpec'
import { cells } from '../hooks/strings'
import { card, CARDS, CLOSED, HELD_LOAD, HOME, LIST, MAIN, onlyGit, OTHER, said, stub, TASKS, UPDATE, WENT_THROUGH, WORKTREE, WRITE } from './cardFixture'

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

// ---- open: a card's checklist unfolded into tasks, and the boxes its tasks check ----

const PLAN = `${CARDS}/2026-10-10-merge.md`
const HEAD = card({ title: '핸드오프 통합' })
// HEAD once this session's open has made the card active.
const ACTIVE = (sid = 'sid-1') => HEAD.replace('status: open\n', `status: active\nsession: ${sid}\n`)
// Section titles are whatever the model wrote, here Korean: only the `- [ ]` items count.
const BODY = '## 남은 일\n\n- [ ] 첫 단계\n- [x] 끝난 단계\n* [ ] third step <!-- t7 -->\n\n메모: 자유 서술은 그대로 둔다.\n'
const START_IN_MAIN = { cwd: MAIN, surface: 'terminal', isInteractive: true } as const

test('open gives each item lacking one an id, keeps the ids there, and makes a task of every unchecked item; a second open changes nothing', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  // No task was in progress: the first one made starts, its box reading `~`.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 2 tasks created (#1, #2), 1 already checked. Started task #1 automatically.`)
  const opened = ACTIVE() + BODY.replace('- [ ] 첫 단계', '- [~] 첫 단계 <!-- t8 -->').replace('- [x] 끝난 단계', '- [x] 끝난 단계 <!-- t9 -->')
  expect(files.get(PLAN)).toBe(opened)
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('#1 [in_progress] 첫 단계\n#2 [pending] third step')
  // Idempotent: no duplicate task, not one byte of the file changed.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: no new tasks, 2 already in the list, 1 already checked.`)
  expect(files.get(PLAN)).toBe(opened)
  // A person adds a line and moves one: the new item gets the next id and a task, the moved one keeps its task.
  const lines = opened.split('\n')
  const at = lines.findIndex(l => l.includes('t8'))
  files.set(PLAN, [...lines.slice(0, at), '- [ ] added by hand', lines[at + 2]!, lines[at]!, lines[at + 1]!, ...lines.slice(at + 3)].join('\n'))
  // Task #1 is in progress: the open starts none.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 1 task created (#3), 2 already in the list, 1 already checked.`)
  expect(files.get(PLAN)).toContain('- [ ] added by hand <!-- t10 -->\n* [ ] third step <!-- t7 -->\n- [~] 첫 단계 <!-- t8 -->')
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('#1 [in_progress] 첫 단계\n#2 [pending] third step\n#3 [pending] added by hand')
})

test('open on a card with no checklist item changes nothing and says how to make it openable, naming no convention', async ($, on) => {
  const free = HEAD + '## Next\n\n1. first do this\n2. then that\n- a plain bullet\n'
  const { files } = stub(on, { files: { [PLAN]: free } })
  await $.session.start(START_IN_MAIN)
  const answer = await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  expect(answer.deny).toBe('card: ~/repo/handoff/2026-10-10-merge.md has no checklist items; nothing opened. Write its steps as `- [ ]` items in the body to make it openable.')
  expect(String(answer.deny)).not.toMatch(/CLAUDE\.md|\.claude|skill|rule/i)
  expect(files.get(PLAN)).toBe(free)
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('No tasks found.')
  // open needs the card it opens, and a boolean.
  expect(said(await $.tool.call({ tool: WRITE, open: true }))).toBe('card: open needs slug, the card to open.')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: 'yes' } as never))).toBe('card: open must be true or false.')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'nope', open: true }))).toBe('No handoff card "nope" in ~/repo/handoff/.')
})

test('a card task writes its state in its box: ~ in progress, x completed, a space back to pending, every other byte of the file unchanged', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  // The open started #1: its box already reads `~`.
  const opened = files.get(PLAN)!.replace('- [~] 첫 단계', '- [ ] 첫 단계')
  expect(files.get(PLAN)).toBe(opened.replace('- [ ] 첫 단계', '- [~] 첫 단계'))
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress', owner: 'someone' })
  expect(files.get(PLAN)).toBe(opened.replace('- [ ] 첫 단계', '- [~] 첫 단계'))
  // Completing #1 starts #2, the card's next task, in the same write.
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  expect(files.get(PLAN)).toBe(opened.replace('- [ ] 첫 단계', '- [x] 첫 단계').replace('* [ ] third step', '* [~] third step'))
  expect(files.get(PLAN)!.length).toBe(opened.length)
  // A task the same call put back to pending is not started.
  await $.tool.call({ tool: UPDATE, updates: [{ taskId: '2', status: 'completed' }, { taskId: '1', status: 'pending' }] })
  expect(files.get(PLAN)).toBe(opened.replace('* [ ] third step', '* [x] third step'))
  // A deleted completed task leaves its box as it reads.
  await $.tool.call({ tool: UPDATE, taskId: '2', status: 'deleted' })
  expect(files.get(PLAN)).toBe(opened.replace('* [ ] third step', '* [x] third step'))
  // One deleted while in progress has its box cleared: nothing is working it any more.
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress' })
  expect(files.get(PLAN)).toBe(opened.replace('* [ ] third step', '* [x] third step').replace('- [ ] 첫 단계', '- [~] 첫 단계'))
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'deleted' })
  expect(files.get(PLAN)).toBe(opened.replace('* [ ] third step', '* [x] third step'))
})

test('an x a person wrote in a box stays when this session starts or deletes that task; completing still checks whatever the box reads', async ($, on) => {
  const { files, put } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const byHand = files.get(PLAN)!.replace('- [~] 첫 단계', '- [x] 첫 단계')
  put(PLAN, byHand)
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress' })
  expect(files.get(PLAN)).toBe(byHand)
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'deleted' })
  expect(files.get(PLAN)).toBe(byHand)
  // A box a person set in progress by hand is still checked by the completion.
  put(PLAN, byHand.replace('* [ ] third step', '* [~] third step'))
  await $.tool.call({ tool: UPDATE, taskId: '2', status: 'completed' })
  expect(files.get(PLAN)).toBe(byHand.replace('* [ ] third step', '* [x] third step'))
})

test('a task an agent claims by #N reads in progress in its card file, with no task_update call', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const opened = files.get(PLAN)!
  await $.agent.spawn({ prompt: 'p', subagentType: 'implementer', description: '#1 first step' } as never)
  expect(files.get(PLAN)).toBe(opened.replace('- [ ] 첫 단계', '- [~] 첫 단계'))
})

test('open: true beside fields to write creates the card and opens it in one call; a card with no item is written and says why it did not open', async ($, on) => {
  const { files, runs } = stub(on)
  await $.session.start(START_IN_MAIN)
  const path = `${CARDS}/2026-10-11-plan.md`
  expect(said(await $.tool.call({ tool: WRITE, title: 'Plan', next: 'start', slug: 'plan', body: '- [ ] one\n- [ ] two', open: true }))).toBe(
    `Created ${path}\nslug: plan\nOpened ${path}: 2 tasks created (#1, #2). Started task #1 automatically.`,
  )
  expect(files.get(path)).toContain('- [~] one <!-- t1 -->\n- [ ] two <!-- t2 -->')
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('#1 [in_progress] one\n#2 [pending] two')
  // An update with open: the new item is written, then becomes a task.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'plan', body: '- [ ] one\n- [ ] two\n- [ ] three', open: true }))).toBe(
    `Updated ${path}\nslug: plan\nOpened ${path}: 1 task created (#3), 2 already in the list.`,
  )
  const free = await $.tool.call({ tool: WRITE, title: 'Free', next: 'n', slug: 'free', body: 'no items', open: true })
  expect(free.deny).toBeUndefined()
  expect(said(free)).toMatch(/^Created \S+free\.md\nslug: free\nNot opened: card: \S+ has no checklist items; nothing opened\./)
  expect(files.has(`${CARDS}/2026-10-11-free.md`)).toBe(true)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'plan', status: 'done', open: true }))).toBe('card: open cannot go with status done; no card changed.')
  expect(files.has(path)).toBe(true)
  // The open half reuses the write's workspace lookup: one git run fewer than a create and an open made apart.
  const lookups = () => runs.filter(argv => argv.includes('rev-parse')).length
  const spent = async (call: Record<string, unknown>) => {
    const from = lookups()
    await $.tool.call({ tool: WRITE, ...call } as never)
    return lookups() - from
  }
  const create = await spent({ title: 'Apart', next: 'n', slug: 'apart', body: '- [ ] a' })
  const open = await spent({ slug: 'apart', open: true })
  expect(await spent({ title: 'Both', next: 'n', slug: 'both', body: '- [ ] b', open: true })).toBe(create + open - 1)
})

// ---- active: the card a session's open is working ----

const END = { reason: 'prompt_input_exit', sessionId: 'sid-1', resume: {} } as never

test('open: true makes the card active under this session; an update without status keeps it, a given open or hold ends it, and the model cannot give active', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  expect(files.get(PLAN)!.startsWith(ACTIVE())).toBe(true)
  expect(said(await $.tool.call({ tool: LIST }))).toBe(`[active] 핸드오프 통합 — ${PLAN}`)
  await $.tool.call({ tool: WRITE, slug: 'merge', summary: 'half done' })
  expect(files.get(PLAN)).toContain('status: active\nsession: sid-1\n')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', status: 'active' } as never))).toBe('Unknown status "active": use open, hold or done.')
  // Open first: an open on a hold card leaves it hold.
  for (const status of ['open', 'hold'] as const) {
    await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
    expect(files.get(PLAN)).toContain('status: active\nsession: sid-1\n')
    await $.tool.call({ tool: WRITE, slug: 'merge', status })
    expect(files.get(PLAN)).toContain(`\nstatus: ${status}\nnext: `)
    expect(files.get(PLAN)).not.toContain('session:')
  }
})

test('at session end a card it left active goes back to open, every box checked or not; one taken over by another session stays', async ($, on) => {
  const ALL = `${CARDS}/2026-10-10-all.md`
  const TAKEN = `${CARDS}/2026-10-10-taken.md`
  const { files, put } = stub(on, {
    files: { [PLAN]: HEAD + BODY, [ALL]: card({ title: 'All' }) + '- [ ] only\n', [TAKEN]: card({ title: 'Taken' }) + '- [ ] x\n' },
  })
  await $.session.start(START_IN_MAIN)
  for (const slug of ['merge', 'all', 'taken']) await $.tool.call({ tool: WRITE, slug, open: true })
  // #3 is the one task of 'all': completing it checks its last box.
  await $.tool.call({ tool: UPDATE, taskId: '3', status: 'completed' })
  expect(files.get(ALL)).toContain('- [x] only')
  // Another session's open took 'taken' over.
  put(TAKEN, files.get(TAKEN)!.replace('session: sid-1', 'session: sid-2'))
  const before = { all: files.get(ALL), taken: files.get(TAKEN) }
  await $.session.end(END)
  // Back to open with the session line gone; every id and box stays.
  expect(files.get(PLAN)).toBe(HEAD + BODY.replace('- [ ] 첫 단계', '- [~] 첫 단계 <!-- t8 -->').replace('- [x] 끝난 단계', '- [x] 끝난 단계 <!-- t9 -->'))
  expect(files.get(ALL)).toBe(before.all!.replace('status: active\nsession: sid-1\n', 'status: open\n'))
  expect(files.get(TAKEN)).toBe(before.taken)
})

test('another session’s open takes an active card over, with no liveness check; only the session it names hands it back', async ($, on) => {
  const { files, session } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  session.id = 'sid-2'
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  expect(files.get(PLAN)!.startsWith(ACTIVE('sid-2'))).toBe(true)
  // The first session ends: the card names sid-2, so it stays active.
  session.id = 'sid-1'
  await $.session.end(END)
  expect(files.get(PLAN)!.startsWith(ACTIVE('sid-2'))).toBe(true)
  session.id = 'sid-2'
  await $.session.end({ reason: 'clear', sessionId: 'sid-2', resume: {} } as never)
  expect(files.get(PLAN)!.startsWith(HEAD)).toBe(true)
})

test('opening a hold card makes its tasks and leaves it hold, with no session line, before and after the session ends', async ($, on) => {
  const HELD = card({ title: '핸드오프 통합', status: 'hold' })
  const { files } = stub(on, { files: { [PLAN]: HELD + BODY } })
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 2 tasks created (#1, #2), 1 already checked. Started task #1 automatically.`)
  for (let i = 0; i < 2; i++) {
    expect(files.get(PLAN)!.startsWith(HELD)).toBe(true)
    expect(files.get(PLAN)).not.toContain('session:')
    await $.session.end(END)
  }
})

test('a revert that loses to another session’s takeover reads the card again and leaves it to that session', async ($, on) => {
  const { files, race, put } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  race.at = path => put(path, files.get(path)!.replace('session: sid-1', 'session: sid-2'))
  await $.session.end(END)
  expect(files.get(PLAN)!.startsWith(ACTIVE('sid-2'))).toBe(true)
})

test('session end hands back a card the session opened even when none of its tasks are left on the board', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  await $.tool.call({ tool: UPDATE, updates: [{ taskId: '1', status: 'deleted' }, { taskId: '2', status: 'deleted' }] })
  expect(said(await $.tool.call({ tool: TASKS }))).not.toContain('#1')
  await $.session.end(END)
  expect(files.get(PLAN)!.startsWith(HEAD)).toBe(true)
})

test('an interactive session end waits two seconds for a release whose write hangs, then goes on', async ($, on) => {
  const { files, clock, writeHang } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  writeHang.isOn = true
  let isEnded = false
  const end = $.session.end(END).then(r => {
    isEnded = true
    return r
  })
  await clock.settle()
  await clock.advance(1999)
  expect(isEnded).toBe(false)
  await clock.advance(1)
  expect(await end).toMatchObject({ sessionId: 'sid-1' })
  expect(files.get(PLAN)!.startsWith(ACTIVE())).toBe(true)
})

test('session end hands back an active card only the pane view names, as after a plugin reload', async ($, on) => {
  // Active under this session's id, but opened by no call this process saw and with no task.
  const { files, clock } = stub(on, { files: { [PLAN]: ACTIVE() + BODY } })
  await $.session.start(START_IN_MAIN)
  await clock.settle()
  await $.session.end(END)
  expect(files.get(PLAN)!.startsWith(HEAD)).toBe(true)
})

test('a non-interactive session ends while a box write hangs: the release goes to the exit and the end goes on', async ($, on) => {
  const { files, writeHang, waits } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: false })
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  writeHang.isOn = true
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  expect(await $.session.end(END)).toMatchObject({ sessionId: 'sid-1' })
  expect(waits.at(-1)).toBe('card release')
  // The release waits in the card queue behind the hung write, so the card still reads active.
  expect(files.get(PLAN)!.startsWith(ACTIVE())).toBe(true)
})

test('a box write that loses to another edit of the card reads the file again and checks the box in the newer text', async ($, on) => {
  const { files, race, put } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const opened = files.get(PLAN)!
  // A person saves the card between this session's read and its write.
  const theirs = opened.replace('메모: 자유 서술은 그대로 둔다.', '메모: 사람이 방금 고친 줄.')
  race.at = path => put(path, theirs)
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  expect(files.get(PLAN)).toBe(theirs.replace('- [~] 첫 단계', '- [x] 첫 단계').replace('* [ ] third step', '* [~] third step'))
})

test('an open that loses to another edit of the card assigns its ids in the newer text', async ($, on) => {
  const { files, race, put } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  const theirs = HEAD + BODY + '- [ ] 다른 세션이 더한 일\n'
  race.at = path => put(path, theirs)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 3 tasks created (#1, #2, #3), 1 already checked. Started task #1 automatically.`)
  expect(files.get(PLAN)).toContain('- [ ] 다른 세션이 더한 일 <!-- t10 -->')
})

test('a card task whose item id is gone from the file and whose text no item reads, or whose file is gone, still completes and its box is left alone', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const edited = files.get(PLAN)!.replace('- [~] 첫 단계 <!-- t8 -->', '- [~] 첫 단계, reworded')
  files.set(PLAN, edited)
  // Only the started #2's box is written.
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }))).toBe('Updated task #1 status\nStarted task #2 automatically.')
  expect(files.get(PLAN)).toBe(edited.replace('* [ ] third step', '* [~] third step'))
  // The card closed meanwhile: its file moved, nothing is written back at the old path.
  await $.tool.call({ tool: WRITE, slug: 'merge', status: 'done' })
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '2', status: 'completed' }))).toBe('Updated task #2 status')
  expect(files.has(PLAN)).toBe(false)
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('No open tasks (2 completed).')
})

test('an open and a task_update fired side by side both end with no clock tick: neither queue waits on the other', async ($, on) => {
  const { files, afters } = stub(on, { files: { [PLAN]: HEAD + BODY, [`${CARDS}/2026-10-09-other.md`]: card({ title: 'Other' }) + '- [ ] only step\n' } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  // The update holds the task queue and then checks a box (card queue); the open holds the
  // card queue and then makes tasks (task queue).
  const [updated, opened] = await Promise.all([
    $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }),
    $.tool.call({ tool: WRITE, slug: 'other', open: true }),
    $.tool.call({ tool: UPDATE, taskId: '2', status: 'completed' }),
  ])
  expect(said(updated)).toBe('Updated task #1 status\nStarted task #2 automatically.')
  // Whether #3 starts depends on whether #2 is still in progress when the open makes it.
  expect(said(opened)).toMatch(/^Opened \S+\/2026-10-09-other\.md: 1 task created \(#3\)\.( Started task #3 automatically\.)?$/)
  expect(files.get(PLAN)).toContain('- [x] 첫 단계 <!-- t8 -->')
  expect(files.get(PLAN)).toContain('* [x] third step <!-- t7 -->')
  expect(afters.length).toBeGreaterThan(0)
})

test('a permission rule that denies card refuses an open too: no id is written', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY }, check: 'deny' })
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toMatch(/^card: a permission rule or hook denies this tool/)
  expect(files.get(PLAN)).toBe(HEAD + BODY)
})

test('native Windows: a card opens and its box is checked under USERPROFILE, no process but git', async ($, on) => {
  const { files, runs } = stub(on, { env: { USERPROFILE: 'C:\\Users\\u' }, cwd: 'C:\\Users\\u\\proj', files: { '/Users/u/proj/handoff/2026-10-10-merge.md': HEAD + BODY } })
  await $.session.start({ cwd: 'C:\\Users\\u\\proj', surface: 'terminal', isInteractive: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe('Opened C:/Users/u/proj/handoff/2026-10-10-merge.md: 2 tasks created (#1, #2), 1 already checked. Started task #1 automatically.')
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  expect(files.get('/Users/u/proj/handoff/2026-10-10-merge.md')).toContain('- [x] 첫 단계 <!-- t8 -->')
  expect(onlyGit(runs)).toBe(true)
  expect([...files.keys()].filter(p => p.endsWith('.tmp'))).toEqual([])
})

test('two sessions of one project open the same card on a first run: the ids are assigned once, each session lists its own tasks, and both check boxes in the one file', async ($, on) => {
  // No store entry for either session: a first run.
  const { files, session } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const opened = files.get(PLAN)!.replace('- [~] 첫 단계', '- [ ] 첫 단계')
  // Completing #1 starts #2 here.
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  session.id = 'sid-2'
  // Its open takes the active card over: the card names this session now.
  await $.session.start(START_IN_MAIN)
  // The second session finds the ids there and the first item checked: one task, numbered from 1 in its own list.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 1 task created (#1), 2 already checked. Started task #1 automatically.`)
  expect(files.get(PLAN)).toBe(opened.replace('session: sid-1', 'session: sid-2').replace('- [ ] 첫 단계', '- [x] 첫 단계').replace('* [ ] third step', '* [~] third step'))
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('#1 [in_progress] third step')
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  expect(files.get(PLAN)).toBe(opened.replace('session: sid-1', 'session: sid-2').replace('- [ ] 첫 단계', '- [x] 첫 단계').replace('* [ ] third step', '* [x] third step'))
  // The first session's list is its own: the other's task and write changed nothing in it.
  session.id = 'sid-1'
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('#2 [in_progress] third step\n(1 completed, not listed)')
})

test('an update whose body repeats an item without its id comment keeps that id and its task; a reworded item gets a new id and a task', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', body: '- [ ] 첫 단계\n- [ ] third step, reworded' }))).toMatch(/^Updated/)
  expect(files.get(PLAN)).toContain('- [ ] 첫 단계 <!-- t8 -->\n- [ ] third step, reworded')
  expect(files.get(PLAN)).not.toContain('t7')
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 1 task created (#3), 1 already in the list.`)
  // Past t9 too, the id of the checked line the new body dropped.
  expect(files.get(PLAN)).toContain('- [ ] 첫 단계 <!-- t8 -->\n- [ ] third step, reworded <!-- t10 -->')
})

const THREE = '- [ ] one\n- [ ] two\n- [ ] three\n'

test('an item id is never handed out twice for a card, across sessions: a stale task of another session checks no newer item', async ($, on) => {
  const { files, session } = stub(on, { files: { [PLAN]: HEAD + THREE } })
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 3 tasks created (#1, #2, #3). Started task #1 automatically.`)
  // The first session ends; a person replaces the t3 line, so t3 is in no text any more.
  files.set(PLAN, files.get(PLAN)!.replace('- [ ] three <!-- t3 -->', '- [ ] new'))
  session.id = 'sid-2'
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 3 tasks created (#1, #2, #3). Started task #1 automatically.`)
  const reopened = files.get(PLAN)!
  expect(reopened).toContain('- [ ] new <!-- t4 -->')
  // The first session resumes and completes its task of the line that is gone.
  session.id = 'sid-1'
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '3', status: 'completed' }))).toBe('Updated task #3 status')
  expect(files.get(PLAN)).toBe(reopened)
})

test('a store value for a card that is no id count is ignored: the open numbers from the text', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + THREE }, store: { [`card-ids:${PLAN}`]: { junk: true } } })
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 3 tasks created (#1, #2, #3). Started task #1 automatically.`)
  expect(files.get(PLAN)).toBe(ACTIVE() + '- [~] one <!-- t1 -->\n- [ ] two <!-- t2 -->\n- [ ] three <!-- t3 -->\n')
})

test('a count the store holds for a card is where its new ids go on from', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + THREE }, store: { [`card-ids:${PLAN}`]: 50 } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  expect(files.get(PLAN)).toBe(ACTIVE() + '- [~] one <!-- t51 -->\n- [ ] two <!-- t52 -->\n- [ ] three <!-- t53 -->\n')
})

test('a box write the file system refuses leaves the file as it was; opening the card again checks the box', async ($, on) => {
  const { files, race } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const opened = files.get(PLAN)!
  race.at = () => {
    throw new Error('EACCES: permission denied')
  }
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }))).toBe('Updated task #1 status\nStarted task #2 automatically.')
  // The refused box reads as it did; the started #2's box, written after the refusal, took its `~`.
  const after = opened.replace('* [ ] third step', '* [~] third step')
  expect(files.get(PLAN)).toBe(after)
  // The answer says a box was checked that the call was not asked about.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: no new tasks, 2 already in the list, 1 already checked, 1 box re-checked.`)
  expect(files.get(PLAN)).toBe(after.replace('- [~] 첫 단계', '- [x] 첫 단계'))
  // Nothing left to repair: the answer is the plain one.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: no new tasks, 1 already in the list, 2 already checked.`)
})

test('an id a task of the session holds is counted into the stored mark of its card, though its line is gone and no new id was written', async ($, on) => {
  const held = { id: '1', subject: 'gone', description: '', status: 'pending', blocks: [], blockedBy: [], card: { path: PLAN, slug: 'merge', item: 't7' } }
  const { files, session } = stub(on, { files: { [PLAN]: HEAD + '- [ ] one <!-- t1 -->\n' }, store: { 'board:sid-1': { at: 1, lastId: 1, tasks: [held] } } })
  await $.session.start(START_IN_MAIN)
  // Every item has its id already: the open writes no id, and still records t7 as handed out.
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 1 task created (#2). Started task #2 automatically.`)
  expect(files.get(PLAN)).toBe(ACTIVE() + '- [~] one <!-- t1 -->\n')
  files.set(PLAN, HEAD + '- [ ] one <!-- t1 -->\n- [ ] new\n')
  session.id = 'sid-2'
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  expect(files.get(PLAN)).toBe(ACTIVE('sid-2') + '- [~] one <!-- t1 -->\n- [ ] new <!-- t8 -->\n')
})

test('a stored count too large to count on from is ignored: each new item still gets an id of its own', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + THREE }, store: { [`card-ids:${PLAN}`]: 2 ** 53 } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  expect(files.get(PLAN)).toBe(ACTIVE() + '- [~] one <!-- t1 -->\n- [ ] two <!-- t2 -->\n- [ ] three <!-- t3 -->\n')
})

test('a non-interactive session answers a card task at once while its box write hangs: the write is handed to the exit, no timer', async ($, on) => {
  const { files, writeHang, afters, waits } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: false })
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  const opened = files.get(PLAN)
  writeHang.isOn = true
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }))).toBe('Updated task #1 status\nStarted task #2 automatically.')
  expect(files.get(PLAN)).toBe(opened)
  expect(waits).toContain('card checkbox write')
  expect(afters).toEqual([])
})

test('an interactive session holds a card task’s answer on a box write that hangs for 2 s, no longer', async ($, on) => {
  const { clock, writeHang, afters } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  writeHang.isOn = true
  let answer: string | undefined
  const call = $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }).then(r => (answer = said(r)))
  await clock.settle()
  expect(afters.some(a => (a as { ms?: number }).ms === 2000)).toBe(true)
  await clock.advance(1999)
  expect(answer).toBeUndefined()
  await clock.advance(1)
  await call
  expect(answer).toBe('Updated task #1 status\nStarted task #2 automatically.')
})

// The test host gives every tool call the engine's 40 s hook limit (no test sets another), so
// the queue wait here is 38.5 s of it: 500 ms are left under the 1 s margin.
test('a card task call that waited in the task queue holds its answer on a hung box write only for what is left of its hook limit', async ($, on) => {
  const { clock, writeHang, idHang, afters } = stub(on, { files: { [PLAN]: HEAD + BODY } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  await clock.settle()
  // The open's own box write asked for its 2 s wait: only what comes after counts here.
  const seen = afters.length
  // An earlier call holds the task queue: its session id answers 38.5 s later.
  idHang.ms = 38_500
  const earlier = $.tool.call({ tool: TASKS })
  writeHang.isOn = true
  let answer: string | undefined
  const call = $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }).then(r => (answer = said(r)))
  await clock.settle()
  await clock.advance(38_500)
  await earlier
  await clock.settle()
  const asked = afters.slice(seen).map(a => (a as { ms?: number }).ms)
  expect(asked).toContain(500)
  expect(asked).not.toContain(2000)
  expect(answer).toBeUndefined()
  await clock.advance(500)
  await call
  expect(answer).toBe('Updated task #1 status\nStarted task #2 automatically.')
})

// ---- the next task of a card starts by itself ----

test('completing a card task starts the card’s next pending task in the same write, says so, and a task it waits on holds it back', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + THREE } })
  await $.session.start(START_IN_MAIN)
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 3 tasks created (#1, #2, #3). Started task #1 automatically.`)
  // #2 waits on #3: completing #1 skips it.
  await $.tool.call({ tool: UPDATE, taskId: '2', addBlockedBy: ['3'] })
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }))).toBe('Updated task #1 status\nStarted task #3 automatically.')
  expect(files.get(PLAN)).toBe(ACTIVE() + '- [x] one <!-- t1 -->\n- [ ] two <!-- t2 -->\n- [~] three <!-- t3 -->\n')
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('#2 [pending] two [blocked by #3]\n#3 [in_progress] three\n(1 completed, not listed)')
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '3', status: 'completed' }))).toBe('Updated task #3 status\nStarted task #2 automatically.')
  // The card's last task: nothing left to start.
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '2', status: 'completed' }))).toBe('Updated task #2 status')
  expect(files.get(PLAN)).toBe(ACTIVE() + '- [x] one <!-- t1 -->\n- [x] two <!-- t2 -->\n- [x] three <!-- t3 -->\n')
})

test('nothing starts by itself while another task of the card is in progress, for a task no card holds, or at an open while any task is in progress', async ($, on) => {
  const CREATE = 'mcp__manage-pane__task_create'
  const { files } = stub(on, { files: { [PLAN]: HEAD + THREE } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: CREATE, subject: 'loose', status: 'in_progress' })
  expect(said(await $.tool.call({ tool: WRITE, slug: 'merge', open: true }))).toBe(`Opened ${PLAN}: 3 tasks created (#2, #3, #4).`)
  // The loose task completes: no card task starts.
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }))).toBe('Updated task #1 status')
  expect(said(await $.tool.call({ tool: TASKS }))).toBe('#2 [pending] one\n#3 [pending] two\n#4 [pending] three\n(1 completed, not listed)')
  // Two of the card in progress: completing one starts nothing.
  await $.tool.call({ tool: UPDATE, updates: [{ taskId: '2', status: 'in_progress' }, { taskId: '3', status: 'in_progress' }] })
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '2', status: 'completed' }))).toBe('Updated task #2 status')
  expect(files.get(PLAN)).toBe(ACTIVE() + '- [x] one <!-- t1 -->\n- [~] two <!-- t2 -->\n- [ ] three <!-- t3 -->\n')
})

test('an item whose id comment an edit outside the card tool dropped is found again by its text: the comment comes back with the box', async ($, on) => {
  const { files } = stub(on, { files: { [PLAN]: HEAD + THREE } })
  await $.session.start(START_IN_MAIN)
  await $.tool.call({ tool: WRITE, slug: 'merge', open: true })
  // Both comments of the boxes this completion writes are gone, and a line was added.
  files.set(PLAN, HEAD + '- [~] one\n- [ ] added\n- [ ] two\n- [ ] three <!-- t3 -->\n')
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' }))).toBe('Updated task #1 status\nStarted task #2 automatically.')
  expect(files.get(PLAN)).toBe(HEAD + '- [x] one <!-- t1 -->\n- [ ] added\n- [~] two <!-- t2 -->\n- [ ] three <!-- t3 -->\n')
  // Two lines read the same: the box is not guessed, nothing is written.
  files.set(PLAN, HEAD + '- [x] one <!-- t1 -->\n- [~] two\n- [ ] two\n- [ ] three <!-- t3 -->\n')
  const twins = files.get(PLAN)
  expect(said(await $.tool.call({ tool: UPDATE, taskId: '2', status: 'completed' }))).toBe('Updated task #2 status\nStarted task #3 automatically.')
  expect(files.get(PLAN)).toBe(twins!.replace('- [ ] three', '- [~] three'))
})
