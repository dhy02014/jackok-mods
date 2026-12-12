import type { PaneBoard, PaneTask } from '../types'
import { asTask } from './tasks'

// The stored list's pure half: the key, the stored shape and the merge of this process's board
// with the store's copy. Every `$.store` call is in ./register.tsx.

export const STORE_PREFIX = 'board:'
// The store is one file every session on the machine shares, capped at 4 MiB: the
// lists of the newest BOARDS_KEPT sessions are kept, the older ones dropped after start;
// a write the store refuses drops down to half that and tries once more.
export const BOARDS_KEPT = 50

// `deleted`: ids this session's processes deleted. Ids are never reused, so a merge drops them for good.
export type Stored = { at: number; lastId: number; tasks: PaneTask[]; deleted?: string[] }

export const decimals = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^\d+$/.test(x)) : [])

export const asStored = (value: unknown) => {
  const raw = value as Partial<Stored> | null | undefined
  if (raw === undefined || raw === null || typeof raw !== 'object') return undefined
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks.flatMap(x => {
        const task = asTask(x)
        return task === undefined ? [] : [task]
      })
    : []
  const lastId = typeof raw.lastId === 'number' && Number.isInteger(raw.lastId) ? raw.lastId : 0
  return { lastId: Math.max(lastId, 0, ...tasks.map(x => Number(x.id))), tasks, deleted: decimals(raw.deleted) }
}

// What another process of the same session stored since this one read it is kept: its
// tasks, unless deleted here or there; a task this write changed is this process's.
export const merged = (b: PaneBoard, stored: ReturnType<typeof asStored>, o: { write?: readonly PaneTask[]; remove?: readonly string[] }) => {
  const deleted = new Set([...(stored?.deleted ?? []), ...(o.remove ?? [])])
  const mine = new Set((o.write ?? []).map(x => x.id))
  const byId = new Map<string, PaneTask>()
  for (const x of b.tasks) byId.set(x.id, x)
  for (const x of stored?.tasks ?? []) if (!mine.has(x.id)) byId.set(x.id, x)
  const tasks = [...byId.values()].filter(x => !deleted.has(x.id)).sort((x, y) => Number(x.id) - Number(y.id))
  return { board: { ...b, lastId: Math.max(b.lastId, stored?.lastId ?? 0), tasks }, deleted: [...deleted] }
}

export type Write = { write?: readonly PaneTask[]; remove?: readonly string[] }

// Another process of the session (a second window, a subagent's) may write between this read and
// write: the write holds only on the version read, and a lost race merges again on the newer copy.
export const MERGE_TRIES = 5

export const stamped = (m: ReturnType<typeof merged>) => ({ at: Date.now(), lastId: m.board.lastId, tasks: m.board.tasks, deleted: m.deleted }) satisfies Stored
