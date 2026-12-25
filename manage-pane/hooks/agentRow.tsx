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
  /** Its last request the API answered: its `effort` is what the model ran at, absent where it takes none. */
  lastRequest?: { effort?: string | number }
  contextWindowSize?: number
  tokenCount: number
  cost?: { usd: number; hasUnknownPrice?: true }
}

// What the row's blanks are made of. Claude Code draws a label's run of white space as one space, which
// would close every column up; the braille blank is as wide, draws nothing and is no white space.
const BLANK = '\u{2800}'
const solid = (s: string) => s.replace(/ {2,}/g, run => BLANK.repeat(run.length))

// The least room between two parts, a dot in its middle.
const GAP_MIN = 3
// Cells kept for the clock and the tokens Claude Code draws at the row's right end, for the gap after
// the name, and for a nested row's connector and its count of agents. A top-level row's count takes its
// cells from the first of these: room kept for it in every row would only widen the last gap.
const NATIVE_RIGHT = 26
const NAME_GAP = 2
const NESTED = 8
// The least of its own words a row keeps, and the least room set aside for a call.
const WORDS_MIN = 22
const CALL_MIN = 16
// The room every row sets aside for its name and words, so that names of different widths move no column.
const HEAD_ROOM = 40
// The cells each gap widens by before the words get more, and the most they get.
const GAP_EASY = 2
const WORDS_MORE = 16

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// An estimate, as `/cost` counts it; `~` where a model's price is not known.
export const costLabel = (cost: RowAgent['cost']) => {
  if (cost === undefined || !(cost.usd > 0)) return ''
  const about = cost.hasUnknownPrice === true ? '~' : ''
  return cost.usd < 0.01 ? `${about}<$.01` : `${about}$${cost.usd < 100 ? cost.usd.toFixed(2) : Math.round(cost.usd)}`
}

// `▸ Read pane.tsx 8s` while a call is out, `✓ Read pane.tsx` once it returned; the time is never cut.
const callText = (a: PaneAgent | undefined, now: number, room: number) => {
  const c = a?.recent[0]
  if (c === undefined) return ''
  const time = c.isCalling && c.startedAt !== undefined ? ` ${elapsed(now - c.startedAt)}` : ''
  return `${headFit(`${c.isCalling ? '▸' : '✓'} ${flat(`${toolLabel(c.tool)} ${c.target}`)}`, room - cells(time))}${time}`
}

const gapText = (n: number) => `${' '.repeat(Math.floor((n - 1) / 2))}·${' '.repeat(Math.ceil((n - 1) / 2))}`

// The columns the row lacks, each as wide as what it usually holds, in the order they are drawn; the
// row leaves them out from the last of `KEEP_ORDER` on as it narrows.
const SLOTS = { model: 17, context: 8, calls: 9, cost: 6 } as const
type Fact = keyof typeof SLOTS
const DRAW_ORDER: readonly Fact[] = ['model', 'context', 'calls', 'cost']
const KEEP_ORDER: readonly Fact[] = ['context', 'model', 'calls', 'cost']

// The row's words: `#3 Fix the parser · Opus 5.6:high · ctx 23% · 32 calls · $0.41 · ▸ Read pane.tsx 8s`
// in what a row `columns` wide leaves beside its name and figures. Each part stands in a column counted
// from the row's right end, with the cells left over shared out between the columns, so rows of one
// width line up whatever their names and words say, and a part not known yet leaves its column blank.
// A part wider than its column takes the cells from the row's own words. Too narrow for all of it, the
// row leaves out the cost, the calls, the model and the context share, in that order, then cuts its own
// words and the call. The words as they came where there is no room to add any, or once the agent no
// longer runs.
export const rowLabel = (t: Strings, x: RowAgent, a: PaneAgent | undefined, o: { now: number; columns: number }) => {
  if (x.status !== 'running') return x.label
  const own = flat(x.label)
  const words = a?.taskId !== undefined && !own.startsWith('#') ? `#${a.taskId} ${own}` : own
  const model = x.model ?? a?.model ?? ''
  // Never the effort set for it: a model may cap it or take none.
  const effort = x.lastRequest === undefined ? a?.effort : x.lastRequest.effort
  const share = x.contextWindowSize !== undefined && x.contextWindowSize > 0 && x.tokenCount > 0 ? `ctx ${Math.round((x.tokenCount / x.contextWindowSize) * 100)}%` : ''
  const facts: Record<Fact, string> = {
    model: [...(model === '' ? [] : [modelLabel(model)]), ...(effort === undefined ? [] : [String(effort)])].join(':'),
    context: share,
    calls: a === undefined || a.calls === 0 ? '' : t.agentCalls(a.calls),
    cost: costLabel(x.cost),
  }
  const hasCall = a?.recent[0] !== undefined
  if (!hasCall && DRAW_ORDER.every(id => facts[id] === '')) return words
  const width = (id: Fact) => Math.max(SLOTS[id], cells(facts[id]))
  const lead = cells(x.name ?? x.type) + NAME_GAP + (x.parentId === undefined ? 0 : NESTED)
  const room = o.columns - NATIVE_RIGHT - GAP_MIN - CALL_MIN
  // What this row has left, and what every row of this width has: only a long name or part tells them apart.
  let left = room - lead - WORDS_MIN
  if (left < 0) return words
  let shared = room - Math.max(HEAD_ROOM, lead + WORDS_MIN)
  const kept = new Set<Fact>()
  for (const id of KEEP_ORDER) {
    if (GAP_MIN + SLOTS[id] > shared || GAP_MIN + width(id) > left) break
    kept.add(id)
    shared -= GAP_MIN + SLOTS[id]
    left -= GAP_MIN + width(id)
  }
  // One share for each gap and one for the call. Past GAP_EASY a share, the words take half, up to WORDS_MORE.
  const shares = kept.size + 2
  const more = Math.min(WORDS_MORE, Math.floor(Math.max(0, shared - GAP_EASY * shares) / 2))
  const extra = Math.floor(Math.max(0, Math.min(shared - more, left)) / shares)
  const gap = GAP_MIN + extra
  const shown = DRAW_ORDER.filter(id => kept.has(id))
  const said = headFit(words, WORDS_MIN + left - shares * extra)
  const pad = ' '.repeat(Math.max(0, WORDS_MIN + left - shares * extra - cells(said)))
  const columns = shown.map(id => (facts[id] === '' ? ' '.repeat(gap + width(id)) : gapText(gap) + facts[id] + ' '.repeat(width(id) - cells(facts[id]))))
  const call = hasCall ? gapText(gap) + callText(a, o.now, CALL_MIN + extra) : ''
  return solid(`${said}${pad}${columns.join('')}${call}`.trimEnd())
}
