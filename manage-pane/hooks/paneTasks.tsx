import type { PaneAgent, PaneTask } from '../types'
import { cells, headFit } from './strings'
import { type Draw, drawnOrder, MARK } from './tasks'
import { workingOf } from './working'

// The terminal pane's Task section: each open task in one row, those in progress first; the completed are
// only in the rule's count. A task running subagents work is a button into their conversations, as their
// own rows under the prompt are (./agentRow.tsx), which say all else of them. Plain values in, no `$`.

export type TaskRow = { key: string; mark: string; id?: string; subject: string; isLive: boolean; agents: string[] }

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// The open tasks, then the running agents no open task holds, each by its description.
export const taskRows = (list: readonly PaneTask[], all: Readonly<Record<string, PaneAgent>>): TaskRow[] => {
  const blocks = workingOf(list, all)
  const open = drawnOrder(list).filter(x => x.status !== 'completed')
  return [
    ...[...open.filter(x => x.status === 'in_progress'), ...open.filter(x => x.status !== 'in_progress')].map(x => ({
      key: x.id,
      mark: MARK[x.status],
      id: x.id,
      subject: flat(x.subject),
      isLive: x.status === 'in_progress',
      agents: blocks.find(b => b.task?.id === x.id)?.agents ?? [],
    })),
    ...blocks
      .filter(b => b.task === undefined)
      .map(b => ({ key: b.agents[0]!, mark: MARK.in_progress, subject: flat(all[b.agents[0]!]!.description), isLive: true, agents: b.agents })),
  ]
}

// `◐ #3 Fix the parser`; `▶` for the task whose agent's conversation the main view shows. A press shows the
// row's first agent, then each next one, then the main conversation.
export const taskRowsTree = ({ Box, Text, Button }: Draw, rows: readonly TaskRow[], o: { columns: number; viewed?: string }, onView?: (id: string | undefined) => unknown) => (
  <Box key="pane-tasks" flexDirection="column">
    {rows.map(r => {
      const isViewed = o.viewed !== undefined && r.agents.includes(o.viewed)
      const id = r.id === undefined ? '' : `#${r.id} `
      const line = (
        <Text key={`task-line:${r.key}`} wrap="truncate-end">
          <Text color={isViewed ? 'cyan' : r.isLive ? 'yellow' : 'white'}>{isViewed ? '▶' : r.mark} </Text>
          <Text dimColor>{id}</Text>
          <Text weight={r.isLive ? 'bold' : undefined}>{headFit(r.subject, Math.max(1, o.columns - 2 - cells(id)))}</Text>
        </Text>
      )
      if (r.agents.length === 0) return line
      const next = r.agents[o.viewed === undefined ? 0 : r.agents.indexOf(o.viewed) + 1]
      return (
        <Button key={`task-open:${r.key}`} plain onPress={() => onView?.(next)}>
          {line}
        </Button>
      )
    })}
  </Box>
)
