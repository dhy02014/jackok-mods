import type { PaneAgent, PaneTask } from '../types'
import { isLiveRun } from './agents'
import { drawnOrder } from './tasks'

// Which running subagents work which open task, for the terminal pane's Task section (./paneTasks.tsx).

// One task and the ids of the agents on it, its owner first; no task for an agent no open one holds.
export type WorkingBlock = { task?: PaneTask; agents: string[] }

// The running agents under the open tasks they work, in the order the tasks are drawn, then those with
// none, in spawn order. A workflow's agent is left out: a stopped one may raise no end, and would stay.
export const workingOf = (list: readonly PaneTask[], all: Readonly<Record<string, PaneAgent>>): WorkingBlock[] => {
  const ids = Object.keys(all).filter(id => isLiveRun(all[id]!) && all[id]!.isWorkflow !== true)
  if (ids.length === 0) return []
  const running = new Set(ids)
  const open = drawnOrder(list).filter(x => x.status !== 'completed')
  const ownerOf = (x: PaneTask) => (x.owner !== undefined && running.has(x.owner) ? [x.owner] : [])
  const owners = new Set(open.flatMap(ownerOf))
  const blocks = open
    .map(task => ({ task, agents: [...ownerOf(task), ...ids.filter(id => all[id]!.taskId === task.id && !owners.has(id))] }))
    .filter(b => b.agents.length > 0)
  const placed = new Set(blocks.flatMap(b => b.agents))
  return [...blocks, ...ids.filter(id => !placed.has(id)).map(id => ({ agents: [id] }))]
}
