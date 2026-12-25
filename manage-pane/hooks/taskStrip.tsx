import type { PaneTask } from '../types'
import { cells, headFit, type Strings } from './strings'
import { type Draw, drawnOrder, MARK } from './tasks'

// The session's tasks as one row under the prompt (the terminal's StatusLine site, which takes Box,
// Text and Link only: nothing here is pressed). Plain values in, no `$`.

// With more than one task open, a subject takes at most this many cells, so the next ones show too.
const SUBJECT_CELLS = 32
// A subject cut under this many cells says nothing: its task is counted in `+N` instead.
const SUBJECT_MIN = 8
const GAP = '  '

export type StripItem = { id: string; mark: string; subject: string; isLive: boolean }

// `Task 2/6  ◐ #3  ◐ #4 Unfold the checklist  ○ #5 Fix the docs  +1` in at most `columns` cells: the tasks
// in progress, then the pending ones, each in the order the pane draws them. The completed ones are
// only in the count, the open ones that find no room in `more`. One of `numbered` is its number alone:
// the row of the agent working it, right under this one, says the rest. Undefined with no task at all.
export const stripParts = (s: Strings, list: readonly PaneTask[], columns: number, numbered: ReadonlySet<string> = new Set()) => {
  if (list.length === 0) return undefined
  const open = drawnOrder(list).filter(x => x.status !== 'completed')
  const ordered = [...open.filter(x => x.status === 'in_progress'), ...open.filter(x => x.status !== 'in_progress')]
  const count = `${list.length - open.length}/${list.length}`
  let room = columns - cells(`${s.sections.task} ${count}`)
  const items: StripItem[] = []
  const named = ordered.filter(x => !numbered.has(x.id)).length
  for (const x of ordered) {
    const after = ordered.length - items.length - 1
    // Room kept for the `+N` of the tasks after this one.
    const kept = after > 0 ? cells(`${GAP}+${after}`) : 0
    const lead = cells(`${GAP}${MARK[x.status]} #${x.id} `)
    if (numbered.has(x.id)) {
      if (lead - 1 > room - kept) break
      items.push({ id: x.id, mark: MARK[x.status], subject: '', isLive: x.status === 'in_progress' })
      room -= lead - 1
      continue
    }
    const flat = x.subject.replace(/\s+/g, ' ').trim()
    const want = Math.min(cells(flat), named > 1 ? SUBJECT_CELLS : Infinity)
    const got = Math.min(want, room - kept - lead)
    if (got < Math.min(want, SUBJECT_MIN)) break
    const subject = headFit(flat, got)
    items.push({ id: x.id, mark: MARK[x.status], subject, isLive: x.status === 'in_progress' })
    room -= lead + cells(subject)
  }
  return { count, items, more: ordered.length - items.length }
}

export const stripTree = ({ Box, Text }: Pick<Draw, 'Box' | 'Text'>, s: Strings, list: readonly PaneTask[], isLit: boolean, columns: number, numbered?: ReadonlySet<string>) => {
  const p = stripParts(s, list, columns, numbered)
  if (p === undefined) return undefined
  return (
    <Box key="task-strip">
      <Text wrap="truncate-end">
        <Text bold>{s.sections.task}</Text>
        <Text dimColor> {p.count}</Text>
        {p.items.map(x => (
          <Text key={`strip-task:${x.id}`}>
            {GAP}
            <Text color={x.isLive ? 'yellow' : 'white'} dimColor={x.isLive && !isLit}>
              {x.mark}
            </Text>
            <Text dimColor> #{x.id}</Text>
            {x.subject !== '' && <Text weight={x.isLive ? 'bold' : undefined}> {x.subject}</Text>}
          </Text>
        ))}
        {p.more > 0 && <Text dimColor>{`${GAP}+${p.more}`}</Text>}
      </Text>
    </Box>
  )
}
