import type { Elements, RenderSurface } from 'claude-code'

import type { PaneBoard, PaneCard, PaneOwnerRun, PaneTask, PaneTaskCard, PaneTaskStatus } from '../types'
import type { Strings } from './strings'
import { cells, headFit } from './strings'

// The task list's pure half: the list step task_update applies, the stored task shape, and
// the tree the pane's upper part draws (the tool specs are in ./tools.ts). Every hook and every
// `$` call is in ./register.tsx (the engine follows `$` into no imported file).

export const EMPTY: PaneBoard = { sessionId: null, lastId: 0, tasks: [] }

export const MARK: Record<PaneTaskStatus, string> = { pending: '○', in_progress: '◐', completed: '✓' }
const COLOR: Record<PaneTaskStatus, string> = { pending: 'white', in_progress: 'yellow', completed: 'green' }

export const asStatus = (v: unknown): PaneTaskStatus | undefined =>
  v === 'pending' || v === 'in_progress' || v === 'completed' ? v : undefined

export const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)

export const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []

// The list belongs to one session id: a /clear (a new id) starts an empty one.
export const own = (b: PaneBoard, sid: string | undefined): PaneBoard =>
  sid === undefined || b.sessionId === sid ? b : { ...EMPTY, sessionId: sid }

const asRun = (v: unknown): PaneOwnerRun | undefined => {
  const r = v as Record<string, unknown> | null | undefined
  if (typeof r?.type !== 'string' || typeof r.ms !== 'number') return undefined
  return {
    type: r.type,
    ms: r.ms,
    ...(typeof r.model === 'string' ? { model: r.model } : {}),
    ...(typeof r.effort === 'string' ? { effort: r.effort } : {}),
  }
}

const asCard = (v: unknown): PaneTaskCard | undefined => {
  const r = v as Record<string, unknown> | null | undefined
  const [path, slug, item, text] = [str(r?.path), str(r?.slug), str(r?.item), str(r?.text)]
  return path === undefined || slug === undefined || item === undefined ? undefined : { path, slug, item, ...(text !== undefined ? { text } : {}) }
}

// A task as read back from `$.store`; undefined for anything that is not one. Ids are decimal:
// the next id is minted from the largest. A list stored before tasks had a `card` reads as it did.
export const asTask = (raw: unknown): PaneTask | undefined => {
  const r = raw as Record<string, unknown> | null
  const id = str(r?.id)
  const status = asStatus(r?.status)
  if (r === null || id === undefined || !/^\d+$/.test(id) || status === undefined) return undefined
  const card = asCard(r.card)
  return {
    id,
    subject: str(r.subject) ?? id,
    description: typeof r.description === 'string' ? r.description : '',
    status,
    activeForm: str(r.activeForm),
    owner: str(r.owner),
    ownerRun: asRun(r.ownerRun),
    blocks: strings(r.blocks),
    blockedBy: strings(r.blockedBy),
    ...(card !== undefined ? { card } : {}),
  }
}

// ---- task_update as a pure step over the list ----

export type Patch = {
  id: string
  status?: PaneTaskStatus | 'deleted'
  subject?: string
  activeForm?: string
  /** An agent id; "" clears it. */
  owner?: string
  addBlockedBy: string[]
  /** The owner's run so far, by agent id; undefined for one this load never saw spawn. */
  runOf?: (owner: string) => PaneOwnerRun | undefined
}

export type Applied =
  | { error: string }
  | { error?: undefined; tasks: PaneTask[]; fields: string[]; touched: string[]; removed: string[] }

export const applyPatch = (list: readonly PaneTask[], p: Patch): Applied => {
  if (!list.some(t => t.id === p.id)) return { error: `Task #${p.id} not found.` }
  const unknown = p.addBlockedBy.filter(b => !list.some(t => t.id === b))
  if (unknown.length > 0) return { error: `Task #${unknown.join(', #')} not found.` }

  if (p.status === 'deleted') {
    const touched: string[] = []
    const tasks = list
      .filter(t => t.id !== p.id)
      .map(t => {
        if (!t.blocks.includes(p.id) && !t.blockedBy.includes(p.id)) return t
        touched.push(t.id)
        return { ...t, blocks: t.blocks.filter(b => b !== p.id), blockedBy: t.blockedBy.filter(b => b !== p.id) }
      })
    return { tasks, fields: ['deleted'], touched, removed: [p.id] }
  }

  const byId = new Map(list.map(t => [t.id, { ...t, blocks: [...t.blocks], blockedBy: [...t.blockedBy] }]))
  const me = byId.get(p.id)!
  const fields: string[] = []
  const touched = new Set<string>()
  const set = <K extends 'status' | 'subject' | 'activeForm' | 'owner'>(k: K, v: PaneTask[K] | undefined) => {
    if (v === undefined || me[k] === v) return
    me[k] = v
    fields.push(k)
  }
  set('status', p.status)
  set('subject', p.subject)
  set('activeForm', p.activeForm)
  if (p.owner === '' && me.owner !== undefined) {
    delete me.owner
    fields.push('owner')
  } else if (p.owner !== '') set('owner', p.owner)
  // Completing freezes the owner's run on the task; reopening or a new owner thaws it.
  if (fields.includes('status') || fields.includes('owner')) {
    const run = me.status === 'completed' && me.owner !== undefined ? p.runOf?.(me.owner) : undefined
    if (run !== undefined) me.ownerRun = run
    else delete me.ownerRun
  }
  // Each link is written on both ends, as the CLI keeps `blocks` and `blockedBy`.
  const link = (from: PaneTask, to: PaneTask) => {
    if (from.id === to.id || from.blocks.includes(to.id)) return false
    from.blocks.push(to.id)
    if (!to.blockedBy.includes(from.id)) to.blockedBy.push(from.id)
    touched.add(from.id).add(to.id)
    return true
  }
  if (p.addBlockedBy.map(b => link(byId.get(b)!, me)).includes(true)) fields.push('blockedBy')
  if (fields.length > 0) touched.add(me.id)
  return { tasks: list.map(t => byId.get(t.id)!), fields, touched: [...touched], removed: [] }
}

export type AppliedMany =
  | { error: string }
  | { error?: undefined; tasks: PaneTask[]; results: { id: string; fields: string[] }[]; touched: string[]; removed: string[] }

// Several patches in order, all or nothing: the first error leaves the list as it was.
export const applyPatches = (list: readonly PaneTask[], patches: readonly Patch[]): AppliedMany => {
  let tasks = [...list]
  const results: { id: string; fields: string[] }[] = []
  const touched = new Set<string>()
  const removed = new Set<string>()
  for (const p of patches) {
    const done = applyPatch(tasks, p)
    if (done.error !== undefined) return { error: done.error }
    tasks = done.tasks
    results.push({ id: p.id, fields: done.fields })
    for (const t of done.touched) touched.add(t)
    for (const r of done.removed) removed.add(r)
  }
  return { tasks, results, touched: [...touched].filter(t => !removed.has(t)), removed: [...removed] }
}

// The tasks left to do, then how many are completed: a completed task changes no next
// step, so the model's context carries its count, never its line.
export const listText = (tasks: readonly PaneTask[]) => {
  if (tasks.length === 0) return 'No tasks found.'
  const left = tasks.filter(t => t.status !== 'completed')
  const done = tasks.length - left.length
  if (left.length === 0) return `No open tasks (${done} completed).`
  const open = new Set(left.map(t => t.id))
  const lines = left.map(t => {
    const waiting = t.blockedBy.filter(b => open.has(b))
    const blocked = waiting.length > 0 ? ` [blocked by #${waiting.join(', #')}]` : ''
    const owner = t.owner !== undefined ? ` (owner: ${t.owner})` : ''
    return `#${t.id} [${t.status}] ${t.subject}${owner}${blocked}`
  })
  return [...lines, ...(done > 0 ? [`(${done} completed, not listed)`] : [])].join('\n')
}

// The constructors a tree is drawn with: `$.ui.resolve(e)`'s, handed in by the render hook.
export type Draw = Pick<Elements[RenderSurface], 'Box' | 'Text' | 'Button'>

// A task's rows (its line, activeForm and owner) as one element, so `$.ui.scroll` can bring it into view.
export const taskKey = (id: string) => `pane-task:${id}`

// The Task section's `[all] [open]` filter, drawn on the pane's header row: shown only while a
// task is completed, the active one at full strength.
export const doneFilter = (
  { Box, Text, Button }: Draw,
  t: Strings,
  list: readonly PaneTask[],
  done: { isHidden: boolean; onSet: (isHidden: boolean) => unknown },
) =>
  list.some(x => x.status === 'completed') ? (
    <Box key="pane-filter">
      <Button key="filter-all" plain dimColor={done.isHidden} label={t.filterAll} onPress={() => done.onSet(false)} />
      <Text> </Text>
      <Button key="filter-open" plain dimColor={!done.isHidden} label={t.filterOpen} onPress={() => done.onSet(true)} />
    </Box>
  ) : undefined

// The tasks of each card a task was unfolded from, by the first such task, then the tasks no
// card holds: the order the Task section draws and j/k walk.
export const grouped = (list: readonly PaneTask[]) => {
  const byPath = new Map<string, PaneTask[]>()
  for (const x of list) {
    if (x.card !== undefined) byPath.set(x.card.path, [...(byPath.get(x.card.path) ?? []), x])
  }
  return { groups: [...byPath].map(([path, tasks]) => ({ path, tasks })), loose: list.filter(x => x.card === undefined) }
}

export const drawnOrder = (list: readonly PaneTask[]) => {
  const g = grouped(list)
  return [...g.groups.flatMap(x => x.tasks), ...g.loose]
}

// The tasks a task write starts by itself: for each card one of whose tasks the write completed
// (`before`: each task's status ahead of it), when no task of that card is in progress, its
// first pending task in drawn order that waits on no open task and whose status the write did not
// set itself (`named`: a task the call put back to pending stays so). A task no card holds never starts.
export const nextStarts = (before: ReadonlyMap<string, PaneTaskStatus>, list: readonly PaneTask[], named: ReadonlySet<string> = new Set()) => {
  const done = new Set(list.flatMap(x => (x.card !== undefined && x.status === 'completed' && before.get(x.id) !== 'completed' ? [x.card.path] : [])))
  const open = new Set(list.filter(x => x.status !== 'completed').map(x => x.id))
  return grouped(list).groups.flatMap(g => {
    if (!done.has(g.path) || g.tasks.some(x => x.status === 'in_progress')) return []
    const next = g.tasks.find(x => x.status === 'pending' && !named.has(x.id) && !x.blockedBy.some(b => open.has(b)))
    return next === undefined ? [] : [next.id]
  })
}

// The line a result gains for a task the mod started.
export const startedLine = (id: string) => `Started task #${id} automatically.`

export const GROUP_INDENT = 2

// A card group's header as plain text, exactly `columns` cells: the title gives way, the count never.
// The count is the card's checklist as last read (`card`); for a card no longer listed (closed
// meanwhile) the header reads its slug and counts the session's tasks.
export const groupHeader = (tasks: readonly PaneTask[], card: PaneCard | undefined, columns: number) => {
  const count = card !== undefined ? `${card.checked}/${card.total}` : `${tasks.filter(x => x.status === 'completed').length}/${tasks.length}`
  const lead = '▾ '
  const title = headFit((card?.title ?? tasks[0]?.card?.slug ?? '').replace(/\s+/g, ' '), Math.max(0, columns - cells(lead) - cells(count) - 1))
  return { lead, title, gap: ' '.repeat(Math.max(1, columns - cells(lead) - cells(title) - cells(count))), count }
}

export const groupKey = (path: string) => `pane-card:${path}`
export const copyGroupKey = (path: string) => `copy-group:${path}`

// The Task section's body: one row per task (two while in progress), and under each task
// what `below` draws for it (its agents, if any); with the filter on `[open]` the completed ones are left out.
// The `selected` task's line is inverse to `columns` cells (padded: inverse covers only text) with `block` under it.
// Card tasks come first, under one header row per card and GROUP_INDENT cells in (`group`: the
// cards as last read and the pane's width); a card with no task to show draws no header.
export const tasksTree = (
  { Box, Text, Button }: Draw,
  s: Strings,
  list: readonly PaneTask[],
  isLit: boolean,
  below: (t: PaneTask, indent: number) => JSX.Element | undefined = () => undefined,
  isDoneHidden = false,
  selected?: { id: string; block: JSX.Element; columns: number },
  group: { cards: readonly PaneCard[]; columns: number; onCopy?: (path: string, surface?: RenderSurface) => unknown } = { cards: [], columns: 0 },
) => {
  const open = new Set(list.filter(t => t.status !== 'completed').map(t => t.id))
  const isShown = (t: PaneTask) => !isDoneHidden || open.has(t.id)
  const row = (t: PaneTask, indent: number) => {
    const waiting = t.blockedBy.filter(b => open.has(b))
    const isLive = t.status === 'in_progress'
    const subject = t.subject.replace(/\s+/g, ' ')
    const tail = waiting.length > 0 ? s.blockedBy(waiting) : ''
    const lead = ' '.repeat(indent)
    const pad = selected?.id === t.id ? Math.max(0, selected.columns - cells(`${lead}${MARK[t.status]} #${t.id} ${subject}${tail}`)) : undefined
    // What hangs under a row keeps the row's indent.
    const inset = (key: string, x: JSX.Element | undefined) =>
      x === undefined || x === null || indent === 0 ? x : (
        <Box key={key} paddingLeft={indent} flexDirection="column">
          {x}
        </Box>
      )
    return (
      <Box key={taskKey(t.id)} flexDirection="column">
        <Text wrap="truncate-end" dimColor={t.status === 'completed'} {...(pad !== undefined ? { inverse: true } : {})}>
          <Text color={COLOR[t.status]} dimColor={isLive && !isLit}>
            {lead}
            {MARK[t.status]}{' '}
          </Text>
          <Text dimColor>#{t.id} </Text>
          <Text weight={isLive ? 'bold' : undefined} strikethrough={t.status === 'completed'}>
            {subject}
          </Text>
          {tail !== '' && <Text dimColor>{tail}</Text>}
          {pad !== undefined && pad > 0 && <Text>{' '.repeat(pad)}</Text>}
        </Text>
        {pad !== undefined && inset(`pane-task-picked:${t.id}`, selected?.block)}
        {t.status === 'in_progress' && t.activeForm !== undefined && (
          <Text wrap="truncate-end" color="yellow">
            {lead}
            {'  '}
            {t.activeForm.replace(/\s+/g, ' ')}
          </Text>
        )}
        {inset(`pane-task-under:${t.id}`, below(t, indent))}
      </Box>
    )
  }
  const g = grouped(list)
  return (
    <Box flexDirection="column">
      {list.length === 0 && <Text dimColor>{s.noTasks}</Text>}
      {g.groups.map(({ path, tasks }) => {
        const shown = tasks.filter(isShown)
        if (shown.length === 0) return undefined
        const card = group.cards.find(c => c.path === path)
        const head = groupHeader(tasks, card, group.columns)
        const onCopy = group.onCopy
        return (
          <Box key={groupKey(path)} flexDirection="column">
            {/* A listed card's title copies its file's path when pressed; a card closed meanwhile has no file there. */}
            {card !== undefined && onCopy !== undefined ? (
              <Box>
                <Text dimColor>{head.lead}</Text>
                <Button key={copyGroupKey(path)} plain onPress={p => onCopy(path, p.surface)}>
                  <Text weight="bold">{head.title}</Text>
                </Button>
                <Text dimColor>
                  {head.gap}
                  {head.count}
                </Text>
              </Box>
            ) : (
              <Text wrap="truncate-end">
                <Text dimColor>{head.lead}</Text>
                <Text weight="bold">{head.title}</Text>
                <Text dimColor>
                  {head.gap}
                  {head.count}
                </Text>
              </Text>
            )}
            {shown.map(t => row(t, GROUP_INDENT))}
          </Box>
        )
      })}
      {g.loose.filter(isShown).map(t => row(t, 0))}
    </Box>
  )
}
