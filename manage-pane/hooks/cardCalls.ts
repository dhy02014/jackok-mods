import { atom, read, update } from 'claude-code'
import type { CommandRunInput, EngineInterface } from 'claude-code'

import type { HandoffCard } from '../types'
import { moveInto, retireDoc } from './cardClosing'
import { cardRoots, startWorkspace } from './cardHome'
import { QUEUED, serially } from './cardQueue'
import { reloadCards, reloadShown } from './cardView'
import { carryIds, type CheckMark, lastIdOf, type OpenedCard, setBox, withIds } from './checklist'
import {
  absDir,
  asGivenStatus,
  cardPath,
  cardText,
  CLOSED_DIR,
  contextText,
  DIR,
  expandHome,
  findCard,
  freshFile,
  isNoProject,
  isPath,
  isSlug,
  listText,
  oneLine,
  parseCard,
  shownDir,
  slugify,
  slugOf,
  str,
  tildify,
  today,
  withStatusLine,
} from './cards'
import { tooWide } from './cardSpec'
import { cardLines, closedLines, listLines } from './cardToolrow'
import { slashed } from './platform'
import { HOOK_LIMIT_MS, QUEUE_MARGIN_MS } from './queue'
import { EN } from './strings'
import { baseName, dirtyCount, exists, GIT_SLOW, homeOf, LIST_SLOW, loadAll, readRaw, reread, unignoredNote, where, type Workspace } from './workspace'

// Work left for a later session is a card in the workspace's handoff/ folder: a local note,
// not committed by default. The mod never edits .gitignore or .git; creating a card in a
// folder git does not ignore says so instead. This file is what the card hooks in
// ./register.tsx run: the `card` and `card_list` calls, the box a card task checks, the
// once-per-transcript pointer line and the leave hold. Closing moves a card (and its doc) into handoff/closed/; nothing is ever
// deleted. The atoms below are read and written here only.

const t = EN

// Each written with `lasts: 'transcript'`: a resume or fork brings it back, a rewind rolls it
// back, and a /clear starts a transcript without it.
const isAnnounced = atom({ plugin: 'manage-pane', key: 'isCardAnnounced' } as const, false)
const isTouched = atom({ plugin: 'manage-pane', key: 'isCardTouched' } as const, false)
const isWarned = atom({ plugin: 'manage-pane', key: 'isLeaveWarned' } as const, false)
// Each card and card_list call's result lines, by tool_use_id, as the call left them: a redraw
// after later edits shows what that call did. The newest ROWS_KEPT calls; a session that lost
// them draws the engine's own.
const cardRows = atom({ plugin: 'manage-pane', key: 'cardRows' } as const, {}, { shape: 'v1' })
const ROWS_KEPT = 200

// The person's own prompts; a notification, a peer or a schedule is not where a session starts.
const USER_ORIGINS = new Set(['composer', 'bridge', 'sdk'])

const ignore = () => undefined

type Budgeted = { signal?: { aborted?: boolean }; budget?: { ms?: number; remainingMs?: number }; error?: { kind?: unknown } } | undefined
type CardInput = Record<string, unknown> & { tool_use_id?: string }

function remember($: EngineInterface, id: string | undefined, lines: string[]) {
  return id === undefined
    ? undefined
    : update($, cardRows, all => Object.fromEntries(Object.entries({ ...all, [id]: lines }).slice(-ROWS_KEPT))).catch(ignore)
}

// The lines a card or card_list call left for its transcript row; undefined when none are kept.
export async function cardRowLines($: EngineInterface, id: string): Promise<string[] | undefined> {
  return (await read($, cardRows))[id]
}

// A transcript that wrote or closed a card has handled its handoff: no hold on a load or /exit.
function markTouched($: EngineInterface) {
  return update($, isTouched, () => true, { lasts: 'transcript' }).catch(ignore)
}

// A mod tool is answered ahead of the permission check and does not prompt, so `card` asks
// for the verdict itself: a `deny` from the rules or a tool.check hook refuses a write; an
// `ask` verdict proceeds. Fails open: a check the engine cannot answer refuses nothing.
async function refusal($: EngineInterface, tool: string, input: Record<string, unknown>, tail = 'no card changed.') {
  const verdict = await $.tool.check({ tool, input }).catch(() => undefined)
  if (verdict?.decision !== 'deny') return undefined
  return `card: a permission rule or hook denies this tool${verdict.reason ? ` (${verdict.reason})` : ''}; ${tail}`
}

// The tool_use_ids whose body has begun: a call the engine timed out before its body began
// is answered QUEUED, one that began (or carries no id) the generic failure, since it may
// already have written.
const begun = new Set<string>()
// Card paths whose write has not settled: a call the bound let past a stuck write must not
// write the same file, which the late write would then replace.
const writing = new Set<string>()

// The card hook's error handler.
export function cardFailure(e: { tool_use_id?: string }, next: Budgeted) {
  return next?.error?.kind === 'timeout' && e.tool_use_id !== undefined && !begun.has(e.tool_use_id)
    ? { deny: QUEUED }
    : { deny: 'manage-pane: the card tool failed; no card changed.' }
}

// Where the card `key` names is: in the workspace, else in the one the session started in, whose cards
// are listed too. A key neither holds stays with the workspace: a new card is written there.
async function holding($: EngineInterface, here: Workspace, key: string | undefined) {
  const own = await loadAll($, here.root)
  if (key === undefined || findCard(own.cards, key) !== undefined) return { at: here, ...own }
  const start = await startWorkspace($, here)
  const theirs = start === undefined ? undefined : await loadAll($, start.root)
  return start !== undefined && theirs !== undefined && findCard(theirs.cards, key) !== undefined ? { at: start, ...theirs } : { at: here, ...own }
}

// card with `status: done`: the card moves into handoff/closed/, and its doc beside it when
// retireDoc allows.
async function retire($: EngineInterface, slug: unknown, toolUseId: string | undefined, isLate: () => boolean) {
  const key = str(slug)
  if (key === undefined) return { deny: 'card: status done needs slug, the card to close.' }
  const home = await homeOf($)
  const shown = (p: string) => (home === undefined ? p : tildify(p, home))
  const here = await where($)
  if (here.isTimedOut) return { deny: GIT_SLOW }
  const { at, cards: all } = await holding($, here, key)
  const { root } = at
  const card = findCard(all, key)
  if (card === undefined) return { deny: `No handoff card "${key}" in ${shownDir(root, home)}/.` }
  const from = `${root}/${DIR}/${card.file}`
  // A write to this card still pending would land after the move and bring it back open.
  if (isLate() || writing.has(from)) return { deny: QUEUED }
  const moved = await moveInto($, from, `${root}/${CLOSED_DIR}`)
  if ('left' in moved) return { deny: `card: left ${shown(from)} in place: ${moved.left}` }
  const docLine = await retireDoc($, at, home, card, all, moved.to).catch(() => 'Left its doc in place: the move could not run.')
  await reloadCards($, await cardRoots($, here)).catch(ignore)
  await markTouched($)
  await remember($, toolUseId, closedLines(card.title, t.rowClosed))
  const closed = `Closed ${cardPath(absDir(root), card)} into ${slashed(moved.to)}`
  return { result: docLine === undefined ? closed : `${closed}\n${docLine}` }
}

const FIELDS = ['title', 'next', 'summary', 'status', 'body', 'doc', 'slug'] as const

// One card call's body, run in its turn of the queue: `tool` is the card tool's full name,
// `isLate` turns true once the call may no longer write.
async function cardBody($: EngineInterface, tool: string, e: CardInput, isLate: () => boolean) {
  for (const k of FIELDS) {
    if (e[k] !== undefined && typeof e[k] !== 'string') return { deny: `card: ${k} must be a string.` }
  }
  const refused = await refusal($, tool, Object.fromEntries(FIELDS.filter(k => e[k] !== undefined).map(k => [k, e[k]])))
  if (refused !== undefined) return { deny: refused }
  if (e.status === 'done') return retire($, e.slug, e.tool_use_id, isLate)
  if (e.status !== undefined && asGivenStatus(e.status) === undefined) {
    return { deny: `Unknown status "${String(e.status)}": use open, hold or done.` }
  }
  if (typeof e.doc === 'string' && e.doc.trim() !== '' && !isPath(e.doc.trim())) {
    return { deny: 'card: doc must be a ~-prefixed (or absolute) path.' }
  }
  const home = await homeOf($)
  if (home === undefined) return { deny: 'card: HOME/USERPROFILE is unset; no card written.' }
  const here = await where($)
  if (here.isTimedOut) return { deny: GIT_SLOW }
  const doc = typeof e.doc === 'string' ? (e.doc.trim() === '' ? null : tildify(expandHome(e.doc.trim(), home), home)) : undefined
  const body = typeof e.body === 'string' ? e.body.trim() : undefined
  const summary = typeof e.summary === 'string' ? oneLine(e.summary) : undefined
  const key = str(e.slug)
  const { at, cards: all, names, unreadable } = await holding($, here, key)
  const { root, isGit } = at
  const date = today(await $.clock.now())
  const listed = key === undefined ? undefined : findCard(all, key)
  const now = listed === undefined ? undefined : await reread($, `${root}/${DIR}/${listed.file}`)
  if (listed !== undefined && now === undefined) {
    return { deny: `card: ${cardPath(shownDir(root, home), listed)} could not be read again; no card written. Call it again.` }
  }
  const found = now?.card
  // What the file must still be when written: 0, absent, for a new card.
  const version = now?.version ?? 0
  // Only new text is held to the caps: an update that leaves a field out, or repeats what
  // the card already says, never fails on a card written before them.
  for (const k of ['title', 'next'] as const) {
    const v = str(e[k])
    const why = v === undefined || v === found?.[k] ? undefined : tooWide(k, v)
    if (why !== undefined) return { deny: why }
  }
  let card: HandoffCard
  if (found !== undefined) {
    const { doc: oldDoc, summary: oldSummary, session: oldSession, ...rest } = found
    const keptDoc = doc === undefined ? oldDoc : (doc ?? undefined)
    const keptSummary = summary === undefined ? oldSummary : summary || undefined
    // A given open or hold ends `active`, and the session it named goes with it.
    const given = asGivenStatus(e.status)
    card = {
      ...rest,
      title: str(e.title) ?? found.title,
      next: str(e.next) ?? found.next,
      status: given ?? found.status,
      ...(given === undefined && oldSession !== undefined ? { session: oldSession } : {}),
      ...(keptSummary !== undefined ? { summary: keptSummary } : {}),
      ...(keptDoc !== undefined ? { doc: keptDoc } : {}),
      // A body rewritten without its id comments keeps the ids of the items it repeats.
      body: body === undefined ? found.body : carryIds(found.body, body),
    }
  } else {
    if (!isGit && isNoProject(root, home)) {
      return { deny: `card: ${tildify(root, home)} is the home folder or a filesystem root, not a project; start the session in a project folder to write a card.` }
    }
    const title = str(e.title)
    const nextStep = str(e.next)
    if (title === undefined || nextStep === undefined) {
      const none = key !== undefined ? `No card "${key}" to update; ` : ''
      return { deny: `${none}card needs a title and next to create a card.` }
    }
    if (key !== undefined && !isSlug(slugOf(key))) {
      return { deny: `card: "${key}" is no slug (lowercase letters, digits and dashes).` }
    }
    const file = key !== undefined ? `${date}-${slugOf(key)}.md` : freshFile(date, slugify(title), all, names)
    if (key !== undefined) {
      // The file the key names, or would name, is there but no card reads from it: never written over.
      const low = (s: string) => s.toLowerCase()
      const broken = unreadable.find(n => [low(key), low(`${key}.md`), low(file)].includes(low(n)) || slugOf(n) === slugOf(key))
      if (broken !== undefined) {
        return { deny: `card: ${shownDir(root, home)}/${broken} exists but is not a readable card; fix or rename it.` }
      }
      if (names.some(n => low(n) === low(file))) {
        return { deny: `card: ${shownDir(root, home)}/${file} already exists; update it by its own slug.` }
      }
    }
    card = {
      file,
      title,
      status: asGivenStatus(e.status) ?? 'open',
      next: nextStep,
      ...(summary ? { summary } : {}),
      ...(doc !== undefined && doc !== null ? { doc } : {}),
      body: body ?? '',
    }
  }
  // Written in place: `$.fs.write` creates the folder, and a card is small. The write holds
  // only on the version read above, so across sessions a new card never replaces a file the
  // listing missed and an update never undoes a write made since its read.
  const path = `${root}/${DIR}/${card.file}`
  const taken = `card: ${cardPath(shownDir(root, home), card)} already exists; no card written.`
  if (found === undefined && (await exists($, path))) return { deny: taken }
  // Checked and claimed in one synchronous step: no await between the check and the add.
  if (isLate() || writing.has(path)) return { deny: QUEUED }
  writing.add(path)
  let wrote: { isSet: boolean }
  try {
    wrote = await $.fs.write(path, cardText(card), { ifVersion: version })
  } finally {
    writing.delete(path)
  }
  if (!wrote.isSet) {
    return {
      deny: found === undefined ? taken : `card: ${cardPath(shownDir(root, home), card)} changed since it was read, likely in another session; no card written. Call it again.`,
    }
  }
  const note = found === undefined && isGit && names.length === 0 ? await unignoredNote($, root, path, shownDir(root, home)) : undefined
  const roots = await cardRoots($, here)
  await reloadCards($, roots).catch(ignore)
  await markTouched($)
  await remember($, e.tool_use_id, cardLines(card, found !== undefined ? t.rowUpdated : t.rowCreated))
  // A slug another card shares would reach whichever card lists first: name this one by its file.
  const slug = slugOf(card.file)
  const handle = all.some(c => c.file !== card.file && slugOf(c.file) === slug) ? card.file.replace(/\.md$/, '') : slug
  const done = `${found !== undefined ? 'Updated' : 'Created'} ${cardPath(absDir(root), card)}\nslug: ${handle}`
  return { result: note === undefined ? done : `${done}\n${note}`, slug: handle, root, roots }
}

// A human or another session may edit the card between a read and its write: the write holds
// only on the version read, and a lost race reads and applies again.
const WRITE_TRIES = 3

// What the task list gives an open: the item ids this session's tasks already hold for a card
// file, and the tasks made of an opened card (the text the model reads back), given when the
// call's hook began.
export type Unfold = { taken: (path: string) => Promise<readonly string[]>; tasks: (card: OpenedCard, startedAt: number | undefined) => Promise<string> }

// The highest item id ever handed out for a card file, in `$.store` by the file's path: a line
// removed from the card takes its id out of the text, and a task of another session may still
// hold it. 0 when the store has none or cannot be read: ids then count on from the text alone.
const IDS_PREFIX = 'card-ids:'

async function idMark($: EngineInterface, path: string) {
  const v = await $.store.get(`${IDS_PREFIX}${path}`).catch(() => undefined)
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0
}

// The cards this process's `open: true` made active, for releaseCards; the board's card tasks and
// the pane's view name them too, so a reload that empties this still finds them.
const activated = new Set<string>()

// card with `open: true`: every checklist item of the card gets an id in the file, the card reads
// `status: active` with this session's id (taking it over from any other session, live or not),
// and comes back for the task list to unfold. A card with no item is left as it is.
// `written`: the workspace of the card this same call just wrote, whose transcript row stands
// (no second git run, and the row keeps saying what the write did).
async function openBody($: EngineInterface, tool: string, e: CardInput, isLate: () => boolean, taken: Unfold['taken'], written?: { root: string; roots: readonly string[] }) {
  const key = str(e.slug)
  if (key === undefined) return { deny: 'card: open needs slug, the card to open.' }
  const refused = await refusal($, tool, { slug: key, open: true }, written === undefined ? undefined : 'nothing opened.')
  if (refused !== undefined) return { deny: refused }
  const home = await homeOf($)
  const here = written === undefined ? await where($) : undefined
  if (here?.isTimedOut) return { deny: GIT_SLOW }
  const held = here === undefined ? undefined : await holding($, here, key)
  const root = written?.root ?? held?.at.root ?? ''
  const roots = written?.roots ?? (here === undefined ? [root] : await cardRoots($, here))
  const all = held?.cards ?? (await loadAll($, root)).cards
  const card = findCard(all, key)
  if (card === undefined) return { deny: `No handoff card "${key}" in ${shownDir(root, home)}/.` }
  const path = `${root}/${DIR}/${card.file}`
  const shown = cardPath(shownDir(root, home), card)
  // No session id: the card is opened without being marked active.
  const sid = await $.session.id().catch(() => undefined)
  for (let i = 0; i < WRITE_TRIES; i++) {
    const raw = await readRaw($, path)
    if (raw === undefined) return { deny: `card: ${shown} could not be read again; nothing opened. Call it again.` }
    const mark = await idMark($, path)
    const ids = await taken(path)
    const ided = withIds(raw.text, [...ids, ...(mark > 0 ? [`t${mark}`] : [])])
    if (ided.items.length === 0) {
      return { deny: `card: ${shown} has no checklist items; nothing opened. Write its steps as \`- [ ]\` items in the body to make it openable.` }
    }
    // A hold card gets its tasks and stays hold: no session line, nothing for the end to hand back.
    const isActivating = sid !== undefined && parseCard(baseName(path), raw.text)?.status !== 'hold'
    const text = isActivating ? (withStatusLine(ided.text, 'active', sid) ?? ided.text) : ided.text
    if (text !== raw.text) {
      if (isLate() || writing.has(path)) return { deny: QUEUED }
      writing.add(path)
      let wrote: { isSet: boolean }
      try {
        wrote = await $.fs.write(path, text, { ifVersion: raw.version })
      } finally {
        writing.delete(path)
      }
      if (!wrote.isSet) continue
      await reloadCards($, roots).catch(ignore)
    }
    if (isActivating) activated.add(path)
    // An id a task holds counts too: its line may be gone from the text with the store's mark lost.
    const top = lastIdOf([...ided.items.flatMap(x => (x.id === undefined ? [] : [x.id])), ...ids])
    if (top > mark) await $.store.set(`${IDS_PREFIX}${path}`, top).catch(ignore)
    if (written === undefined) await remember($, e.tool_use_id, cardLines(isActivating ? { ...card, status: 'active' } : card, t.rowOpened))
    return { opened: { path, slug: slugOf(card.file), title: card.title, items: ided.items } satisfies OpenedCard }
  }
  return { deny: `card: ${shown} kept changing while it was read, likely in another session; nothing opened. Call it again.` }
}

const WRITES = FIELDS.filter(k => k !== 'slug')

// The `card` tool: create, update, close or open one card, one call at a time (./cardQueue).
// `open: true` beside a field to write does both in one turn of the queue: the card is written,
// then opened. A card written but not openable is answered as written, with why it did not open.
// An open's tasks are made after its turn of the card queue ends: a task call holding the task
// queue may be waiting on this one to check a box.
export async function cardCall($: EngineInterface, tool: string, e: CardInput, next: Budgeted, unfold: Unfold) {
  const startedAt = await $.clock.now().catch(() => undefined)
  const hookLimit = next?.budget?.ms ?? HOOK_LIMIT_MS
  const isAborted = () => next?.signal?.aborted === true
  try {
    const ran = await serially($, hookLimit, async late => {
      // Timed out (or about to) while queued: the engine answers such a call with its error
      // handler, so nothing may be written now. The clock check also covers an engine with no budget.
      const waited = startedAt === undefined ? 0 : (await $.clock.now()) - startedAt
      if (isAborted() || (next?.budget?.remainingMs ?? 1) <= 0 || waited >= hookLimit - QUEUE_MARGIN_MS) return { deny: QUEUED }
      if (e.tool_use_id !== undefined) begun.add(e.tool_use_id)
      if (e.open !== undefined && typeof e.open !== 'boolean') return { deny: 'card: open must be true or false.' }
      const isLate = () => late() || isAborted()
      if (e.open !== true) return cardBody($, tool, e, isLate)
      if (!WRITES.some(k => e[k] !== undefined)) return openBody($, tool, e, isLate, unfold.taken)
      if (e.status === 'done') return { deny: 'card: open cannot go with status done; no card changed.' }
      // The open's own verdict comes ahead of the write: a refused open of the slug as given writes nothing.
      const refused = await refusal($, tool, { ...(str(e.slug) !== undefined ? { slug: str(e.slug) } : {}), open: true })
      if (refused !== undefined) return { deny: refused }
      const wrote = await cardBody($, tool, e, isLate)
      if (!('slug' in wrote)) return wrote
      const then = await openBody($, tool, { ...e, slug: wrote.slug }, isLate, unfold.taken, { root: wrote.root, roots: wrote.roots })
      return 'deny' in then ? { result: `${wrote.result}\nNot opened: ${then.deny}` } : { ...then, wrote: wrote.result }
    })
    const opened = 'opened' in ran ? ran.opened : undefined
    if (opened === undefined) {
      const said = ran as { deny?: string; result?: string }
      return said.deny !== undefined ? { deny: said.deny } : { result: said.result ?? '' }
    }
    const wrote = 'wrote' in ran ? `${ran.wrote}\n` : ''
    return await unfold.tasks(opened, startedAt).then(
      result => ({ result: wrote + result }),
      () => ({ deny: `card: ${opened.path} is open but its tasks could not be listed. Call it again.` }),
    )
  } finally {
    if (e.tool_use_id !== undefined) begun.delete(e.tool_use_id)
  }
}

// One box: 'none' when its file or item id is gone or the box already reads so, 'left' when the
// write was refused, failed or lost every try.
async function writeMark($: EngineInterface, m: CheckMark, late: () => boolean): Promise<'none' | 'written' | 'left'> {
  for (let i = 0; i < WRITE_TRIES; i++) {
    const raw = await readRaw($, m.path)
    const text = raw === undefined ? undefined : setBox(raw.text, m.item, m.box, m.from, m.text)
    if (raw === undefined || text === undefined || text === raw.text) return 'none'
    if (late() || writing.has(m.path)) return 'left'
    writing.add(m.path)
    const wrote = await $.fs
      .write(m.path, text, { ifVersion: raw.version })
      .catch(() => undefined)
      .finally(() => writing.delete(m.path))
    if (wrote === undefined) return 'left'
    if (wrote.isSet) return 'written'
  }
  return 'left'
}

// Each box checked or cleared in its card file, that one character and nothing else, in a turn
// of the card queue. A file or an item id that is gone is left alone. Returns the marks it wrote
// and the ones it could not write; nothing retries those but the card's next open (`unfold` in
// ./register.tsx).
export async function checkCards($: EngineInterface, marks: readonly CheckMark[], limitMs: number): Promise<{ written: CheckMark[]; left: CheckMark[] }> {
  return serially($, limitMs, async late => {
    const written: CheckMark[] = []
    const left: CheckMark[] = []
    for (const m of marks) {
      const did = late() ? 'left' : await writeMark($, m, late)
      if (did === 'left') left.push(m)
      if (did === 'written') written.push(m)
    }
    if (written.length > 0 && !late()) await reloadShown($).catch(ignore)
    return { written, left }
  })
}

// At the end of session `sessionId`: each card it made active (`paths`, with those this process
// opened) goes back to open while it still names this session, checked or not. A card another
// session took over is left as it reads. Runs in the card queue, so no card call writes alongside.
export async function releaseCards($: EngineInterface, sessionId: string, paths: readonly string[]) {
  return serially($, HOOK_LIMIT_MS, async late => {
    let isReleased = false
    // Taken before the loop: a release still running after the end must not clear what the next session opens.
    const due = new Set([...activated, ...paths])
    activated.clear()
    for (const path of due) {
      if (late()) break
      for (let i = 0; i < WRITE_TRIES; i++) {
        const raw = await readRaw($, path)
        const card = raw === undefined ? undefined : parseCard(baseName(path), raw.text)
        if (raw === undefined || card?.status !== 'active' || card.session !== sessionId) break
        const text = withStatusLine(raw.text, 'open')
        if (text === undefined || late()) break
        if (writing.has(path)) continue
        writing.add(path)
        const wrote = await $.fs
          .write(path, text, { ifVersion: raw.version })
          .catch(() => undefined)
          .finally(() => writing.delete(path))
        if (wrote?.isSet === true) isReleased = true
        if (wrote === undefined || wrote.isSet) break
      }
    }
    if (isReleased && !late()) await reloadShown($).catch(ignore)
  })
}

// The `card_list` tool. A git run past its limit lists nothing rather than the wrong folder.
export async function cardListCall($: EngineInterface, toolUseId: string | undefined) {
  const at = await where($)
  if (at.isTimedOut) return { deny: LIST_SLOW }
  const { cards, unreadable } = await loadAll($, at.root)
  const start = await startWorkspace($, at)
  const theirs = start === undefined ? undefined : await loadAll($, start.root)
  await remember($, toolUseId, listLines([...cards, ...(theirs?.cards ?? [])], [...unreadable, ...(theirs?.unreadable ?? [])], { none: t.noCards, unreadable: t.rowUnreadable }))
  const home = await homeOf($)
  const own = listText(absDir(at.root), cards, home, unreadable)
  if (start === undefined || theirs === undefined || theirs.cards.length + theirs.unreadable.length === 0) return { result: own }
  const more = [...(theirs.cards.length > 0 ? [listText(absDir(start.root), theirs.cards, home)] : []), ...theirs.unreadable.map(n => `[unreadable] ${absDir(start.root)}/${n}`)]
  return { result: [own, `In ${baseName(start.root)}, where this session started:`, ...more].join('\n') }
}

// Once per transcript, on its first prompt from the person: where the cards are, never what
// they say, since a card may be stale. Undefined: nothing to add to the prompt's context.
export async function cardPointers($: EngineInterface, originKind: string) {
  if (!USER_ORIGINS.has(originKind) || (await read($, isAnnounced))) return undefined
  await update($, isAnnounced, () => true, { lasts: 'transcript' })
  const at = await where($)
  if (at.isTimedOut) return undefined
  const { cards } = await loadAll($, at.root)
  const home = await homeOf($)
  const start = await startWorkspace($, at)
  const theirs = start === undefined ? undefined : { dir: shownDir(start.root, home), cards: (await loadAll($, start.root)).cards }
  return contextText(shownDir(at.root, home), cards, await $.clock.now(), theirs)
}

// A load (/clear, /resume, /branch, however raised) and /exit leave this transcript: with
// `hold_on_exit` on, uncommitted changes and no card written or closed in it hold the first
// one; the next goes through. The uncommitted count to hold on, or undefined to go through.
async function leftover($: EngineInterface) {
  if ((await read($, isTouched)) || (await read($, isWarned))) return undefined
  const dirty = await dirtyCount($).catch(() => 0)
  if (dirty === 0) return undefined
  await update($, isWarned, () => true, { lasts: 'transcript' })
  return dirty
}

// What holds a load, or undefined to let it through. A rewind loads this same transcript
// (`loadId` is the session's own), so it never leaves the work behind and is not held.
export async function heldLoad($: EngineInterface, loadId: string | undefined) {
  if (loadId !== undefined && loadId === (await $.session.id().catch(() => undefined))) return undefined
  const dirty = await leftover($)
  return dirty === undefined ? undefined : t.leftoverLoad(dirty)
}

// What holds the person's own /exit, or undefined to let it through.
export async function heldExit($: EngineInterface, e: CommandRunInput) {
  if (!USER_ORIGINS.has(e.origin.kind)) return undefined
  const dirty = await leftover($)
  return dirty === undefined ? undefined : t.leftover(dirty, `/${e.command}`)
}
