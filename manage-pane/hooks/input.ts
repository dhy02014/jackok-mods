import type { PaneTask, PaneTaskCard } from '../types'
import type { Patch } from './tasks'
import { asStatus, str, strings } from './tasks'

// What a task tool's input and the plugin's options become: the new task, the patch, a flag,
// or the refusal the call gets. Plain values in, no `$`.

// An option may arrive as a boolean or as its string; anything else is the manifest's default.
export const flag = (v: unknown, fallback: boolean) =>
  v === true || v === 'true' ? true : v === false || v === 'false' ? false : fallback

// A task id as the model may send it from code: a number is taken as its decimal string.
export const idOf = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? String(v) : str(v))

// Ctrl+Q, which no default binding takes: the pane's toggle. A key the person bound to an action
// (`action`) stays theirs. The engine's spelling of a Ctrl letter is unpinned, so both forms count.
export const isToggleKey = (e: { key: string; ctrl?: true; shift?: true; meta?: true; action?: string }) =>
  e.action === undefined &&
  e.shift !== true &&
  e.meta !== true &&
  (e.key.toLowerCase() === 'ctrl+q' || (e.ctrl === true && e.key.toLowerCase() === 'q'))

export const newTask =(id: number, subject: string, e: Record<string, unknown>): PaneTask => ({
  id: String(id),
  subject,
  description: '',
  status: e.status === 'in_progress' ? 'in_progress' : 'pending',
  activeForm: str(e.activeForm),
  blocks: [],
  blockedBy: [],
})

export const patchOf = (id: string, e: Record<string, unknown>): Patch => ({
  id,
  status: e.status === 'deleted' ? 'deleted' : asStatus(e.status),
  subject: str(e.subject),
  activeForm: str(e.activeForm),
  owner: typeof e.owner === 'string' ? e.owner : undefined,
  addBlockedBy: strings(Array.isArray(e.addBlockedBy) ? e.addBlockedBy.map(x => idOf(x) ?? x) : e.addBlockedBy),
})

// `card`: set only by the mod's own card open, never read from a tool input.
export type NewItem = { subject: string; fields: Record<string, unknown>; card?: PaneTaskCard }

// task_create's input as the tasks it makes: one by the top-level fields, or several as `tasks`;
// the first bad entry denies the call and nothing is created.
export const createItems = (e: Readonly<Record<string, unknown>>): NewItem[] | { deny: string } => {
  const entries: unknown[] = Array.isArray(e.tasks) ? e.tasks : [e]
  if (entries.length === 0) return { deny: 'task_create needs a subject, or a non-empty tasks list.' }
  const items: NewItem[] = []
  for (const raw of entries) {
    const c = (raw ?? {}) as Record<string, unknown>
    const subject = str(c.subject)
    if (subject === undefined) return { deny: 'task_create needs a non-empty subject in every task.' }
    if (c.status !== undefined && c.status !== 'pending' && c.status !== 'in_progress') {
      return { deny: `task_create status must be pending or in_progress, not "${String(c.status)}".` }
    }
    items.push({ subject, fields: c })
  }
  return items
}

// task_update's input as its patches, in order: one by the top-level fields, or several as
// `updates`; the first bad entry denies the call and nothing changes.
export const updatePatches = (e: Readonly<Record<string, unknown>>): Patch[] | { deny: string } => {
  const entries: unknown[] = Array.isArray(e.updates) ? e.updates : [e]
  if (entries.length === 0) return { deny: 'task_update needs a taskId, or a non-empty updates list.' }
  const patches: Patch[] = []
  for (const raw of entries) {
    const u = (raw ?? {}) as Record<string, unknown>
    const id = idOf(u.taskId)
    if (id === undefined) return { deny: 'task_update needs a taskId in every update.' }
    if (u.status !== undefined && u.status !== 'deleted' && asStatus(u.status) === undefined) {
      return { deny: `Unknown status "${String(u.status)}": use pending, in_progress, completed or deleted.` }
    }
    patches.push(patchOf(id, u))
  }
  return patches
}

// The id the Agent result shows is cut short: a unique prefix of a known agent's id (4 characters or more) is that agent.
export const resolveOwners = (patches: readonly Patch[], team: Readonly<Record<string, unknown>>): Patch[] | { deny: string } => {
  const out: Patch[] = []
  for (const p of patches) {
    const prefix = p.owner
    if (prefix === undefined || prefix.length < 4 || team[prefix] !== undefined) {
      out.push(p)
      continue
    }
    const ids = Object.keys(team).filter(id => id.startsWith(prefix))
    if (ids.length > 1) return { deny: `owner "${prefix}" matches ${ids.length} agents; give more of the id.` }
    out.push(ids.length === 1 ? { ...p, owner: ids[0] } : p)
  }
  return out
}

// The agent a TaskStop names, by id or name: its `task_id`, else its `shell_id`.
export const stopTarget = (e: unknown) => {
  const input = e as { task_id?: unknown; shell_id?: unknown }
  return typeof input.task_id === 'string' ? input.task_id : typeof input.shell_id === 'string' ? input.shell_id : undefined
}
