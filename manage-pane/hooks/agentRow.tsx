import type { PaneAgent } from '../types'
import { elapsed, modelLabel, toolLabel } from './agentsTree'
import { cells, headFit, type Strings } from './strings'

// What this mod adds to Claude Code's own row for a subagent under the terminal's prompt. The row stays
// Claude Code's: its name, colours, clock, tokens, keys and place. Only the words between the name and
// those figures (`label`) go on past what they said, by the model, the figures the row lacks and, last,
// the call the agent is on: what changes most stands where it moves nothing else. Plain values in, no `$`.

// What the engine says of the agent it asks the row for (`AgentInfo`), as far as the label reads it.
export type RowAgent = {
  type: string
  name?: string
  parentId?: string
  label: string
  status: string
  model?: string
  effort?: string | number
  contextWindowSize?: number
  tokenCount: number
  cost?: { usd: number; hasUnknownPrice?: true }
}

const SEP = ' · '
// Cells kept for the clock and the tokens Claude Code draws at the row's right end, for the gap after
// the name, and for a nested row's connector and its count of agents: the row says none of their widths.
const NATIVE_RIGHT = 26
const NAME_GAP = 2
const NESTED = 8
// The least of its own words a row keeps, and the least and most of a call.
const WORDS_MIN = 22
const CALL_MIN = 16
const CALL_MAX = 48

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// An estimate, as `/cost` counts it; `~` where a model's price is not known.
export const costLabel = (cost: RowAgent['cost']) => {
  if (cost === undefined || !(cost.usd > 0)) return ''
  const about = cost.hasUnknownPrice === true ? '~' : ''
  return cost.usd < 0.01 ? `${about}<$.01` : `${about}$${cost.usd < 100 ? cost.usd.toFixed(2) : Math.round(cost.usd)}`
}

// `▸ Read pane.tsx 8s` while a call is out, `· Read pane.tsx` once it returned; the time is never cut.
const callText = (a: PaneAgent | undefined, now: number, room: number) => {
  const c = a?.recent[0]
  if (c === undefined || room < CALL_MIN) return ''
  const time = c.isCalling && c.startedAt !== undefined ? ` ${elapsed(now - c.startedAt)}` : ''
  return `${headFit(`${c.isCalling ? '▸' : '·'} ${flat(`${toolLabel(c.tool)} ${c.target}`)}`, Math.min(room, CALL_MAX) - cells(time))}${time}`
}

// The row's words: `#3 Fix the parser · Opus 5.6:high · ctx 23% · 32 calls · $0.41 · ▸ Read pane.tsx 8s`
// in what a row `columns` wide leaves beside its name and figures. Too narrow for all of it, it leaves
// out the cost, the calls, the model and the context share, in that order, then cuts its own words and
// the call. The words as they came where there is no room to add any, or once the agent no longer runs.
export const rowLabel = (t: Strings, x: RowAgent, a: PaneAgent | undefined, o: { now: number; columns: number }) => {
  if (x.status !== 'running') return x.label
  const own = flat(x.label)
  const words = a?.taskId !== undefined && !own.startsWith('#') ? `#${a.taskId} ${own}` : own
  const room = o.columns - cells(x.name ?? x.type) - NAME_GAP - NATIVE_RIGHT - (x.parentId === undefined ? 0 : NESTED)
  const call = callText(a, o.now, CALL_MAX)
  const callMin = call === '' ? 0 : cells(SEP) + CALL_MIN
  let left = room - Math.min(cells(words), WORDS_MIN) - callMin
  if (left < 0) return words
  const model = x.model ?? a?.model ?? ''
  const effort = a?.effort ?? x.effort
  const share = x.contextWindowSize !== undefined && x.contextWindowSize > 0 && x.tokenCount > 0 ? `ctx ${Math.round((x.tokenCount / x.contextWindowSize) * 100)}%` : ''
  const facts = {
    model: [...(model === '' ? [] : [modelLabel(model)]), ...(effort === undefined ? [] : [String(effort)])].join(':'),
    context: share,
    calls: a === undefined || a.calls === 0 ? '' : t.agentCalls(a.calls),
    cost: costLabel(x.cost),
  }
  const kept = new Set<keyof typeof facts>()
  for (const id of ['context', 'model', 'calls', 'cost'] as const) {
    if (facts[id] === '') continue
    const w = cells(SEP) + cells(facts[id])
    if (w > left) break
    kept.add(id)
    left -= w
  }
  const said = headFit(words, Math.min(cells(words), WORDS_MIN) + left)
  const used = cells(said) + [...kept].reduce((n, id) => n + cells(SEP) + cells(facts[id]), 0)
  return [said, ...(['model', 'context', 'calls', 'cost'] as const).filter(id => kept.has(id)).map(id => facts[id]), callText(a, o.now, room - used - cells(SEP))]
    .filter(s => s !== '')
    .join(SEP)
}
