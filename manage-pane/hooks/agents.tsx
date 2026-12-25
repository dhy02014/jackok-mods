import type { PaneAgent, PaneOwnerRun, PaneTask } from '../types'
import { isWindowsPath, slashed } from './platform'

// The subagents' pure half: the records the pane keeps of each agent and its runs, and which
// task an agent works. Their drawing is in ./agentsTree.tsx; the tracking hooks and the effort
// lookup are in ./register.tsx.

const AGENTS_KEPT = 30
// Calls kept per agent: those still out, newest first, or the last one that returned. The first is shown.
export const RECENT_KEPT = 8

// The calls kept once `seq` returned: a call made beside it and still out takes its place.
export const returned = (recent: PaneAgent['recent'], seq: number): PaneAgent['recent'] => {
  const out = recent.filter(c => c.isCalling && c.seq !== seq)
  return out.length > 0 ? out : recent.filter(c => c.seq === seq).map(c => ({ ...c, isCalling: false }))
}
const TARGET_MAX = 200

export const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

// A home directory reads as `~`, whoever's it is: `C:/Users/u` and Git Bash's `/c/Users/u` too.
export const tilde = (s: string) => s.replace(/(?:(?:[A-Za-z]:|\/[A-Za-z])?\/Users|\/home)\/[^/\s]+(?=\/|\s|$)/g, '~')

// The path of the file a call acts on, if it names one.
export const pathOf = (e: Record<string, unknown>) => {
  const path = e.file_path ?? e.notebook_path
  return typeof path === 'string' && path.trim() !== '' ? slashed(path) : undefined
}

// The one thing the call acts on: a file's name, a command's first line, a pattern, a URL.
export const targetOf = (e: Record<string, unknown>) => {
  const path = e.file_path ?? e.notebook_path
  const v = typeof path === 'string' ? slashed(path) : (path ?? e.command ?? e.pattern ?? e.url ?? e.description ?? e.subject)
  if (typeof v !== 'string') return ''
  const first = v.split('\n')[0] ?? ''
  const last = first.includes('/') && !first.includes(' ') ? (first.split('/').pop() ?? first) : first
  return short(tilde(last).replace(/\s+/g, ' ').trim(), TARGET_MAX)
}

// What a task completed under this owner keeps of its run: one agent id can serve a later
// task too (a SendMessage resume), so the completed one draws this, never the live record.
export const runOf = (a: PaneAgent, now: number): PaneOwnerRun => ({
  type: a.type,
  ms: (a.endedAt ?? now) - a.startedAt,
  ...(a.model !== '' ? { model: a.model } : {}),
  ...(a.effort !== undefined ? { effort: a.effort } : {}),
})

// A resume is a new run of the same record: a fresh clock, no calls and no outcome yet.
export const restart = (a: PaneAgent, now: number): PaneAgent => {
  const { endedAt: _ended, outcome: _outcome, ...rest } = a
  return { ...rest, isRunning: true, startedAt: now, recent: [] }
}

// A key an agent definition file's frontmatter pins (`isolation:`, `color:`), if any.
export const frontmatterIn = (file: string, key: 'isolation' | 'color') => {
  const m = new RegExp(`^${key}:[ \\t]*(?:"([^"]*)"|'([^']*)'|(\\S+))[ \\t]*$`, 'm').exec(file.split(/^---$/m)[1] ?? '')
  return m?.[1] ?? m?.[2] ?? m?.[3]
}

// A run that ended: no longer running, its last call no longer in flight.
export const ended = (a: PaneAgent, endedAt: number): PaneAgent => ({ ...a, isRunning: false, endedAt, recent: a.recent.map(c => ({ ...c, isCalling: false })) })

export const keepLast = (all: Record<string, PaneAgent>) => Object.fromEntries(Object.entries(all).slice(-AGENTS_KEPT))

export const touch = (all: Record<string, PaneAgent>, id: string, fn: (a: PaneAgent) => PaneAgent) => {
  const a = all[id]
  return a === undefined ? all : { ...all, [id]: fn(a) }
}

// An Agent description opening with `#N ` names the task the agent works: the spawn
// claims it and the pane shows the rest.
// `#3 Fix the parser` → { taskId: '3', rest: 'Fix the parser' }.
export const taskMarkOf = (description: string): { taskId?: string; rest: string } => {
  const m = /^#(\d+)\s+(\S[\s\S]*)$/.exec(description)
  return m === null ? { rest: description } : { taskId: m[1]!, rest: m[2]! }
}

// The running agent other than `agentId` that owns `task`, which a claim must leave alone.
export const busyOwner = (task: PaneTask, all: Readonly<Record<string, PaneAgent>>, agentId?: string) =>
  task.owner !== undefined && task.owner !== agentId && all[task.owner] !== undefined && isLiveRun(all[task.owner]!) ? task.owner : undefined

// The task an agent works: the one it was spawned on or claimed, else its newest open task.
export const agentTask = (all: Readonly<Record<string, PaneAgent>>, tasks: readonly PaneTask[], agentId: string) => {
  const id = all[agentId]?.taskId
  return (id !== undefined ? tasks.find(x => x.id === id) : undefined) ?? tasks.filter(x => x.owner === agentId && x.status !== 'completed').at(-1)
}

// Whether the agent's current run is still going: an outcome means its report came, even before
// its turn.complete clears `isRunning`.
export const isLiveRun = (a: PaneAgent) => a.outcome === undefined && a.isRunning

// The open tasks `agentId`'s completed run closes: each it owns or its spawn named, once no other
// agent on it still runs, and its owner, if another, did not end failed or stopped. A non-owner
// that failed holds nothing up, so a fresh agent that claimed the task after it can close it. An
// agent this load never saw holds nothing up.
export const tasksDone = (tasks: readonly PaneTask[], all: Readonly<Record<string, PaneAgent>>, agentId: string) => {
  const named = all[agentId]?.taskId
  const blocks = (t: PaneTask, id: string, a: PaneAgent) =>
    isLiveRun(a) || (t.owner === id && a.outcome !== undefined && a.outcome !== 'completed')
  return tasks.filter(
    t =>
      t.status !== 'completed' &&
      (t.owner === agentId || t.id === named) &&
      !Object.entries(all).some(([id, a]) => id !== agentId && (a.taskId === t.id || t.owner === id) && blocks(t, id, a)),
  )
}

// A spawned agent as the pane first shows it; `cwd` is the session's, `e.cwd` relative to it.
export const newAgent = (
  e: { subagentType: string; description: string; cwd?: string },
  o: { model: string; isWorktree: boolean; cwd: string; startedAt: number },
): PaneAgent => {
  const dir = o.isWorktree ? undefined : e.cwd === undefined ? o.cwd : e.cwd.startsWith('/') || isWindowsPath(e.cwd) ? e.cwd :`${o.cwd}/${e.cwd}`
  return {
    type: e.subagentType,
    model: o.model,
    ...(dir !== undefined ? { dir } : {}),
    ...(o.isWorktree ? { isWorktree: true as const } : {}),
    description: taskMarkOf(e.description).rest,
    isRunning: true,
    startedAt: o.startedAt,
    calls: 0,
    recent: [],
  }
}
