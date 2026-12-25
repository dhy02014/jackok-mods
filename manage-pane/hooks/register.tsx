import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { PaneAgent, PaneBoard, PaneCall, PaneTask } from '../types'
import { cardCall, cardFailure, cardListCall, cardPointers, cardRowLines, checkCards, heldExit, heldLoad, releaseCards } from './cardCalls'
import { cardToolsFor } from './cardSpec'
import { cardsOnStart, cardsOnState, cardsShown, refreshCards } from './cardView'
import { type CheckMark, checkMarks, itemIdsOf, type OpenedCard, openedText, unfoldPlan } from './checklist'
import { agentTask, busyOwner, ended, frontmatterIn, keepLast, newAgent, RECENT_KEPT, restart, returned, runOf, targetOf, taskMarkOf, tasksDone, touch } from './agents'
import { createItems, flag, isToggleKey, newTask, type NewItem, patchOf, resolveOwners, stopTarget, updatePatches } from './input'
import { agentColor, agentRowTree, nameCells, nestOf, rowParts, rowWords } from './agentRow'
import { type AgentUse, usesOf } from './agentsTree'
import { loadsShown, queueScan, resetInstructions, scanInstructions } from './instructionScan'
import { paneView, regionAt, type ScrollTop, scrolledTop, type ShownWindow, treeRows } from './pane'
import { slashed } from './platform'
import { failedOrQueued, HOOK_LIMIT_MS, QUEUE_MARGIN_MS, taskBody } from './queue'
import { interactive, setInteractive } from './session'
import { asStored, BOARDS_KEPT, merged, MERGE_TRIES, STORE_PREFIX, type Stored, stamped, type Write } from './store'
import { EN } from './strings'
import type { AppliedMany, Patch } from './tasks'
import { applyPatches, EMPTY, listText, nextStarts, own, taskKey } from './tasks'
import { stripTree } from './taskStrip'
import { askLine, createdLines, createLines, summary, updatedLines, updatedText, withText } from './toolrow'
import { toolsFor } from './tools'
import { homeOf } from './workspace'
import { numberedTasks, workingOf } from './working'

// The session's tasks as one row under the terminal's prompt, and one pane, open at session start:
// the open handoff cards, then the instruction files the context carried with their load
// counts; /pane opens or closes it, /pane tasks hides or shows the row, /pane agents switches the subagent rows between this mod's and the engine's. Another surface has no such
// row: its pane draws the tasks on top with the subagents working them. The task tools are served here; each session's list is
// kept in `$.store` under its session id, so a resumed session picks it back up. Nothing is
// written outside the store: the CLI's tasks directory is never read or written.
// The handoff card tools (`card`, `card_list`) are served here too: what their hooks run is in
// ./cardCalls, with ./workspace, ./cardClosing and ./cardQueue under it. The instruction-file scan
// is ./instructionScan.
// The pure halves are the sibling files; every `on()` hook and the `$` helpers the task and
// pane hooks share stay in this file.

type Options = {
  open_on_start?: unknown
  hold_on_exit?: unknown
}

// From `register`'s options; the default is the manifest's.
let openOnStart = true

const t = EN

const PANE = 'manage-pane'
// Here rather than in ./tasks: a matcher's literal is read off this file's source.
const CREATE = 'mcp__manage-pane__task_create'
const UPDATE = 'mcp__manage-pane__task_update'
const LIST = 'mcp__manage-pane__task_list'
const CARD = 'mcp__manage-pane__card'
const CARD_LIST = 'mcp__manage-pane__card_list'
const AGENT = 'Agent'
// Code mode's script tool: no row of its own; the calls its script makes are.
const REPL = 'REPL'

const board = atom({ plugin: 'manage-pane', key: 'board' } as const, EMPTY, { shape: 'v2' })
const blink = atom({ plugin: 'manage-pane', key: 'blink' } as const, false)
const isDoneHidden = atom({ plugin: 'manage-pane', key: 'isDoneHidden' } as const, false)
const agents = atom({ plugin: 'manage-pane', key: 'agents' } as const, {}, { shape: 'v7' })
// Each task call's result lines, by tool_use_id, as the call left them: a redraw after later updates
// shows what that call did. The newest ROWS_KEPT calls; a session that lost them draws the engine's own.
const toolRows = atom({ plugin: 'manage-pane', key: 'toolRows' } as const, {}, { shape: 'v1' })
const ROWS_KEPT = 200
// Where each section's window starts on the terminal.
const scrollTop = atom({ plugin: 'manage-pane', key: 'scrollTop' } as const, { handoff: 0, working: 0, prompt: 0 } as ScrollTop, { shape: 'v4' })
// `/pane tasks` hides the row under the prompt, for this session.
const isStripHidden = atom({ plugin: 'manage-pane', key: 'isStripHidden' } as const, false)
const isAgentRowNative = atom({ plugin: 'manage-pane', key: 'isAgentRowNative' } as const, false)
// The section windows as last drawn on the terminal, which a wheel tick moves from; undefined
// while every section fits, or on a surface that scrolls the whole tree itself.
let shownWindow: ShownWindow | undefined
// The engine's agent counts as the pane last drew them.
let shownUses: Readonly<Record<string, AgentUse>> = {}

const ignore = () => undefined

const remember = ($: EngineInterface, id: string | undefined, lines: string[]) =>
  id === undefined
    ? undefined
    : update($, toolRows, all => Object.fromEntries(Object.entries({ ...all, [id]: lines }).slice(-ROWS_KEPT))).catch(ignore)

// ---- the blink timer: it runs only while there is something to move ----

// An in-progress task's mark blinks on its own timer, which runs only while one is in progress or a
// subagent runs: each tick's redraw moves the agents' clocks too. A workflow's agent alone starts none:
// a stopped one may raise no end, and the timer would then never stop.
const BLINK_MS = 500
let blinkTimer: { cancel: () => void } | undefined

const isLive = async ($: EngineInterface) =>
  (await read($, board)).tasks.some(t => t.status === 'in_progress') || Object.values(await read($, agents)).some(a => a.isRunning && a.isWorkflow !== true)

const stopBlink = async ($: EngineInterface) => {
  blinkTimer?.cancel()
  blinkTimer = undefined
  await update($, blink, () => false)
}

const blinkTick = async ($: EngineInterface) => {
  if (isWaiting) {
    // Nothing left to watch: the timer goes without a write, which would redraw beside the prompt.
    if (!(await isLive($))) {
      blinkTimer?.cancel()
      blinkTimer = undefined
    }
    return
  }
  if (await isLive($)) await update($, blink, v => !v)
  else await stopBlink($)
}

// While the session waits on the person (a permission prompt, a question) the mark rests lit:
// a tick then redraws nothing beside the prompt.
let isWaiting = false

const syncBlink = async ($: EngineInterface) => {
  const live = await isLive($)
  const isMoving = live && interactive()
  if (isWaiting) await update($, blink, () => live)
  if (isMoving && blinkTimer === undefined) {
    // Kept before anything is awaited: spawns side by side must not each start one.
    blinkTimer = $.clock.every(BLINK_MS, () => void blinkTick($).catch(ignore))
    await update($, blink, () => true)
  } else if (!isMoving && (blinkTimer !== undefined || (await read($, blink)) !== live)) {
    blinkTimer?.cancel()
    blinkTimer = undefined
    await update($, blink, () => live)
  }
}

// ---- the pane ----

// A docked pane runs floor to ceiling (no height request exists) and the band above the
// prompt lays out in the transcript column beside it, so the dock asks for a narrow width
// to leave the band room. A width the person dragged still wins.
const DOCK_COLUMNS = 44

// Focus is asked only when the person opened it (Ctrl+Q, /pane), never for an open the mod raised itself.
const openPane = ($: EngineInterface, focus = false) =>
  $.ui.open({ id: PANE, title: t.title, columns: DOCK_COLUMNS, ...(focus ? { focus: true as const } : {}) })

const closePane = ($: EngineInterface) => $.ui.close({ id: PANE })

const isOpen = async ($: EngineInterface) => (await $.ui.panes()).some(p => p.id === PANE)

// Whether some surface draws the tasks in the pane: any but the terminal, which has them under its prompt.
const hasTaskPane = async ($: EngineInterface) => (await $.session.surfaces()).some(x => x !== 'terminal')

// Hides or shows the row of tasks under the prompt; returns what /pane tasks says.
const toggleStrip = async ($: EngineInterface) => ((await update($, isStripHidden, v => !v)) ? t.stripHidden : t.stripShown)
const toggleAgentRows = async ($: EngineInterface) => ((await update($, isAgentRowNative, v => !v)) ? t.agentRowsNative : t.agentRowsShown)

// Opens the pane, or closes it when open; returns what /pane says.
const togglePane = async ($: EngineInterface) => {
  if (await isOpen($)) {
    await closePane($)
    return t.paneClosed
  }
  const opened = await openPane($, true)
  return opened.isPlaced ? t.paneOpened : t.paneWaits(String(opened.reason))
}

// Ctrl+Q from the prompt opens the pane, or moves the keys into it when open; from the focused
// pane it closes it. Taken at once and run on the clock: a key hook has 50 ms in all.
const focusOrOpen = ($: EngineInterface) => openPane($, true)
const onKey = ($: EngineInterface, e: Parameters<typeof isToggleKey>[0], next: () => Promise<object>, inPane = false) => {
  if (!isToggleKey(e)) return next()
  const work = inPane ? () => closePane($) : () => focusOrOpen($)
  try {
    $.clock.after(1, () => void work().catch(ignore))
  } catch {
    void work().catch(ignore)
  }
  return {}
}

// The engine's agent counts for one draw; a list that fails gives none, and one that is slow the last
// draw's, so the pane never waits on it.
const USES_WAIT_MS = 200
const usesNow = async ($: EngineInterface): Promise<Readonly<Record<string, AgentUse>>> => {
  let timer: { cancel: () => void } | undefined
  const late = new Promise<Readonly<Record<string, AgentUse>>>(resolve => {
    try {
      timer = $.clock.after(USES_WAIT_MS, () => resolve(shownUses))
    } catch {
      // No clock: the list alone ends the wait.
    }
  })
  try {
    return await Promise.race([$.agent.list().then(usesOf), late])
  } catch {
    return {}
  } finally {
    timer?.cancel()
  }
}

// Puts an agent's conversation in the main view, or the main one back. The engine takes it only as the
// person's own input, so `$.ui.view` is called at once, never off the clock.
const viewAgent = async ($: EngineInterface, id: string | undefined) => {
  try {
    const shown = await $.ui.view(id === undefined ? {} : { agentId: id })
    if (shown.deny !== undefined) $.ui.toast(t.viewFailed(shown.deny))
  } catch (err) {
    $.ui.toast(t.viewFailed(String(err)))
  }
}

const sessionId = ($: EngineInterface) => $.session.id().catch(() => undefined)

// ---- persistence: `$.store`, one key per session; never fails a tool call ----

const storedBoard = async ($: EngineInterface, sid: string) => asStored(await $.store.get(`${STORE_PREFIX}${sid}`).catch(() => undefined))

// Drops the oldest lists past `keep`; `current`'s is never one of them.
const prune = async ($: EngineInterface, keep: number, current: string | undefined) => {
  const keys = (await $.store.keys()).filter(k => k.startsWith(STORE_PREFIX))
  if (keys.length <= keep) return
  const kept = current === undefined ? undefined : `${STORE_PREFIX}${current}`
  const aged: { key: string; at: number }[] = []
  for (const key of keys) {
    if (key === kept) continue
    const at = Number(((await $.store.get(key).catch(() => undefined)) as Partial<Stored> | undefined)?.at ?? 0)
    aged.push({ key, at: Number.isFinite(at) ? at : 0 })
  }
  aged.sort((a, b) => a.at - b.at)
  for (const { key } of aged.slice(0, keys.length - keep)) await $.store.delete(key).catch(ignore)
}

// ---- the config directory ----

// The CLI's config directory: CLAUDE_CONFIG_DIR when set, else <home>/.claude.
const configRoot = async ($: EngineInterface) => {
  const dir = await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)
  if (dir !== undefined && dir !== '') return slashed(dir)
  const home = await homeOf($)
  return home === undefined ? undefined : `${home}/.claude`
}

const writeMerged = async ($: EngineInterface, sid: string, b: PaneBoard, o: Write) => {
  const key = `${STORE_PREFIX}${sid}`
  let m = merged(b, undefined, o)
  for (let i = 0; i < MERGE_TRIES; i++) {
    const got = await $.store.get(key, { isVersioned: true }).catch(() => undefined)
    if (got === undefined) break
    m = merged(b, asStored(got.value), o)
    const r = await $.store.set(key, stamped(m), { ifVersion: got.version }).catch(() => undefined)
    if (r === undefined) return { m, isSaved: false }
    if (r.isSet) return { m, isSaved: true }
  }
  // No versioned read (it writes, so a full store refuses it) or a race lost every time: a plain merge and write.
  m = merged(b, await storedBoard($, sid), o)
  return { m, isSaved: await $.store.set(key, stamped(m)).then(() => true, () => false) }
}

// One bar line, replaced rather than stacked when the store refuses again; a -p run shows nothing.
const STORE_TOAST = 'store-full'
const tellStore = ($: EngineInterface, text: string) => {
  if (!interactive()) return
  try {
    $.ui.toast(text, { key: STORE_TOAST, place: 'bar' })
  } catch {
    // No toast on this surface.
  }
}

// The board as written, merged with the store's copy and saved whole. Returns the board as saved.
const persist = async ($: EngineInterface, b: PaneBoard, o: Write): Promise<PaneBoard> => {
  const sid = b.sessionId
  if (sid === null) return b
  let w = await writeMerged($, sid, b, o)
  // The store is capped: a refused write makes room by dropping older sessions' lists, then tries once more.
  if (!w.isSaved) {
    await prune($, Math.floor(BOARDS_KEPT / 2), sid).catch(ignore)
    w = await writeMerged($, sid, b, o)
    tellStore($, w.isSaved ? t.storePruned : t.storeFull)
  }
  const saved = w.m.board
  return update($, board, cur => (cur.sessionId === sid ? saved : cur))
}

// A task that goes in progress is brought into view on the surfaces whose pane draws the tasks (any
// but the terminal): each scrolls the whole tree itself, so it is asked, after the redraw.
const follow = ($: EngineInterface, id: string | undefined) => {
  if (id === undefined || !interactive()) return
  void $.session
    .surfaces()
    .then(all => {
      if (all.some(x => x !== 'terminal')) $.clock.after(1, () => void $.ui.scroll({ to: { key: taskKey(id) }, in: PANE }).catch(ignore))
    })
    .catch(ignore)
}

// The session's list from the store when the board holds another session's (or none): a
// fresh hooks worker, a /resume, a new id after /clear (which finds nothing and starts at 1).
const restore = async ($: EngineInterface) => {
  const sid = await sessionId($)
  if (sid === undefined) return
  if ((await read($, board)).sessionId === sid) return
  const stored = await storedBoard($, sid)
  await update($, board, (b: PaneBoard) => (b.sessionId === sid ? b : { sessionId: sid, lastId: stored?.lastId ?? 0, tasks: stored?.tasks ?? [] }))
}

// Task calls and claims run one at a time: calls a script fires side by side would each
// persist a board read before the other's write and put it back over it. The queue waits on
// one run for at most its hook's limit (the calling hook's own `next.budget.ms`, else HOOK_LIMIT_MS),
// so a run that never settles cannot hold every later call.
// The limit counts from when a run's turn comes, so a slow run that is not stuck keeps the queue
// for its full limit and never overlaps the next one.
let taskQueue: Promise<unknown> = Promise.resolve()
const serial = <T,>($: EngineInterface, body: () => Promise<T>, limitMs = HOOK_LIMIT_MS): Promise<T> => {
  let timer: { cancel: () => void } | undefined
  let release: () => void = ignore
  const stalled = new Promise<void>(resolve => (release = resolve))
  const run = taskQueue.then(() => {
    // No clock, or a non-interactive session: the queue waits on the run alone.
    if (interactive()) {
      try {
        timer = $.clock.after(limitMs, release)
      } catch {
        // No clock.
      }
    }
    return body()
  })
  const settled = run.then(
    () => timer?.cancel(),
    () => timer?.cancel(),
  )
  taskQueue = Promise.race([settled, stalled]).catch(ignore)
  // A -p or SDK exit waits for the run's store write (the engine caps the wait); an interactive quit never waits.
  if (!interactive()) {
    try {
      $.session.waitUntil(settled, { label: 'task list write' })
    } catch {
      // An engine with no waitUntil: the exit goes as before.
    }
  }
  return run
}

// ---- a card task's checkbox ----

const statusById = (tasks: readonly PaneTask[]) => new Map(tasks.map(x => [x.id, x.status]))

// The boxes the task writes of a queue turn left to check, mark in progress or clear. They are written after that
// turn ends, never inside it: a card call holding the card queue may be waiting on the task queue.
let marksDue: CheckMark[] = []
// A card write that never settles holds a task call's answer no longer than this.
const MARK_WAIT_MS = 2000

// When a hook's own time began, for `flushMarks`; undefined with no clock.
const startOf = ($: EngineInterface) => $.clock.now().catch(() => undefined)

// Writes the boxes due and those of `extra`; returns the ones written before the wait ended.
// `startedAt` is when the calling hook's own time began: what it has spent since, its wait in
// the task queue included, comes off the wait.
const flushMarks = async ($: EngineInterface, limitMs = HOOK_LIMIT_MS, startedAt?: number, extra: readonly CheckMark[] = []): Promise<readonly CheckMark[]> => {
  const marks = [...marksDue, ...extra]
  marksDue = []
  if (marks.length === 0) return []
  const work = checkCards($, marks, limitMs).then(
    r => r.written,
    () => [],
  )
  // A non-interactive session starts no timer: the write is handed to the exit, which waits on
  // it (the engine caps that wait), and the call is answered now.
  if (!interactive()) {
    try {
      $.session.waitUntil(work, { label: 'card checkbox write' })
    } catch {
      // An engine with no waitUntil: the write runs on unwaited.
    }
    return []
  }
  const spent = startedAt === undefined ? 0 : await $.clock.now().then(now => now - startedAt, () => 0)
  let timer: { cancel: () => void } | undefined
  const waited = new Promise<readonly CheckMark[]>(resolve => {
    try {
      // Under what is left of the hook's own limit: a call whose list is written is never answered as timed out.
      timer = $.clock.after(Math.max(0, Math.min(MARK_WAIT_MS, limitMs - QUEUE_MARGIN_MS - spent)), () => resolve([]))
    } catch {
      // No clock: the write alone ends the wait.
    }
  })
  const written = await Promise.race([work, waited])
  timer?.cancel()
  return written
}

const thenMarks = <T,>($: EngineInterface, run: Promise<T>, limitMs?: number, startedAt?: number): Promise<T> => run.finally(() => flushMarks($, limitMs, startedAt))

// ---- a subagent's task: made at its spawn, completed at its report, reopened at its resume ----

// An agent spawned with a name, by that name: SendMessage addresses it so.
const idByName = new Map<string, string>()

// New tasks numbered past every id the session minted, in one board write; `owner` goes on each.
// Callers hold the task queue (`serial`), so side-by-side creates and spawns each get their own ids.
const addTasks = async ($: EngineInterface, items: readonly NewItem[], owner?: string) => {
  await restore($).catch(ignore)
  const sid = await sessionId($)
  // Another process of the same session may have minted ids since this one loaded.
  const stored = (sid === undefined ? undefined : await storedBoard($, sid))?.lastId ?? 0
  const seen = { wasIdle: false }
  const local = await update($, board, b => {
    const cur = own(b, sid)
    const first = Math.max(cur.lastId, stored, ...cur.tasks.map(x => Number(x.id))) + 1
    const made = items.map((it, i) => ({ ...newTask(first + i, it.subject, it.fields), ...(owner !== undefined ? { owner } : {}), ...(it.card !== undefined ? { card: it.card } : {}) }))
    seen.wasIdle = cur.tasks.every(x => x.status === 'completed')
    return { sessionId: cur.sessionId, lastId: first + items.length - 1, tasks: [...cur.tasks, ...made] }
  })
  const made = local.tasks.slice(-items.length)
  await persist($, local, { write: made })
  // The first task of a list reopens the pane; one the person closed mid-list stays
  // closed until the next list. /pane toggles it any time.
  if (seen.wasIdle && interactive() && (await hasTaskPane($).catch(() => false))) await openPane($).catch(ignore)
  await syncBlink($).catch(ignore)
  follow($, made.filter(x => x.status === 'in_progress').at(-1)?.id)
  return made
}

// The patches `plan` picks from the session's list, applied in one board write and stored.
const patchList = async ($: EngineInterface, plan: (tasks: readonly PaneTask[]) => Patch[]) => {
  await restore($).catch(ignore)
  const sid = await sessionId($)
  let applied: AppliedMany = { error: 'unchanged' }
  let before = statusById([])
  const local = await update($, board, b => {
    const cur = own(b, sid)
    before = statusById(cur.tasks)
    const patches = plan(cur.tasks)
    applied = patches.length === 0 ? { error: 'unchanged' } : applyPatches(cur.tasks, patches)
    return applied.error !== undefined ? b : { ...cur, tasks: applied.tasks }
  })
  const done = applied as AppliedMany
  if (done.error !== undefined || done.touched.length === 0) return []
  const changed = local.tasks.filter(x => done.touched.includes(x.id))
  await persist($, local, { write: changed })
  marksDue.push(...checkMarks(before, changed))
  await syncBlink($).catch(ignore)
  return done.touched
}

// A run that ended `completed` completes every open task its agent owns, its run frozen on each.
// A failed or stopped run reports too and leaves them open. A task another agent still works
// waits for that agent's report (`tasksDone`).
// Called after its hook's `next`, whose time is not the hook's own: the box wait counts from here.
const finish = async ($: EngineInterface, agentId: string, limitMs?: number) => {
  const startedAt = await startOf($)
  return thenMarks($, serial($, async () => {
    const team = await read($, agents)
    const now = await $.clock.now().catch(() => Date.now())
    const frozen = (owner: string) => (team[owner] !== undefined ? runOf(team[owner], now) : undefined)
    return patchList($, tasks => tasksDone(tasks, team, agentId).map(x => ({ ...patchOf(x.id, { status: 'completed' }), runOf: frozen })))
  }, limitMs), limitMs, startedAt)
}

// A resumed agent's newest task goes back in progress if it was completed (which thaws its frozen
// run); the run's report completes it again.
const reopen = async ($: EngineInterface, agentId: string, limitMs?: number) => {
  const startedAt = await startOf($)
  return thenMarks($, serial($, async () => {
    const touched = await patchList($, tasks => {
      const last = tasks.filter(x => x.owner === agentId).sort((x, y) => Number(x.id) - Number(y.id)).at(-1)
      return last?.status === 'completed' ? [patchOf(last.id, { status: 'in_progress' })] : []
    })
    follow($, touched[0])
  }, limitMs), limitMs, startedAt)
}

// An opened card's unchecked items as tasks, one per item that has none yet, in a turn of the
// task queue; returns what the model reads.
// A completed task whose box still reads unchecked (its write was refused or gave up, or a person
// cleared it) is checked now, and the answer counts the boxes that write changed.
const unfold = async ($: EngineInterface, card: OpenedCard, limitMs?: number, startedAt?: number) => {
  const repairs: CheckMark[] = []
  let written: readonly CheckMark[] = []
  let opened: { made: readonly PaneTask[]; plan: ReturnType<typeof unfoldPlan> }
  try {
    opened = await serial($, async () => {
      await restore($).catch(ignore)
      const tasks = own(await read($, board), await sessionId($)).tasks
      const unchecked = new Set(card.items.flatMap(x => (x.isChecked || x.id === undefined ? [] : [x.id])))
      repairs.push(...tasks.flatMap(x => (x.card?.path === card.path && x.status === 'completed' && unchecked.has(x.card.item) ? [{ path: card.path, item: x.card.item, box: 'x' as const }] : [])))
      const plan = unfoldPlan(tasks, card)
      const made = plan.add.length === 0 ? [] : await addTasks($, plan.add)
      // The task the open started reads `~` in its box, as a task_update would have set it.
      marksDue.push(...checkMarks(statusById([]), made))
      return { made, plan }
    }, limitMs)
  } finally {
    written = await flushMarks($, limitMs, startedAt, repairs)
  }
  return openedText(card, opened.made, opened.plan, repairs.filter(m => written.includes(m)).length)
}

// ---- subagents' definitions ----

// Run-scoped: a reload re-reads the definitions, which is what an edited agent
// file wants. Keyed by cwd too, since project definitions differ per worktree.
type AgentDef = { isWorktree: boolean; color?: string }
const defByType = new Map<string, AgentDef>()

// The isolation and the colour an agent type's definition pins (frontmatter), project definitions over
// user ones. Reads flat `<type>.md` files only: a plugin, nested, `--agents` or managed
// definition reads as not isolated and of no colour. Effort is never read here: the definition's is only
// one input of the effective level (see the `turn.step` hook).
const agentDef = async ($: EngineInterface, type: string): Promise<AgentDef> => {
  const cwd = await $.session.cwd()
  const key = `${cwd}\0${type}`
  const known = defByType.get(key)
  if (known !== undefined) return known
  let found: AgentDef = { isWorktree: false }
  if (/^[A-Za-z0-9_-]+$/.test(type)) {
    const root = await configRoot($)
    for (const dir of [`${slashed(cwd)}/.claude/agents`, ...(root !== undefined ? [`${root}/agents`] : [])]) {
      const path = `${dir}/${type}.md`
      if (!(await $.fs.exists(path))) continue
      const file = await $.fs.read(path).catch(() => undefined)
      if (file === undefined) continue
      const color = frontmatterIn(file, 'color')
      found = { isWorktree: frontmatterIn(file, 'isolation') === 'worktree', ...(color === undefined ? {} : { color }) }
      break
    }
  }
  defByType.set(key, found)
  return found
}

// The first agent to run opens the Working section anew, from its top.
const topWorking = async ($: EngineInterface, id: string) => {
  const others = Object.fromEntries(Object.entries(await read($, agents)).filter(([k]) => k !== id))
  if (workingOf([], others).length === 0) await update($, scrollTop, cur => ({ ...cur, working: 0 }))
}

// The agents with a row, listed once for each set of rows: every running row draws at each blink.
let rowsKey: string | undefined
let rowsList: ReturnType<EngineInterface['agent']['list']> | undefined
const rowAgents = async ($: EngineInterface, rowIds: readonly string[]) => {
  const key = rowIds.join('\0')
  if (rowsList === undefined || key !== rowsKey) {
    rowsKey = key
    rowsList = $.agent.list()
  }
  const asked = rowsList
  const list = await asked.catch(() => undefined)
  // A list that failed or lacks a row is asked again at the next draw.
  if ((list === undefined || rowIds.some(id => !list.some(x => x.id === id))) && rowsList === asked) rowsList = undefined
  return list ?? []
}

// A tracked agent's model and effort as its latest request had them; written only on a change,
// since every request of every subagent passes here.
// A model left out keeps the one drawn.
const noteRun = async ($: EngineInterface, id: string, run: { model?: string; effort: string | undefined }) => {
  const a = (await read($, agents))[id]
  if (a === undefined) return
  const model = run.model ?? a.model
  if (a.model === model && a.effort === run.effort) return
  await update($, agents, all => touch(all, id, x => ({ ...x, model, effort: run.effort })))
}

// The tracked subagent each running call is from, by tool_use_id, so an ask above its
// permission prompt can name the agent's task. A main-loop call names none: no task is its.
const callAgent = new Map<string, string>()

// Agent calls asking `isolation: 'worktree'`, by tool_use_id, which `agent.spawn` carries
// as the call it belongs to; the spawn input itself names no isolation.
const isolatedCalls = new Set<string>()

// The task a spawn's `#N` names gets the agent as owner and goes in progress, the same
// write a task_update would make. A missing or completed task is left alone: a stale
// number must not reopen finished work, and a task another running agent works stays its.
// True when the task is open, claimed or not: the agent is drawn under it either way.
// The claimed task's box in its card reads in progress once the queue turn ends.
const claim = async ($: EngineInterface, taskId: string, agentId: string, limitMs?: number) => {
  const startedAt = await startOf($)
  return thenMarks($, serial($, () => claimNow($, taskId, agentId), limitMs), limitMs, startedAt)
}

const claimNow = async ($: EngineInterface, taskId: string, agentId: string) => {
  await restore($).catch(ignore)
  const sid = await sessionId($)
  const all = await read($, agents)
  let applied: AppliedMany = { error: 'unclaimed' }
  let isTaskOpen = false
  let before = statusById([])
  await update($, board, b => {
    const cur = own(b, sid)
    before = statusById(cur.tasks)
    const x = cur.tasks.find(y => y.id === taskId)
    if (x === undefined || x.status === 'completed') return b
    isTaskOpen = true
    if (busyOwner(x, all, agentId) !== undefined) return b
    applied = applyPatches(cur.tasks, [patchOf(taskId, { owner: agentId, status: 'in_progress' })])
    return applied.error !== undefined ? b : { ...cur, tasks: applied.tasks }
  })
  const done = applied as AppliedMany
  if (done.error !== undefined || done.touched.length === 0) return isTaskOpen
  const written = own(await read($, board), sid)
  const changed = written.tasks.filter(x => done.touched.includes(x.id))
  await persist($, written, { write: changed })
  marksDue.push(...checkMarks(before, changed))
  await syncBlink($).catch(ignore)
  follow($, taskId)
  return isTaskOpen
}

export const register: Register = (on, options) => {
  const o = (options ?? {}) as Options
  openOnStart = flag(o.open_on_start, true)
  const holdOnExit = o.hold_on_exit === true
  setInteractive(true)
  isWaiting = false
  shownUses = {}

  on('session.start', async ($, e, next) => {
    setInteractive(e.isInteractive !== false)
    await $.command.register({ name: 'pane', description: t.commandDescription, argumentHint: '[tasks|agents]' }).catch(ignore)
    const { language } = (await $.settings.read().catch(() => undefined)) ?? {}
    for (const tool of toolsFor({ language })) await $.tool.register(tool).catch(ignore)
    for (const tool of cardToolsFor(language)) await $.tool.register(tool).catch(ignore)
    await restore($).catch(ignore)
    // A reload starts with no timer: an in-progress task left in the state blinks again.
    blinkTimer = undefined
    await syncBlink($).catch(ignore)
    const started = await next(e)
    // Off the start's path (on the clock where timers may run); never the current session's list.
    const sid = await sessionId($)
    if (interactive()) $.clock.after(1, () => void prune($, BOARDS_KEPT, sid).catch(ignore))
    else void prune($, BOARDS_KEPT, sid).catch(ignore)
    await scanInstructions($).catch(ignore)
    if (openOnStart && interactive()) await openPane($).catch(ignore)
    // A non-interactive session runs no git here; the card tools find the root on their own call.
    // Left running: the git probe must not hold the start.
    void cardsOnStart($, e.cwd).catch(ignore)
    return started
  })

  // A /clear starts a new conversation: no tasks, its agents are not this one's, and
  // its instruction files are loaded afresh. Every end first hands back the cards this session
  // made active, read off its board before the reset below and under its id before the swap.
  on('session.end', async ($, e, next) => {
    try {
      // The event names the ending session; $.session.id() may already answer the next one.
      const given = (e as { sessionId?: unknown }).sessionId
      const sid = typeof given === 'string' && given !== '' ? given : await sessionId($)
      if (sid !== undefined) {
        const paths = own(await read($, board), sid).tasks.flatMap(x => (x.card === undefined ? [] : [x.card.path]))
        // The pane's view outlives a reload and names active cards no task is left for.
        const shown = (await cardsShown($)).flatMap(c => (c.status === 'active' ? [c.path] : []))
        const work = releaseCards($, sid, [...paths, ...shown]).catch(ignore)
        // A non-interactive session has no queue timer: a hung card write would hold the end, so
        // the release goes to the exit's capped wait, as the box writes do.
        // An interactive end waits for it only so long: a hung card write must not hold the end.
        if (interactive()) {
          let timer: { cancel: () => void } | undefined
          const stalled = new Promise<void>(resolve => {
            try {
              timer = $.clock.after(MARK_WAIT_MS, () => resolve())
            } catch {
              // No clock: the release alone ends the wait.
            }
          })
          await Promise.race([work, stalled])
          timer?.cancel()
        } else {
          try {
            $.session.waitUntil(work, { label: 'card release' })
          } catch {
            // An engine with no waitUntil: the release runs on unwaited.
          }
        }
      }
    } catch {
      // The end goes on whatever the release met.
    }
    const done = await next(e)
    if (e.reason === 'resume' || e.reason === 'clear') idByName.clear()
    if (e.reason === 'resume' || e.reason === 'clear') await update($, scrollTop, () => ({ handoff: 0, working: 0, prompt: 0 }))
    if (e.reason === 'resume') {
      await update($, board, () => EMPTY)
      await stopBlink($)
      await update($, agents, () => ({}))
    }
    if (e.reason === 'clear') {
      await update($, board, () => EMPTY)
      await stopBlink($)
      await update($, agents, () => ({}))
      await resetInstructions($)
    }
    return done
  })

  // ---- instruction files: recounted after each main-thread turn and main-loop tool call ----

  on('session.measure', async ($, e, next) => {
    const out = await next(e)
    await scanInstructions($).catch(ignore)
    return out
  })

  on('command.run', { command: 'pane' }, async ($, e) => {
    const arg = (e.args ?? '').trim()
    return { text: await (arg === 'tasks' ? toggleStrip($) : arg === 'agents' ? toggleAgentRows($) : togglePane($)) }
  })

  // Ctrl+Q does what /pane does, from the prompt (whose keys carry no plugin, hence `*`) or from the focused pane.
  on('ui.key', { plugin: '*', component: 'Prompt' }, ($, e, next) => onKey($, e, () => next(e)))
  on('ui.key', { component: 'Pane', requestId: PANE }, ($, e, next) => onKey($, e, () => next(e), true))

  on('session.state', async ($, e, next) => {
    const out = await next(e)
    isWaiting = e.status === 'waiting'
    await syncBlink($).catch(ignore)
    cardsOnState($, e.status)
    return out
  })

  // EnterWorktree, ExitWorktree and a `cd` the session follows all land here.
  on('classic.CwdChanged', async ($, e, next) => {
    const done = await next(e)
    void refreshCards($, e.new_cwd).catch(ignore)
    return done
  }).catch(($, e, next) => next(e))

  // A /resume, /clear, /branch or rewind swaps the conversation once this hook passes it on: the
  // queued task calls write their list under the old session id first. With `hold_on_exit` on, a
  // load that would leave uncommitted work with no handoff card is skipped once instead; the
  // engine shows the skip as `Not cleared · <text>` (resumed, branched).
  on('session.load', async ($, e, next) => {
    const held = holdOnExit ? await heldLoad($, e.id).catch(() => undefined) : undefined
    if (held !== undefined) return { skip: held }
    await serial($, async () => undefined, next?.budget?.ms).catch(ignore)
    return next(e)
  })

  // ---- subagents ----

  // A resume keeps its row; `session.send` and the agent's next call restart it. Its task
  // reopens here, and again harmlessly at the send or the call, whichever the engine shows.
  on('agent.spawn', async ($, e, next) => {
    if (e.resume) {
      const resumed = await next(e)
      if (resumed.deny === undefined) {
        const id = e.resume.agentId
        await update($, agents, all => touch(all, id, ({ outcome: _outcome, ...a }) => a))
        await reopen($, id, next?.budget?.ms).catch(ignore)
      }
      return resumed
    }
    const ran = await next(e)
    if (ran.deny === undefined && ran.agentId !== undefined) {
      const id = ran.agentId
      if (typeof e.name === 'string' && e.name !== '') idByName.set(e.name, id)
      const startedAt = await $.clock.now()
      // The model it starts on, resolved; $.agent.list() does not carry it. Its effort is
      // unknown until its first request (`turn.step`), so none is drawn before.
      const model = ran.model ?? ''
      const def = await agentDef($, e.subagentType).catch((): AgentDef => ({ isWorktree: false }))
      // The call's `cwd` (relative to the session's) or the session's. An isolated agent's
      // worktree path is on no event while it runs, so it shows as `worktree`.
      const isWorktree = isolatedCalls.delete(e.tool_use_id) || def.isWorktree
      const fresh = { ...newAgent(e, { model, isWorktree, cwd: await $.session.cwd(), startedAt }), ...(e.workflow !== undefined ? { isWorkflow: true as const } : {}) }
      await topWorking($, id)
      await update($, agents, all => keepLast({ ...all, [id]: fresh }))
      await syncBlink($).catch(ignore)
      const { taskId } = taskMarkOf(e.description)
      // A workflow's agent() or a teammate raises no `agent.report`, so a task it owned would never
      // close: it neither claims nor gets one, and a `#N` only draws it under an open task N.
      const isReporting = e.workflow === undefined && e.isTeammate !== true
      if (taskId !== undefined && !isReporting) {
        const isOpen = await serial($, async () => {
          await restore($).catch(ignore)
          return own(await read($, board), await sessionId($)).tasks.some(x => x.id === taskId && x.status !== 'completed')
        }, next?.budget?.ms).catch(() => false)
        if (isOpen) await update($, agents, all => touch(all, id, a => ({ ...a, taskId })))
      } else if (taskId !== undefined && (await claim($, taskId, id, next?.budget?.ms).catch(() => false))) {
        await update($, agents, all => touch(all, id, a => ({ ...a, taskId })))
      } else if (taskId === undefined && isReporting) {
        // No mark: the agent gets a task of its own, in progress, with no model call.
        const subject = e.description.trim() || e.subagentType
        const made = await serial($, () => addTasks($, [{ subject, fields: { status: 'in_progress' } }], id), next?.budget?.ms).catch((): PaneTask[] => [])
        const mine = made[0]?.id
        if (mine !== undefined) await update($, agents, all => touch(all, id, a => ({ ...a, taskId: mine })))
      }
    }
    return ran
  })

  // A subagent's effort as its request carries it at this hook's place in the chain: the
  // engine's effective level (env override, per-call `effort`, definition, session, model
  // support and caps applied), absent on a model without effort; a turn.step hook below this
  // one may still change it. A definition file would miss the per-call value, plugin and
  // `--agents` definitions, and the caps. The model is the one the result says answered.
  on('turn.step', async function* ($, e, next) {
    const id = e.agentId
    if (id === undefined) return yield* next(e)
    const effort = typeof e.effort === 'string' ? e.effort : undefined
    await noteRun($, id, { effort }).catch(ignore)
    const res = yield* next(e)
    const answered = (res.usage as { model?: unknown } | null | undefined)?.model
    // `<synthetic>` and the like name a placeholder message, not a model.
    if (typeof answered === 'string' && answered !== '' && !answered.startsWith('<')) {
      await noteRun($, id, { model: answered, effort }).catch(ignore)
    }
    return res
  })

  // Registered before the task tools' hooks, so it is outer: a subagent's task_create is
  // its current call too.
  on('tool.call', async ($, e, next) => {
    const agentId = e.agentId
    // The spawn runs inside the Agent call, so its isolation is noted on the way down; a
    // call that never spawns (refused later) leaves its id here, consumed by no one.
    if (e.tool === AGENT && e.isolation === 'worktree' && e.tool_use_id !== undefined) isolatedCalls.add(e.tool_use_id)
    if (agentId === undefined && e.tool === AGENT) {
      const ran = await next(e)
      // A foreground hand-back, for a run whose `agent.report` never came (hooks off): one that
      // came, failed or stopped included, already decided. A background launch (`async_launched`)
      // completes at its report alone.
      const r = ran.result as { status?: unknown; agentId?: unknown } | undefined
      if (ran.deny === undefined && r?.status === 'completed' && typeof r.agentId === 'string') {
        const id = r.agentId
        if ((await read($, agents))[id]?.outcome === undefined) await finish($, id, next?.budget?.ms).catch(ignore)
      }
      return ran
    }
    if (agentId === undefined && e.tool === 'TaskStop') {
      // A stop that went through ends the agent's run here too, for a run whose report never
      // comes (hooks off): the pane would draw it running for good.
      const ran = await next(e)
      const target = stopTarget(e)
      const id = target === undefined ? undefined : (idByName.get(target) ?? target)
      if (ran.deny === undefined && id !== undefined && (await read($, agents))[id]?.isRunning === true) {
        const endedAt = await $.clock.now().catch(() => Date.now())
        await update($, agents, all => touch(all, id, a => (a.isRunning ? { ...ended(a, endedAt), outcome: a.outcome ?? 'stopped' } : a))).catch(ignore)
      }
      return ran
    }
    if (agentId === undefined) {
      // A rule a read pulled in rides the next request: a scan after a call keeps the list near
      // live and banks close to an auto-compaction mid-turn.
      const ran = await next(e)
      await queueScan($).catch(ignore)
      return ran
    }
    // Only subagents' calls, and only agents this load saw spawn. A REPL script is no row of
    // its own (its input names no target); the calls it makes are.
    if (e.tool === REPL || (await read($, agents))[agentId] === undefined) return next(e)
    const now = await $.clock.now()
    // Calls of one agent may run side by side: each is marked done by its own sequence number.
    let seq = 0
    let isResumed = false
    await update($, agents, all =>
      // A call from a finished agent is a resume the send did not show (one addressed by name).
      touch(all, agentId, prev => {
        isResumed = !prev.isRunning
        const a = prev.isRunning ? prev : restart(prev, now)
        seq = a.calls + 1
        const call: PaneCall = { seq, tool: String(e.tool), target: targetOf(e as Record<string, unknown>), isCalling: true, startedAt: now }
        return { ...a, calls: seq, recent: [call, ...a.recent.filter(c => c.isCalling)].slice(0, RECENT_KEPT) }
      }),
    )
    if (isResumed) {
      await topWorking($, agentId).catch(ignore)
      await syncBlink($).catch(ignore)
      await reopen($, agentId, next?.budget?.ms).catch(ignore)
    }
    const callId = e.tool_use_id
    if (callId !== undefined) callAgent.set(callId, agentId)
    // A call that throws has returned too: left out, it would be shown running for good.
    return await next(e).finally(async () => {
      if (callId !== undefined) callAgent.delete(callId)
      await update($, agents, all => touch(all, agentId, a => (a.recent.some(c => c.seq === seq) ? { ...a, recent: returned(a.recent, seq) } : a))).catch(ignore)
    })
  })

  // Each run that ends or is stopped reports here before its parent hears of it, foreground or
  // background (claude-code.d.ts `agent.report`); the report itself passes on as it came.
  on('agent.report', async ($, e, next) => {
    const out = await next(e)
    const outcome = e.status
    // A stopped or failed run raises no turn.complete of its own: its report ends it.
    const endedAt = outcome === 'completed' ? undefined : await $.clock.now().catch(() => Date.now())
    await update($, agents, all => touch(all, e.agentId, a => (endedAt === undefined || !a.isRunning ? { ...a, outcome } : { ...ended(a, endedAt), outcome }))).catch(ignore)
    if (outcome === 'completed') await finish($, e.agentId, next?.budget?.ms).catch(ignore)
    return out
  })

  // A message to a finished subagent resumes it from its transcript (SessionSendAddress):
  // the same id and a new run. A send may address the agent by name.
  on('session.send', async ($, e, next) => {
    const sent = await next(e)
    const id = idByName.get(e.to) ?? e.to
    if (sent.isDelivered && (await read($, agents))[id]?.isRunning === false) {
      const now = await $.clock.now()
      await update($, agents, all => touch(all, id, a => (a.isRunning ? a : restart(a, now))))
      await topWorking($, id).catch(ignore)
      await syncBlink($).catch(ignore)
      await reopen($, id, next?.budget?.ms).catch(ignore)
    }
    return sent
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const agentId = e.agentId
    if (agentId !== undefined) {
      const endedAt = await $.clock.now()
      await update($, agents, all => touch(all, agentId, a => (a.isRunning ? ended(a, endedAt) : a)))
    } else {
      // How a /resume or /branch gets its list back: it goes on under another session id with no session.start.
      await restore($).catch(ignore)
      await syncBlink($).catch(ignore)
      await scanInstructions($).catch(ignore)
    }
    return done
  })

  // ---- the task tools ----

  // A subagent's call lands in the same list: the CLI keeps one list per session too.
  // One task by the top-level fields, or several as `tasks`, numbered in order in one
  // board write: the first bad entry denies the call and nothing is created.
  on('tool.call', { tool: CREATE }, async ($, e, next) => serial($, taskBody(next, e.tool_use_id, async () => {
    const items = createItems(e)
    if ('deny' in items) return items
    const made = await addTasks($, items)
    await remember($, e.tool_use_id, createLines(made))
    // JSON, so a REPL script reads the ids it made; the transcript row shows `remember`'s lines.
    return { result: JSON.stringify({ created: made.map(x => ({ id: x.id, subject: x.subject })) }) }
  }), next?.budget?.ms)).catch(failedOrQueued)

  // One task by the top-level fields, or several as `updates`, applied in order in one
  // board write: the first bad entry denies the call and nothing changes.
  on('tool.call', { tool: UPDATE }, async ($, e, next) => {
    const startedAt = await startOf($)
    return thenMarks($, serial($, taskBody(next, e.tool_use_id, async () => {
    const valid = updatePatches(e)
    if ('deny' in valid) return valid
    await restore($).catch(ignore)
    const team = await read($, agents)
    const patches = resolveOwners(valid, team)
    if ('deny' in patches) return patches
    // The clock only when a run can be frozen.
    const now = patches.some(p => p.status === 'completed') && Object.keys(team).length > 0 ? await $.clock.now() : 0
    for (const p of patches) p.runOf = owner => (team[owner] !== undefined ? runOf(team[owner], now) : undefined)
    const sid = await sessionId($)
    let applied: AppliedMany = { error: 'task_update changed nothing.' }
    const was = new Map<string, string>()
    let before = statusById([])
    let prior: readonly PaneTask[] = []
    // The next task of a card one of whose tasks this call completed starts in the same write (`nextStarts`).
    let started: string[] = []
    const local = await update($, board, b => {
      const cur = own(b, sid)
      before = statusById(cur.tasks)
      prior = cur.tasks
      for (const x of cur.tasks) was.set(x.id, x.subject)
      applied = applyPatches(cur.tasks, patches)
      started = []
      if (applied.error !== undefined) return b
      const starts = nextStarts(before, applied.tasks, new Set(patches.flatMap(p => (p.status === undefined ? [] : [p.id]))))
      const more = starts.length === 0 ? undefined : applyPatches(applied.tasks, starts.map(id => patchOf(id, { status: 'in_progress' })))
      if (more !== undefined && more.error === undefined) {
        applied = { ...applied, tasks: more.tasks, touched: [...new Set([...applied.touched, ...more.touched])] }
        started = starts
      }
      return { ...cur, tasks: applied.tasks }
    })
    const done = applied as AppliedMany
    if (done.error !== undefined) return { deny: done.error }
    const changed = local.tasks.filter(x => done.touched.includes(x.id))
    const written = await persist($, local, { write: changed, remove: done.removed })
    marksDue.push(...checkMarks(before, changed, prior.filter(x => done.removed.includes(x.id))))
    await syncBlink($).catch(ignore)
    const isLiveTask = (id: string) => written.tasks.find(x => x.id === id)?.status === 'in_progress'
    follow($, [...done.results.filter(r => r.fields.includes('status')).map(r => r.id), ...started].filter(isLiveTask).at(-1))
    await remember($, e.tool_use_id, updatedLines(patches, written.tasks, was, started))
    return { result: updatedText(done.results, started) }
    }), next?.budget?.ms), next?.budget?.ms, startedAt)
  }).catch(failedOrQueued)

  on('tool.call', { tool: LIST }, async ($, e, next) => serial($, taskBody(next, e.tool_use_id, async () => {
    await restore($).catch(ignore)
    const b = own(await read($, board), await sessionId($))
    return { result: listText(b.tasks) }
  }), next?.budget?.ms)).catch(failedOrQueued)

  // ---- the handoff card tools ----

  // The pointer line rides the transcript's first prompt; the prompt's text is left as typed.
  on('prompt.submit', async ($, e, next) => {
    const line = await cardPointers($, e.origin.kind)
    return next(line === undefined ? e : { ...e, context: [...(e.context ?? []), line] })
  }).catch(($, e, next) => next(e))

  if (holdOnExit) {
    on('command.run', { command: 'exit' }, async ($, e, next) => {
      const held = await heldExit($, e)
      return held === undefined ? next(e) : { text: held }
    }).catch(($, e, next) => next(e))
  }

  on('tool.call', { tool: CARD }, ($, e, next) =>
    cardCall($, CARD, e, next, {
      taken: async path => itemIdsOf(own(await read($, board), await sessionId($)).tasks, path),
      tasks: (card, startedAt) => unfold($, card, next?.budget?.ms, startedAt),
    }),
  ).catch(($, e, next) => cardFailure(e, next))

  on('tool.call', { tool: CARD_LIST }, ($, e) => cardListCall($, e.tool_use_id)).catch(() => ({ deny: 'manage-pane: the card tool failed; no card changed.' }))

  // A task_create / task_update call's row keeps the engine's header, spinner and error
  // colours; only its input shows as a count. A card call's row carries no input at all: its
  // result line names the card and what the call did. Another tool, or an input with nothing
  // to show, is drawn as it came.
  on('ui.render', { component: 'ToolUse' }, ($, e, next) => {
    const input = e.props.tool === CARD ? {} : e.props.tool === CREATE || e.props.tool === UPDATE ? summary(e.props.tool, e.props.input) : undefined
    return next(input === undefined ? e : { ...e, props: { ...e.props, input } })
  })

  // Above a permission prompt for a subagent's call: one dim line naming the task that agent works.
  // A call the mod cannot tie to a task draws as it came.
  on('ui.render', { component: 'Ask' }, async ($, e, next) => {
    const below = await next(e)
    const agentId = callAgent.get(e.props.tool_use_id)
    const task = agentId === undefined ? undefined : agentTask(await read($, agents), (await read($, board)).tasks, agentId)
    if (task === undefined) return below
    return askLine($.ui.resolve(e), t, task, below)
  })

  // The result block under those rows lists one task per line, `#N subject`, from the lines the
  // call left behind, or for task_create from its JSON result. An errored result, another tool,
  // or an update with no lines kept (after /clear or a resume) is drawn as it came. A card or
  // card_list row reads one card per line, `● title (new)`, the same way.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const isCard = e.props.tool === CARD || e.props.tool === CARD_LIST
    if (e.props.isErrored || (!isCard && e.props.tool !== CREATE && e.props.tool !== UPDATE)) return next(e)
    const lines = isCard
      ? await cardRowLines($, e.props.tool_use_id)
      : ((await read($, toolRows))[e.props.tool_use_id] ?? (e.props.tool === CREATE ? createdLines(e.props.output) : undefined))
    const output = lines === undefined ? undefined : withText(e.props.output, lines.join('\n'))
    return next(output === undefined ? e : { ...e, props: { ...e.props, output } })
  })

  // The tasks under the terminal's prompt, above whatever a statusLine command or another mod draws there.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const below = await next(e)
    // Wrapping what stands below makes it an answer, cut at maxRows: the tasks give way to it.
    const own = Math.max(e.props.text === null ? 0 : e.props.text.replace(/\n+$/, '').split('\n').length, treeRows(below))
    if (!interactive() || e.props.maxRows < own + 1 || (await read($, isStripHidden))) return below
    const list = (await read($, board)).tasks
    // The blink is read only while a mark blinks: a read redraws the row at each tick.
    const isLit = list.some(x => x.status === 'in_progress') && (await read($, blink))
    const draw = $.ui.resolve(e)
    // Claude Code's own agent rows say no task number: the subjects stay beside them.
    const all = (await read($, isAgentRowNative)) ? {} : await read($, agents)
    const strip = stripTree(draw, t, list, isLit, e.props.columns, numberedTasks(workingOf(list, all), all))
    if (strip === undefined) return below
    const { Box } = draw
    return (
      <Box flexDirection="column">
        {strip}
        {below}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  // A running subagent's row under the terminal's prompt, drawn here since only a tree holds colours. One
  // too narrow stays Claude Code's, its words behind the task's number; one that no longer runs, or that
  // the person's settings already draw or hide, is left alone.
  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !interactive() || e.props.isHidden || e.props.body !== undefined || (await read($, isAgentRowNative))) return next(e)
    const a = (await read($, agents))[e.props.id]
    // One that waits keeps its task's number, which the task row above may show alone.
    if (e.props.status !== 'running') return next(a?.isRunning === true ? { ...e, props: { ...e.props, label: rowWords(e.props, a) } } : e)
    // The blink moves the clocks: a read redraws the row at each tick, so only a running agent's reads it.
    if (a?.isRunning === true) await read($, blink)
    const now = await $.clock.now().catch(() => Date.now())
    const columns = e.props.columns ?? Math.max(0, (e.viewport?.columns ?? 80) - 4)
    const rows = e.props.rowIds.length > 1 ? (await rowAgents($, e.props.rowIds)).filter(x => x.hasRow !== false) : []
    const nest = nestOf(e.props.id, rows)
    const nameRoom = Math.max(0, ...rows.map(x => nameCells(x, nestOf(x.id, rows))))
    const { color } = await agentDef($, e.props.type).catch((): AgentDef => ({ isWorktree: false }))
    const parts = rowParts(t, e.props, a, { now, columns, color: agentColor(e.props.type, color), nameRoom, indent: nest.depth * 2, below: nest.below })
    return parts === undefined ? next({ ...e, props: { ...e.props, label: rowWords(e.props, a) } }) : agentRowTree($.ui.resolve(e), parts)
  }).catch(($, e, next) => next(e))

  // The pane's one render hook. On the terminal: the open handoff cards, the tasks running subagents
  // work (only while one runs), then the Prompt section (the
  // instruction files by directory under a rule of their own), each section a window the wheel
  // over it moves (the ui.scroll hook below); each rule counts its section's rows above and below.
  // Another surface gets the tree whole and scrolls it itself, with the tasks on top: each owner and
  // each agent its `#N` named under its task, any unclaimed agent under Other.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const draw = $.ui.resolve(e)
    const columns = e.props.bodyColumns
    const isTerminal = e.surface === 'terminal'
    const all = await read($, agents)
    const list = (await read($, board)).tasks
    const working = isTerminal ? workingOf(list, all) : []
    const colors: Record<string, string> = {}
    for (const type of new Set(working.flatMap(b => b.agents.map(id => all[id]!.type)))) {
      colors[type] = agentColor(type, (await agentDef($, type).catch((): AgentDef => ({ isWorktree: false }))).color)
    }
    const loads = await loadsShown($)
    const config = await configRoot($)
    const isHidden = await read($, isDoneHidden)
    // The blink redraws the pane at each tick: the terminal's reads it only while Working is drawn.
    const isLit = (!isTerminal || working.length > 0) && (await read($, blink))
    const top = await read($, scrollTop)
    const cards = await cardsShown($)
    const session = await sessionId($)
    const now = await $.clock.now().catch(() => Date.now())
    const uses = isTerminal || Object.keys(all).length === 0 ? {} : await usesNow($)
    if (!isTerminal) shownUses = uses
    const viewed = e.props.view?.agentId
    const out = paneView(
      draw,
      t,
      { surface: e.surface, columns, scroll: e.props.scroll, list, agents: all, uses, ...(viewed === undefined ? {} : { viewed }), loads, ...(config === undefined ? {} : { config }), cards, now, ...(session === undefined ? {} : { session }), isHidden, isLit, top, working, colors },
      {
        onDoneHidden: v => update($, isDoneHidden, () => v),
        onView: id => viewAgent($, id),
        onCopyCard: async (path, surface) => {
          const r = await $.ui.copy({ text: path, surface })
          $.ui.toast(r.isCopied ? t.cardCopied(path) : t.cardCopyFailed(String(r.reason)))
        },
      },
    )
    // Only the terminal's draw says where its windows stand: another surface draws the whole tree.
    if (isTerminal) shownWindow = out.window
    return out.tree
  })

  // A wheel tick over the pane moves the window of the section under the pointer, a scroll key
  // the first section's; the engine's own window stays put (the tree drawn fits it).
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const s = shownWindow
    // A plugin's move (a follow on another surface) and a surface that draws the whole tree,
    // which has rows of its own to move, are the engine's.
    if (s === undefined || e.origin.kind !== 'person' || e.contentRows > e.bodyRows) return next(e)
    // A page key (or Home/End, which the fitted tree makes a page too) moves one window, not the body's rows.
    const r = regionAt(s, e.pointer?.row)
    if (r === undefined) return next(e)
    const by = e.pointer === undefined && Math.abs(e.by) >= e.bodyRows ? Math.sign(e.by) * r.win : e.by
    await update($, scrollTop, cur => scrolledTop(cur, r, by))
    return {}
  })
}
