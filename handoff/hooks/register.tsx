import { atom, read, update } from 'claude-code'
import type { CommandRunInput, CommandRunResult, EngineInterface, Register, RenderSurface } from 'claude-code'

import type { HandoffCard, HandoffFilter, HandoffView } from '../types'
import { asFilter, bandTree } from './band'
import {
  absDir,
  asStatus,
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
  shownDir,
  slugify,
  slugOf,
  str,
  tildify,
  today,
} from './cards'
import { moveInto, retireDoc } from './closing'
import { slashed } from './platform'
import { HOOK_LIMIT_MS, interactive, QUEUE_MARGIN_MS, QUEUED, serially, setInteractive } from './queue'
import { toolsFor, tooWide } from './spec'
import { t } from './strings'
import { cardLines, closedLines, listLines, withText } from './toolrow'
import { dirtyCount, exists, GIT_SLOW, homeOf, LIST_SLOW, loadAll, reread, unignoredNote, where } from './workspace'

// Work left for a later session is a card in the workspace's handoff/ folder: a local note,
// not committed by default. The mod never edits .gitignore or .git; creating a card in a
// folder git does not ignore says so instead. This mod shows the cards in the band, points
// the model at them once per session, and serves the tools that write, close and list them.
// Closing moves a card (and its doc) into handoff/closed/; nothing is ever deleted. The pure
// half is ./cards, ./spec and ./band. The `$` helpers that touch no atom are in ./workspace,
// ./closing and ./queue; the atoms and everything that reads or writes them stay here.

type Options = { hold_on_exit?: boolean }

// Here rather than in ./cards: a matcher's literal is read off this file's source.
const CARD = 'mcp__handoff__card'
const LIST = 'mcp__handoff__list'

const EMPTY: HandoffView = { root: null, cwd: '', cards: [] }

const view = atom({ plugin: 'handoff', key: 'view' } as const, EMPTY, { shape: 'v2' })
const isHidden = atom({ plugin: 'handoff', key: 'isHidden' } as const, false)
const isFolded = atom({ plugin: 'handoff', key: 'isFolded' } as const, false)
const isExpanded = atom({ plugin: 'handoff', key: 'isExpanded' } as const, false)
const offset = atom({ plugin: 'handoff', key: 'offset' } as const, 0)
const filter = atom({ plugin: 'handoff', key: 'filter' } as const, 'all' as HandoffFilter)
// Each written with `lasts: 'transcript'`: a resume or fork brings it back, a rewind rolls it
// back, and a /clear starts a transcript without it.
const isAnnounced = atom({ plugin: 'handoff', key: 'isAnnounced' } as const, false)
const isTouched = atom({ plugin: 'handoff', key: 'isTouched' } as const, false)
const isWarned = atom({ plugin: 'handoff', key: 'isWarned' } as const, false)
// Each card and list call's result lines, by tool_use_id, as the call left them: a redraw after
// later edits shows what that call did. The newest ROWS_KEPT calls; a session that lost them
// draws the engine's own.
const toolRows = atom({ plugin: 'handoff', key: 'toolRows' } as const, {}, { shape: 'v1' })
const ROWS_KEPT = 200

// The person's own prompts; a notification, a peer or a schedule is not where a session starts.
const USER_ORIGINS = new Set(['composer', 'bridge', 'sdk'])

const ignore = () => undefined

const remember = ($: EngineInterface, id: string | undefined, lines: string[]) =>
  id === undefined
    ? undefined
    : update($, toolRows, all => Object.fromEntries(Object.entries({ ...all, [id]: lines }).slice(-ROWS_KEPT))).catch(ignore)

// Only the newest refresh writes the view: an unawaited one (session.state) that ends after a
// later one would put older cards back. Each caller still gets the cards it read.
const reload = async ($: EngineInterface, at: { root: string; cwd: string }, seq = ++refreshSeq) => {
  const { cards, unreadable } = await loadAll($, at.root)
  const fresh = { root: at.root, cwd: at.cwd, cards }
  const v = seq === refreshSeq ? await update($, view, () => fresh) : fresh
  return { ...v, unreadable }
}

// A git run past RUN_LIMIT leaves the root unknown: no cards, no root, and the view untouched.
const refresh = async ($: EngineInterface, cwd?: string) => {
  const seq = ++refreshSeq
  const at = await where($, cwd)
  if (at.isTimedOut) return { root: null, cwd: at.cwd, cards: [] as HandoffCard[], unreadable: [] as string[], isTimedOut: true }
  return { ...(await reload($, at, seq)), isTimedOut: false }
}

// The band's own load of a view never loaded, while it runs.
let loading: Promise<unknown> | undefined
let refreshSeq = 0
// The session's status as session.state last said it: a refresh runs only on a change.
let lastStatus: string | undefined

const failed = () => ({ deny: 'handoff: the tool failed; no card changed.' })

// A transcript that wrote or closed a card has handled its handoff: no hold on a load or /exit.
const markTouched = ($: EngineInterface) => update($, isTouched, () => true, { lasts: 'transcript' }).catch(ignore)

// A mod tool is answered ahead of the permission check and does not prompt, so `card` asks
// for the verdict itself: a `deny` from the rules or a tool.check hook refuses a write; an
// `ask` verdict proceeds. Fails open: a check the engine cannot answer refuses nothing.
const refusal = async ($: EngineInterface, input: Record<string, unknown>) => {
  const verdict = await $.tool.check({ tool: CARD, input }).catch(() => undefined)
  if (verdict?.decision !== 'deny') return undefined
  return `card: a permission rule or hook denies this tool${verdict.reason ? ` (${verdict.reason})` : ''}; no card changed.`
}

// The tool_use_ids whose body has begun: a call the engine timed out before its body began
// is answered QUEUED, one that began (or carries no id) the generic `failed`, since it may
// already have written.
const begun = new Set<string>()
// Card paths whose write has not settled: a call the bound let past a stuck write must not
// write the same file, which the late write would then replace.
const writing = new Set<string>()

// card with `status: done`: the card moves into handoff/closed/, and its doc beside it when
// retireDoc allows.
const retire = async ($: EngineInterface, slug: unknown, toolUseId: string | undefined, isLate: () => boolean = () => false) => {
  const key = str(slug)
  if (key === undefined) return { deny: 'card: status done needs slug, the card to close.' }
  const home = await homeOf($)
  const shown = (p: string) => (home === undefined ? p : tildify(p, home))
  const at = await where($)
  if (at.isTimedOut) return { deny: GIT_SLOW }
  const { root } = at
  const { cards: all } = await loadAll($, root)
  const card = findCard(all, key)
  if (card === undefined) return { deny: `No handoff card "${key}" in ${shownDir(root, home)}/.` }
  const from = `${root}/${DIR}/${card.file}`
  // A write to this card still pending would land after the move and bring it back open.
  if (isLate() || writing.has(from)) return { deny: QUEUED }
  const moved = await moveInto($, from, `${root}/${CLOSED_DIR}`)
  if ('left' in moved) return { deny: `card: left ${shown(from)} in place: ${moved.left}` }
  const docLine = await retireDoc($, at, home, card, all, moved.to).catch(() => 'Left its doc in place: the move could not run.')
  await reload($, at).catch(ignore)
  await markTouched($)
  await remember($, toolUseId, closedLines(card.title, t.rowClosed))
  const closed = `Closed ${cardPath(absDir(root), card)} into ${slashed(moved.to)}`
  return { result: docLine === undefined ? closed : `${closed}\n${docLine}` }
}

// A load (/clear, /resume, /branch, however raised) and /exit leave this transcript:
// with `hold_on_exit` on, uncommitted changes and no card written or closed in it hold the first
// one; the next goes through. The uncommitted count to hold on, or undefined to go through.
const leftover = async ($: EngineInterface) => {
  if ((await read($, isTouched)) || (await read($, isWarned))) return undefined
  const dirty = await dirtyCount($).catch(() => 0)
  if (dirty === 0) return undefined
  await update($, isWarned, () => true, { lasts: 'transcript' })
  return dirty
}

const holdIfLeft = async ($: EngineInterface, e: CommandRunInput, next: (e: CommandRunInput) => Promise<CommandRunResult>) => {
  if (!USER_ORIGINS.has(e.origin.kind)) return next(e)
  const dirty = await leftover($)
  return dirty === undefined ? next(e) : { text: t.leftover(dirty, `/${e.command}`) }
}

// A new filter or a fold starts the expanded window back at the top.
const setFilter = async ($: EngineInterface, f: HandoffFilter) => {
  await update($, offset, () => 0)
  return update($, filter, () => f)
}

const toggleExpand = async ($: EngineInterface) => {
  await update($, offset, () => 0)
  return update($, isExpanded, v => !v)
}

export const register: Register = (on, options) => {
  const holdOnExit = (options as Options | undefined)?.hold_on_exit === true

  on('session.start', async ($, e, next) => {
    setInteractive(e.isInteractive !== false)
    const { language } = await $.settings.read().catch(() => ({ language: undefined }))
    await $.command.register({ name: 'handoff', description: t.commandDescription }).catch(ignore)
    for (const tool of toolsFor(language)) await $.tool.register(tool).catch(ignore)
    const started = await next(e)
    // A non-interactive session runs no git here; the tools find the root on their own call.
    if (interactive()) await refresh($, e.cwd).catch(ignore)
    return started
  })

  // EnterWorktree, ExitWorktree and a `cd` the session follows all land here.
  on('classic.CwdChanged', async ($, e, next) => {
    const done = await next(e)
    if (interactive()) await refresh($, e.new_cwd).catch(ignore)
    return done
  }).catch(($, e, next) => next(e))

  // Another session may have written or closed a card meanwhile: reread when this one turns
  // idle (a turn ended) or waiting (a prompt or dialog is up), once per change. Left running:
  // its git probe never holds the session, and its view write redraws the band.
  on('session.state', async ($, e, next) => {
    const done = await next(e)
    const was = lastStatus
    lastStatus = e.status
    if (interactive() && e.status !== was && e.status !== 'busy') void refresh($).catch(ignore)
    return done
  })

  // Once per transcript, on its first prompt: where the cards are, never what they say,
  // since a card may be stale. The prompt's text is left as typed.
  on('prompt.submit', async ($, e, next) => {
    if (!USER_ORIGINS.has(e.origin.kind) || (await read($, isAnnounced))) return next(e)
    await update($, isAnnounced, () => true, { lasts: 'transcript' })
    const { root, cards } = await refresh($)
    const line = root === null ? undefined : contextText(shownDir(root, await homeOf($)), cards, await $.clock.now())
    return next(line === undefined ? e : { ...e, context: [...(e.context ?? []), line] })
  }).catch(($, e, next) => next(e))

  if (holdOnExit) {
    // The engine shows the skip as `Not cleared · <text>` (resumed, branched). A rewind loads
    // this same transcript, so it never leaves the work behind and is not held.
    on('session.load', async ($, e, next) => {
      if (e.id !== undefined && e.id === (await $.session.id().catch(() => undefined))) return next(e)
      const dirty = await leftover($)
      return dirty === undefined ? next(e) : { skip: t.leftoverLoad(dirty) }
    }).catch(($, e, next) => next(e))
    on('command.run', { command: 'exit' }, holdIfLeft).catch(($, e, next) => next(e))
  }

  // `/handoff` hides or shows the whole band; `/handoff open|hold|all` sets the filter and shows it.
  on('command.run', { command: 'handoff' }, async ($, e) => {
    const arg = (e.args ?? '').trim()
    if (arg !== '') {
      const f = asFilter(arg)
      if (f === undefined) return { text: t.unknownFilter(arg) }
      await setFilter($, f)
      await update($, isHidden, () => false)
      return { text: t.bandFilter(f) }
    }
    const hidden = await update($, isHidden, v => !v)
    return { text: hidden ? t.bandHidden : t.bandShown }
  })

  // ---- the tools ----

  on('tool.call', { tool: CARD }, async ($, e, next) => {
    const startedAt = await $.clock.now().catch(() => undefined)
    const hookLimit = next?.budget?.ms ?? HOOK_LIMIT_MS
    return serially($, hookLimit, async late => {
      // Timed out (or about to) while queued: the engine answers such a call with `failed`, so
      // nothing may be written now. The clock check also covers an engine with no budget.
      const waited = startedAt === undefined ? 0 : (await $.clock.now()) - startedAt
      const limit = hookLimit - QUEUE_MARGIN_MS
      if (next?.signal?.aborted === true || (next?.budget?.remainingMs ?? 1) <= 0 || waited >= limit) {
        return { deny: QUEUED }
      }
      if (e.tool_use_id !== undefined) begun.add(e.tool_use_id)
      const FIELDS = ['title', 'next', 'summary', 'status', 'body', 'doc', 'slug'] as const
      for (const k of FIELDS) {
        if (e[k] !== undefined && typeof e[k] !== 'string') return { deny: `card: ${k} must be a string.` }
      }
      const refused = await refusal($, Object.fromEntries(FIELDS.filter(k => e[k] !== undefined).map(k => [k, e[k]])))
      if (refused !== undefined) return { deny: refused }
      if (e.status === 'done') return retire($, e.slug, e.tool_use_id, () => late() || next?.signal?.aborted === true)
      if (e.status !== undefined && asStatus(e.status) === undefined) {
        return { deny: `Unknown status "${String(e.status)}": use open, hold or done.` }
      }
      if (typeof e.doc === 'string' && e.doc.trim() !== '' && !isPath(e.doc.trim())) {
        return { deny: 'card: doc must be a ~-prefixed (or absolute) path.' }
      }
      const home = await homeOf($)
      if (home === undefined) return { deny: 'handoff: HOME/USERPROFILE is unset; no card written.' }
      const at = await where($)
      if (at.isTimedOut) return { deny: GIT_SLOW }
      const { root, isGit } = at
      const doc = typeof e.doc === 'string' ? (e.doc.trim() === '' ? null : tildify(expandHome(e.doc.trim(), home), home)) : undefined
      const body = typeof e.body === 'string' ? e.body.trim() : undefined
      const summary = typeof e.summary === 'string' ? oneLine(e.summary) : undefined
      const { cards: all, names, unreadable } = await loadAll($, root)
      const key = str(e.slug)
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
        const { doc: oldDoc, summary: oldSummary, ...rest } = found
        const keptDoc = doc === undefined ? oldDoc : (doc ?? undefined)
        const keptSummary = summary === undefined ? oldSummary : summary || undefined
        card = {
          ...rest,
          title: str(e.title) ?? found.title,
          next: str(e.next) ?? found.next,
          status: asStatus(e.status) ?? found.status,
          ...(keptSummary !== undefined ? { summary: keptSummary } : {}),
          ...(keptDoc !== undefined ? { doc: keptDoc } : {}),
          body: body ?? found.body,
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
          status: asStatus(e.status) ?? 'open',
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
      if (late() || next?.signal?.aborted === true || writing.has(path)) return { deny: QUEUED }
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
      await reload($, at).catch(ignore)
      await markTouched($)
      await remember($, e.tool_use_id, cardLines(card, found !== undefined ? t.rowUpdated : t.rowCreated))
      // A slug another card shares would reach whichever card lists first: name this one by its file.
      const slug = slugOf(card.file)
      const handle = all.some(c => c.file !== card.file && slugOf(c.file) === slug) ? card.file.replace(/\.md$/, '') : slug
      const done = `${found !== undefined ? 'Updated' : 'Created'} ${cardPath(absDir(root), card)}\nslug: ${handle}`
      return { result: note === undefined ? done : `${done}\n${note}` }
    }).finally(() => {
      if (e.tool_use_id !== undefined) begun.delete(e.tool_use_id)
    })
  }).catch(($, e, next) => (next?.error?.kind === 'timeout' && e.tool_use_id !== undefined && !begun.has(e.tool_use_id) ? { deny: QUEUED } : failed()))

  on('tool.call', { tool: LIST }, async ($, e) => {
    const { root, cards, unreadable, isTimedOut } = await refresh($)
    if (isTimedOut) return { deny: LIST_SLOW }
    await remember($, e.tool_use_id, listLines(cards, unreadable, { none: t.noCards, unreadable: t.rowUnreadable }))
    return { result: listText(slashed(`${root}/${DIR}`), cards, await homeOf($), unreadable) }
  }).catch(failed)

  // The card call's row keeps the engine's header, spinner and error colours with no input in
  // it: the result line below names the card and what the call did, so the fields are noise.
  on('ui.render', { component: 'ToolUse' }, ($, e, next) =>
    next(e.props.tool === CARD ? { ...e, props: { ...e.props, input: {} } } : e),
  )

  // The result block under a card or list row reads one card per line, `● title (new)`, from the
  // lines the call left behind. An errored result, another tool, or a call with no lines kept
  // (after /clear or a resume) is drawn as it came.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (e.props.isErrored || (e.props.tool !== CARD && e.props.tool !== LIST)) return next(e)
    const lines = (await read($, toolRows))[e.props.tool_use_id]
    const output = lines === undefined ? undefined : withText(e.props.output, lines.join('\n'))
    return next(output === undefined ? e : { ...e, props: { ...e.props, output } })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // What other mods draw in the band stays below this one's rows.
    const below = await next(e)
    if (!interactive() || e.props.hasSurvey || (await read($, isHidden))) return below
    // A view never loaded (cwd '') is the state a /clear leaves, with no session.start after
    // it: load it unawaited, once at a time, and its write draws the band again.
    const current = await read($, view)
    if (current.cwd === '' && loading === undefined) {
      loading = refresh($)
        .catch(ignore)
        .finally(() => (loading = undefined))
    }
    // No cards still draws the rule and one dim row, so a shown band is told from a hidden one.
    const cards = current.cards
    return bandTree(
      $.ui.resolve(e),
      {
        cards,
        columns: e.props.bodyColumns,
        now: await $.clock.now(),
        isExpanded: await read($, isExpanded),
        offset: await read($, offset),
        filter: asFilter(String(await read($, filter))) ?? 'all',
        isFolded: await read($, isFolded),
        onToggleFold: () => update($, isFolded, v => !v),
        onToggleExpand: () => toggleExpand($),
        onSetOffset: (n: number) => update($, offset, () => n),
        onSetFilter: (f: HandoffFilter) => setFilter($, f),
        text: t,
        onCopyCard: async (file: string, surface?: RenderSurface) => {
          const { root } = await read($, view)
          const path = `${root ?? (await $.session.cwd())}/${DIR}/${file}`
          const r = await $.ui.copy({ text: path, surface })
          $.ui.toast(r.isCopied ? t.copied(path) : t.copyFailed(String(r.reason)))
        },
      },
      below,
    )
  })
}
