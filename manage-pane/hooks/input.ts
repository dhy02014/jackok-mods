import type { PaneTask } from '../types'
import type { Patch } from './tasks'
import { asStatus, str, strings } from './tasks'

// What a task tool's input and the plugin's options become: the new task, the patch, a flag.
// Plain values in, no `$`.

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
