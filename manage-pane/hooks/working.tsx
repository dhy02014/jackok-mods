import type { PaneAgent, PaneTask } from '../types'
import { callText } from './agentRow'
import { isLiveRun } from './agents'
import { cells, headFit, type Strings } from './strings'
import { type Draw, drawnOrder, MARK } from './tasks'

// The terminal pane's Working section: each open task a running subagent works, by its own subject, with
// the agents on it and the call each is on. The agents' figures are in their rows under the prompt
// (./agentRow.tsx). Drawn only while an agent runs. Plain values in, no `$`.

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

// The tasks whose number stands in a running agent's own row under the prompt.
export const numberedTasks = (blocks: readonly WorkingBlock[], all: Readonly<Record<string, PaneAgent>>): ReadonlySet<string> =>
  new Set(blocks.flatMap(b => (b.task !== undefined && b.agents.some(id => all[id]!.taskId === b.task!.id) ? [b.task.id] : [])))

export const workingCount = (blocks: readonly WorkingBlock[]) => new Set(blocks.flatMap(b => b.agents)).size

const NAME_MAX = 14
const INDENT = 2
const GAP = 2

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

export type WorkingAbout = {
  agents: Readonly<Record<string, PaneAgent>>
  /** The colour of each agent type's name. */
  colors: Readonly<Record<string, string>>
  /** The agent whose conversation the main view shows. */
  viewed?: string
  now: number
  isLit: boolean
  columns: number
  /** One row a task, its first agent named at the right end, where the whole takes too much of the pane. */
  isCompact: boolean
}

// `◐ #3 Fix the parser`, then a row for each agent on it: `  reviewer  ▸ Read pane.tsx 8s`. Pressing an
// agent's row shows its conversation; pressing the one on screen (`▶`) goes back to the main one. Pressing
// the task's row shows its first agent, then each next one, then the main conversation.
export const workingTree = (draw: Draw, t: Strings, blocks: readonly WorkingBlock[], o: WorkingAbout, onView?: (id: string | undefined) => unknown) => {
  const { Box, Text, Button } = draw
  const nameOf = (id: string) => headFit(o.agents[id]!.type, NAME_MAX)
  const nameRoom = Math.max(0, ...blocks.flatMap(b => b.agents).map(id => cells(nameOf(id))))
  const pressed = (key: string, to: string | undefined, row: JSX.Element) => (
    <Button key={key} plain onPress={() => onView?.(to)}>
      {row}
    </Button>
  )
  const head = (b: WorkingBlock, room: number) => {
    const status = b.task?.status ?? 'in_progress'
    const id = b.task === undefined ? '' : `#${b.task.id} `
    const subject = headFit(flat(b.task?.subject ?? o.agents[b.agents[0]!]!.description), Math.max(1, room - cells(`${MARK[status]} ${id}`)))
    const parts = [
      <Text key="mark" color={status === 'in_progress' ? 'yellow' : 'white'} dimColor={status === 'in_progress' && !o.isLit}>
        {MARK[status]}{' '}
      </Text>,
      <Text key="id" dimColor>{id}</Text>,
      <Text key="subject">{subject}</Text>,
    ]
    return { parts, width: cells(`${MARK[status]} ${id}${subject}`) }
  }
  return (
    <Box key="pane-working" flexDirection="column">
      {blocks.map(b => {
        const at = b.task?.id ?? b.agents[0]!
        const next = b.agents[o.viewed === undefined ? 0 : b.agents.indexOf(o.viewed) + 1]
        if (o.isCompact) {
          const id = b.agents.find(x => x === o.viewed) ?? b.agents[0]!
          const more = b.agents.length > 1 ? ` +${b.agents.length - 1}` : ''
          const name = `${o.viewed === id ? '▶ ' : ''}${nameOf(id)}`
          // Not `h`: that is the JSX factory's name.
          const line = head(b, o.columns - GAP - cells(name + more))
          return pressed(
            `working-task:${at}`,
            next,
            <Text wrap="truncate-end">
              {line.parts}
              {' '.repeat(Math.max(0, o.columns - line.width - cells(name + more)))}
              <Text color={o.colors[o.agents[id]!.type]}>{name}</Text>
              <Text dimColor>{more}</Text>
            </Text>,
          )
        }
        return (
          <Box key={`working-block:${at}`} flexDirection="column">
            {pressed(`working-task:${at}`, next, <Text wrap="truncate-end">{head(b, o.columns).parts}</Text>)}
            {b.agents.map(id => {
              const a = o.agents[id]!
              const name = nameOf(id)
              const call = callText(a, o.now, Math.max(1, o.columns - INDENT - nameRoom - GAP))
              return pressed(
                `working-agent:${id}:${at}`,
                o.viewed === id ? undefined : id,
                <Text wrap="truncate-end">
                  <Text color="cyan">{o.viewed === id ? '▶ ' : '  '}</Text>
                  <Text color={o.colors[a.type]} weight="bold">{name}</Text>
                  {' '.repeat(nameRoom - cells(name) + GAP)}
                  <Text color={a.recent[0]?.isCalling === true ? 'yellow' : 'green'}>{call}</Text>
                </Text>,
              )
            })}
          </Box>
        )
      })}
    </Box>
  )
}
