import type { Elements, RenderSurface } from 'claude-code'

import type { PaneBoard, PaneOwnerRun, PaneTask, PaneTaskStatus } from '../types'
import type { Strings } from './strings'
import { cells } from './strings'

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

// A task as read back from `$.store`; undefined for anything that is not one. Ids are decimal:
// the next id is minted from the largest.
export const asTask = (raw: unknown): PaneTask | undefined => {
  const r = raw as Record<string, unknown> | null
  const id = str(r?.id)
  const status = asStatus(r?.status)
  if (r === null || id === undefined || !/^\d+$/.test(id) || status === undefined) return undefined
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

// The Task section's body: one row per task (two while in progress), and under each task
// what `below` draws for it (its agents, if any); with the filter on `[open]` the completed ones are left out.
// The `selected` task's line is inverse to `columns` cells (padded: inverse covers only text) with `block` under it.
export const tasksTree = (
  { Box, Text }: Draw,
  s: Strings,
  list: readonly PaneTask[],
  isLit: boolean,
  below: (t: PaneTask) => JSX.Element | undefined = () => undefined,
  isDoneHidden = false,
  selected?: { id: string; block: JSX.Element; columns: number },
) => {
  const open = new Set(list.filter(t => t.status !== 'completed').map(t => t.id))
  const shown = isDoneHidden ? list.filter(t => open.has(t.id)) : list
  return (
    <Box flexDirection="column">
      {list.length === 0 && <Text dimColor>{s.noTasks}</Text>}
      {shown.map(t => {
        const waiting = t.blockedBy.filter(b => open.has(b))
        const isLive = t.status === 'in_progress'
        const subject = t.subject.replace(/\s+/g, ' ')
        const tail = waiting.length > 0 ? s.blockedBy(waiting) : ''
        const pad = selected?.id === t.id ? Math.max(0, selected.columns - cells(`${MARK[t.status]} #${t.id} ${subject}${tail}`)) : undefined
        return (
          <Box key={taskKey(t.id)} flexDirection="column">
            <Text wrap="truncate-end" dimColor={t.status === 'completed'} {...(pad !== undefined ? { inverse: true } : {})}>
              <Text color={COLOR[t.status]} dimColor={isLive && !isLit}>
                {MARK[t.status]}{' '}
              </Text>
              <Text dimColor>#{t.id} </Text>
              <Text weight={isLive ? 'bold' : undefined} strikethrough={t.status === 'completed'}>
                {subject}
              </Text>
              {tail !== '' && <Text dimColor>{tail}</Text>}
              {pad !== undefined && pad > 0 && <Text>{' '.repeat(pad)}</Text>}
            </Text>
            {pad !== undefined && selected?.block}
            {t.status === 'in_progress' && t.activeForm !== undefined && (
              <Text wrap="truncate-end" color="yellow">
                {'  '}
                {t.activeForm.replace(/\s+/g, ' ')}
              </Text>
            )}
            {below(t)}
          </Box>
        )
      })}
    </Box>
  )
}
