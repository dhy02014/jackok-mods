import type { PaneAgent } from '../types'
import { taskMarkOf } from './agents'
import { dirLabel, elapsed, modelLabel, tokensLabel, toolLabel } from './agentsTree'
import { cells, headFit, type Strings, tailFit } from './strings'
import type { Draw } from './tasks'

// One subagent as one row of Claude Code's own list under the terminal's prompt: what it is for, the
// call it is on and for how long, then its figures. Each part has a slot whose width follows from the
// row's columns alone, so a part that changes never moves or covers the next one, and the rows of
// several agents line up. Claude Code draws the pointer and the bullet before it, and keeps the keys
// that open and stop the agent. Plain values in, no `$`.

// What the engine says of the agent it asks the row for (`AgentInfo`), as far as the row reads it.
export type RowAgent = {
  type: string
  name?: string
  kind: string
  description: string
  label: string
  status: string
  startTime: number
  cwd?: string
  model?: string
  effort?: string | number
  contextWindowSize?: number
  tokenCount: number
  cost?: { usd: number; hasUnknownPrice?: true }
}

export type SlotId = 'type' | 'what' | 'call' | 'time' | 'context' | 'calls' | 'cost' | 'model' | 'dir'

const GAP = 2
const TYPE_CELLS = 14
const CALL_CELLS = 26
// A nested row keeps at least this much of a slot it takes its indent from.
const SLOT_MIN = 6
// The slots a wider row adds, the most useful first; a row too narrow for one has none after it either.
const OPTIONAL: readonly (readonly [SlotId, number])[] = [['time', 6], ['what', 22], ['context', 8], ['model', 17], ['calls', 9], ['cost', 7], ['dir', 18]]
const ORDER: readonly SlotId[] = ['type', 'what', 'call', 'time', 'context', 'calls', 'cost', 'model', 'dir']
// Who takes the cells left over, up to how many: past these the row ends short of the edge.
const GROWTH: readonly (readonly [SlotId, number])[] = [['call', 32], ['what', 36], ['call', 48], ['type', 20]]
const RIGHT: ReadonlySet<SlotId> = new Set(['time', 'context', 'calls', 'cost'])

// The slots of a row `columns` wide, left to right. A nested row stands `indent` cells further in and
// gives them up in its description (else its call), so its figures stay under the others'.
export const rowSlots = (columns: number, indent = 0): { id: SlotId; width: number }[] => {
  const width = new Map<SlotId, number>()
  if (columns < TYPE_CELLS + GAP + CALL_CELLS) {
    const type = Math.min(TYPE_CELLS, Math.max(0, Math.floor((columns - GAP) * 0.4)))
    width.set('type', type)
    width.set('call', Math.max(0, columns - GAP - type - indent))
  } else {
    width.set('type', TYPE_CELLS).set('call', CALL_CELLS)
    let room = columns - TYPE_CELLS - GAP - CALL_CELLS
    for (const [id, w] of OPTIONAL) {
      if (room < GAP + w) break
      width.set(id, w)
      room -= GAP + w
    }
    for (const [id, most] of GROWTH) {
      const now = width.get(id)
      if (now === undefined) continue
      const more = Math.max(0, Math.min(room, most - now))
      width.set(id, now + more)
      room -= more
    }
    let owed = indent
    for (const id of ['what', 'call', 'type'] as const) {
      const now = width.get(id)
      if (now === undefined) continue
      const less = Math.min(owed, Math.max(0, now - SLOT_MIN))
      width.set(id, now - less)
      owed -= less
    }
  }
  return ORDER.flatMap(id => (width.has(id) ? [{ id, width: width.get(id)! }] : []))
}

export type RowPart = { text: string; color?: string; isDim?: boolean; isBold?: boolean }

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// A call out for this long is worth a look: its time turns yellow.
const SLOW_MS = 60_000

// The state the row says instead of a call, and its colour.
const stateOf = (t: Strings, status: string): RowPart | undefined => {
  const s = t.agentStates
  if (status === 'waiting') return { text: s.waiting, color: 'yellow' }
  if (status === 'idle') return { text: s.idle, isDim: true }
  if (status === 'pending') return { text: s.starting, isDim: true }
  if (status === 'completed') return { text: s.done, color: 'green' }
  if (status === 'failed') return { text: s.failed, color: 'red' }
  if (status === 'killed') return { text: s.stopped, color: 'red' }
  return undefined
}

// `▸ Read pane.tsx 8s` while a call is out, `· Read pane.tsx` once it returned and the agent thinks.
const callParts = (t: Strings, x: RowAgent, a: PaneAgent | undefined, now: number, width: number): RowPart[] => {
  const state = stateOf(t, x.status)
  if (state !== undefined) return [{ ...state, text: headFit(state.text, width) }]
  const c = a?.recent[0]
  if (c === undefined) {
    const label = flat(x.label)
    return [{ text: headFit(label === '' || label === flat(x.description) ? t.agentStates.starting : label, width), isDim: true }]
  }
  const ms = c.startedAt === undefined ? undefined : now - c.startedAt
  const time = c.isCalling && ms !== undefined ? ` ${elapsed(ms)}` : ''
  const mark = headFit(c.isCalling ? '▸ ' : '· ', width)
  const doing = headFit(flat(`${toolLabel(c.tool)} ${c.target}`), Math.max(0, width - cells(mark) - cells(time)))
  return [
    { text: mark, color: c.isCalling ? 'yellow' : 'green', isDim: !c.isCalling },
    { text: doing, isDim: !c.isCalling },
    ...(time !== '' && cells(mark) + cells(doing) + cells(time) <= width ? [{ text: time, ...(ms! >= SLOW_MS ? { color: 'yellow' } : { isDim: true }) }] : []),
  ]
}

// An estimate, as `/cost` counts it; `~` where a model's price is not known.
export const costLabel = (cost: RowAgent['cost']) => {
  if (cost === undefined || !(cost.usd > 0)) return ''
  const about = cost.hasUnknownPrice === true ? '~' : ''
  return cost.usd < 0.01 ? `${about}<$.01` : `${about}$${cost.usd < 100 ? cost.usd.toFixed(2) : Math.round(cost.usd)}`
}

// The share of the context window used, or the tokens where the window is unknown.
const contextPart = (x: RowAgent): RowPart => {
  if (!(x.tokenCount > 0)) return { text: '' }
  if (x.contextWindowSize === undefined || !(x.contextWindowSize > 0)) return { text: tokensLabel({ tokens: x.tokenCount }) ?? '', isDim: true }
  const share = Math.round((x.tokenCount / x.contextWindowSize) * 100)
  return { text: `ctx ${share}%`, ...(share >= 80 ? { color: 'yellow' } : { isDim: true }) }
}

// The row's parts, in all exactly its slots' width: each slot's text cut to it and padded.
export const rowParts = (
  t: Strings,
  x: RowAgent,
  a: PaneAgent | undefined,
  o: { now: number; columns: number; indent?: number; below?: number },
): RowPart[] => {
  const slots = rowSlots(o.columns, o.indent)
  const partsOf = (id: SlotId, width: number): RowPart[] => {
    if (id === 'type') {
      const count = (o.below ?? 0) > 0 ? ` (+${o.below})` : ''
      const name = x.kind === 'in_process_teammate' ? (x.name ?? x.type) : x.type
      return [{ text: headFit(`${headFit(name, Math.max(1, width - cells(count)))}${count}`, width), color: 'magenta', isBold: true }]
    }
    if (id === 'what') {
      const task = a?.taskId === undefined ? '' : `#${a.taskId} `
      return [{ text: headFit(`${task}${flat(taskMarkOf(x.description).rest)}`, width) }]
    }
    if (id === 'call') return callParts(t, x, a, o.now, width)
    if (id === 'time') {
      const end = a !== undefined && !a.isRunning ? (a.endedAt ?? o.now) : o.now
      return [{ text: headFit(elapsed(end - (a?.startedAt ?? x.startTime)), width), isDim: true }]
    }
    if (id === 'context') {
      const p = contextPart(x)
      return [{ ...p, text: headFit(p.text, width) }]
    }
    if (id === 'calls') return [{ text: a === undefined || a.calls === 0 ? '' : headFit(t.agentCalls(a.calls), width), isDim: true }]
    if (id === 'cost') return [{ text: headFit(costLabel(x.cost), width), isDim: true }]
    if (id === 'model') {
      const id = x.model ?? a?.model ?? ''
      const effort = a?.effort ?? x.effort
      return [{ text: headFit([...(id === '' ? [] : [modelLabel(id)]), ...(effort === undefined ? [] : [String(effort)])].join(':'), width), color: 'cyan', isDim: true }]
    }
    return [{ text: x.cwd === undefined ? '' : tailFit(dirLabel(x.cwd), width), color: 'blue' }]
  }
  return slots.flatMap(({ id, width }, i) => {
    const parts = partsOf(id, width)
    const pad = { text: ' '.repeat(Math.max(0, width - parts.reduce((n, p) => n + cells(p.text), 0))) }
    const slot = RIGHT.has(id) ? [pad, ...parts] : [...parts, pad]
    return (i === 0 ? slot : [{ text: ' '.repeat(GAP) }, ...slot]).filter(p => p.text !== '')
  })
}

export const agentRowTree = ({ Text }: Pick<Draw, 'Text'>, parts: readonly RowPart[]) => (
  <Text key="agent-row" wrap="truncate-end">
    {parts.map((p, i) => (
      <Text key={`agent-part:${i}`} color={p.color} dimColor={p.isDim === true} weight={p.isBold === true ? 'bold' : undefined}>
        {p.text}
      </Text>
    ))}
  </Text>
)

// Where `id` stands among the agents with a row: how many of them it is under, and how many are under it.
export const nestOf = (id: string, list: readonly { id: string; parentId?: string; hasRow?: boolean }[]) => {
  const rows = new Map(list.filter(x => x.hasRow !== false).map(x => [x.id, x.parentId]))
  const above = (from: string) => {
    const seen: string[] = []
    for (let at = rows.get(from); at !== undefined && rows.has(at) && !seen.includes(at); at = rows.get(at)) seen.push(at)
    return seen
  }
  return { depth: above(id).length, below: [...rows.keys()].filter(x => x !== id && above(x).includes(id)).length }
}
