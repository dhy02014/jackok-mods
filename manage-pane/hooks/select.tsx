import type { PaneAgent, PaneTask } from '../types'
import type { Strings } from './strings'
import { cells } from './strings'
import type { Draw } from './tasks'
import { drawnOrder } from './tasks'

// The Task section's selection, a view only: which task the person looks at, never a change to it.
// Plain values in, no `$`.

export type SelectMove = 'down' | 'up' | 'clear'

type Key = { key: string; ctrl?: true; shift?: true; meta?: true; action?: string }

// j/k and Down/Up move, Esc clears. A j or k the person bound to an action stays theirs; an arrow
// carries the pane's own scroll action, which the selection takes over.
export const selectMoveOf = (e: Key): SelectMove | undefined => {
  if (e.ctrl === true || e.meta === true || e.shift === true) return undefined
  const isScroll = e.action === undefined || e.action.startsWith('pane:scroll')
  if (e.key === 'escape') return 'clear'
  if ((e.key === 'j' && e.action === undefined) || (e.key === 'down' && isScroll)) return 'down'
  if ((e.key === 'k' && e.action === undefined) || (e.key === 'up' && isScroll)) return 'up'
  return undefined
}

// The task ids the Task section draws, in its order (card groups first; a group's header is no
// stop): the completed ones left out under `[open]`.
export const visibleIds = (list: readonly PaneTask[], isDoneHidden: boolean) =>
  drawnOrder(list).filter(x => !isDoneHidden || x.status !== 'completed').map(x => x.id)

// The selection one step on, held at the ends; from none (or one no longer drawn) the first
// step lands on the first task going down and the last going up.
export const stepSelection = (ids: readonly string[], cur: string | null | undefined, move: 'down' | 'up') => {
  if (ids.length === 0) return undefined
  const at = cur === null || cur === undefined ? -1 : ids.indexOf(cur)
  if (at < 0) return move === 'down' ? ids[0] : ids[ids.length - 1]
  return ids[Math.min(ids.length - 1, Math.max(0, at + (move === 'down' ? 1 : -1)))]
}

// What the pane's key hook does with `e`: undefined passes it on; otherwise it is taken and the
// selection becomes `selected`. `ids` is what the Task section draws, undefined before the terminal drew it.
export const planKey = (e: Key, ids: readonly string[] | undefined, cur: string | null): { selected: string | null } | undefined => {
  const move = selectMoveOf(e)
  if (move === undefined || ids === undefined) return undefined
  if (move === 'clear') return cur !== null && ids.includes(cur) ? { selected: null } : undefined
  const next = stepSelection(ids, cur, move)
  return next === undefined ? undefined : { selected: next }
}

// The selection holds a task's id, or an agent's under Other behind this mark (a task id is digits only).
const AGENT_PICK = 'agent:'
export const pickOfAgent = (id: string) => `${AGENT_PICK}${id}`
export const agentOfPick = (pick: string | null) => (pick?.startsWith(AGENT_PICK) === true ? pick.slice(AGENT_PICK.length) : undefined)

// Enter on a selected agent shows its conversation; on the selected task it shows the conversation of an agent running it: its owner, else the first
// other one, among those the engine lists (`listed`). None while the focus ring moved last
// (`isRingLast`): Enter then presses what the ring is on.
export const enterAgent = (
  e: Key,
  v: { selected: string | null; ids: readonly string[] | undefined; list: readonly PaneTask[]; agents: Readonly<Record<string, PaneAgent>>; listed: Readonly<Record<string, unknown>>; isRingLast: boolean },
): string | undefined => {
  if (e.key !== 'return' || e.ctrl === true || e.meta === true || e.shift === true || v.isRingLast) return undefined
  if (v.selected === null || v.ids?.includes(v.selected) !== true) return undefined
  const isOpenable = (id: string) => v.agents[id]?.isRunning === true && v.listed[id] !== undefined
  const agent = agentOfPick(v.selected)
  if (agent !== undefined) return isOpenable(agent) ? agent : undefined
  const task = v.list.find(x => x.id === v.selected)
  if (task === undefined) return undefined
  const others = Object.entries(v.agents).flatMap(([id, a]) => (a.taskId === task.id && id !== task.owner ? [id] : []))
  return [...(task.owner === undefined ? [] : [task.owner]), ...others].find(isOpenable)
}

// `text` cut into lines of at most `width` cells, at spaces where it can, inside a word too long for a line.
export const wrapCells = (text: string, width: number) => {
  const room = Math.max(1, width)
  const lines: string[] = []
  let line = ''
  const push = () => {
    if (line !== '') lines.push(line)
    line = ''
  }
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    if (word === '') continue
    const joined = line === '' ? word : `${line} ${word}`
    if (cells(joined) <= room) {
      line = joined
      continue
    }
    push()
    for (const ch of word) {
      if (cells(line + ch) > room) push()
      line += ch
    }
  }
  push()
  return lines
}

export const INDENT = '  '

// Under the selected task's line: its full subject wrapped to `columns`, then one dim line with
// its owner and the tasks it blocks or waits on, when it has any.
export const selectedBlock = ({ Box, Text }: Draw, s: Strings, task: PaneTask, columns: number) => {
  const facts = [
    ...(task.owner !== undefined ? [s.selectedOwner(task.owner)] : []),
    ...(task.blocks.length > 0 ? [s.selectedBlocks(task.blocks)] : []),
    ...(task.blockedBy.length > 0 ? [s.selectedBlockedBy(task.blockedBy)] : []),
  ]
  return (
    <Box key={`pane-selected:${task.id}`} flexDirection="column">
      {wrapCells(task.subject, columns - INDENT.length).map((line, i) => (
        <Text key={`pane-selected-subject:${i}`} wrap="truncate-end">
          {INDENT}
          {line}
        </Text>
      ))}
      {facts.length > 0 && (
        <Text key="pane-selected-facts" wrap="truncate-end" dimColor>
          {INDENT}
          {facts.join('; ')}
        </Text>
      )}
    </Box>
  )
}
