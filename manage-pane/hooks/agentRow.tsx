import type { PaneAgent } from '../types'
import { elapsed, modelLabel, tokensLabel, toolLabel } from './agentsTree'
import { cells, headFit, type Strings } from './strings'
import type { Draw } from './tasks'

// A running subagent's row under the terminal's prompt, drawn whole: its name in its definition's
// colour, its words, the model and the figures each in a column and a colour of its own, the call it is
// on, then the clock and the tokens as Claude Code's own row has them. Claude Code draws the pointer and
// the bullet before it and keeps the keys that open and stop the agent. Plain values in, no `$`.

// What the engine says of the agent it asks the row for (`AgentInfo`), as far as the row reads it.
export type RowAgent = {
  type: string
  name?: string
  label: string
  status: string
  startTime: number
  model?: string
  /** Its last request the API answered: its `effort` is what the model ran at, absent where it takes none. */
  lastRequest?: { effort?: string | number }
  contextWindowSize?: number
  tokenCount: number
  cost?: { usd: number; hasUnknownPrice?: true }
}

export type RowPart = { text: string; color?: string; isDim?: boolean; isBold?: boolean }

// The room between two parts, a dot in its middle: the least, and the most a wide row gives it.
const GAP_MIN = 3
const GAP_MAX = 5
// The room of the clock and the tokens at the row's right end, the gap before them included.
const FIGURES = 26
const NAME_GAP = 2
// The most a name's column takes, connector included: a longer name is cut.
const NAME_MAX = 24
// The least of its own words a row keeps, and the most it gets: past that the call has the rest.
const WORDS_MIN = 22
const WORDS_MAX = 48
// The least room set aside for a call.
const CALL_MIN = 16

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// ---- colours ----

// The colours an agent definition may name, as the terminal draws them.
const AGENT_COLORS: Readonly<Record<string, string>> = {
  red: 'red',
  blue: 'blue',
  green: 'green',
  yellow: 'yellow',
  cyan: 'cyan',
  purple: '#a78bfa',
  orange: '#f59e0b',
  pink: '#f472b6',
}

// The colour of an agent's name: its definition's, else one its type always gets.
export const agentColor = (type: string, named?: string) => {
  const own = named === undefined || !Object.hasOwn(AGENT_COLORS, named) ? undefined : AGENT_COLORS[named]
  if (own !== undefined) return own
  const all = Object.values(AGENT_COLORS)
  return all[[...type].reduce((n, ch) => (n * 31 + (ch.codePointAt(0) ?? 0)) % 9973, 0) % all.length]!
}

const shareColor = (share: number) => (share >= 90 ? 'red' : share >= 80 ? 'yellow' : 'green')

// ---- texts ----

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

// `2m 24s · ↓ 156.7k tokens`: the seconds go once it has run for an hour.
const figuresText = (x: RowAgent, now: number) => {
  const s = Math.max(0, Math.floor((now - x.startTime) / 1000))
  const m = Math.floor(s / 60)
  const clock = m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m > 0 ? `${m}m ${s % 60}s` : `${s}s`
  const tokens = tokensLabel({ tokens: x.tokenCount })
  return tokens === undefined ? clock : `${clock} · ↓ ${tokens.toLowerCase()} tokens`
}

const gapText = (n: number) => `${' '.repeat(Math.floor((n - 1) / 2))}·${' '.repeat(Math.ceil((n - 1) / 2))}`

// ---- the row ----

// The columns between the words and the call, each as wide as what it usually holds (longer is cut), in
// the order they are drawn; the row leaves them out from the last of `KEEP_ORDER` on as it narrows.
const SLOTS = { model: 17, context: 16, calls: 10, cost: 7 } as const
type Fact = keyof typeof SLOTS
const DRAW_ORDER: readonly Fact[] = ['model', 'context', 'calls', 'cost']
const KEEP_ORDER: readonly Fact[] = ['context', 'model', 'calls', 'cost']

// The row's own words, behind the number of the task it works.
export const rowWords = (x: RowAgent, a: PaneAgent | undefined) => {
  const own = flat(x.label)
  return a?.taskId !== undefined && !own.startsWith('#') ? `#${a.taskId} ${own}` : own
}

// How many cells an agent's name takes, its connector (two a level) and its count of agents included.
export const nameCells = (x: { type: string; name?: string }, nest: { depth: number; below: number }) =>
  nest.depth * 2 + cells(x.name ?? x.type) + cells(belowText(nest.below))

const belowText = (n: number) => (n > 0 ? ` (+${n})` : '')

// The row's parts, in all exactly as wide as the row:
// `reviewer  #3 Fix the parser · Opus 5.6:high · ctx 23% (46.0k) · 32 calls · $0.41 · ▸ Read pane.tsx 8s   2m 14s · ↓ 46.0k tokens`
// Every column's place follows from `columns` and `nameRoom` (the widest name among the rows) alone, never
// from what a row says, so rows line up; a part longer than its column is cut, one not known yet leaves it
// blank. A wide row widens the gaps to GAP_MAX, then the words, and the call takes the rest. Too narrow for
// all of it, a row leaves out the cost, the calls, the model and the context share, in that order.
// Undefined where there is no room for the call, or once the agent no longer runs: the row is then Claude
// Code's. `indent`: the cells a nested row's connector takes. `below`: how many agents run under this one.
export const rowParts = (
  t: Strings,
  x: RowAgent,
  a: PaneAgent | undefined,
  o: { now: number; columns: number; color: string; nameRoom?: number; indent?: number; below?: number },
): RowPart[] | undefined => {
  if (x.status !== 'running') return undefined
  const indent = o.indent ?? 0
  const own = nameCells(x, { depth: 0, below: o.below ?? 0 }) + indent
  const nameEnd = Math.min(NAME_MAX, Math.max(own, o.nameRoom ?? 0))
  let left = o.columns - nameEnd - NAME_GAP - WORDS_MIN - GAP_MIN - CALL_MIN - FIGURES
  if (left < 0) return undefined
  const kept = new Set<Fact>()
  for (const id of KEEP_ORDER) {
    if (GAP_MIN + SLOTS[id] > left) break
    kept.add(id)
    left -= GAP_MIN + SLOTS[id]
  }
  const gaps = kept.size + 1
  const gap = Math.min(GAP_MAX, GAP_MIN + Math.floor(left / gaps))
  left -= (gap - GAP_MIN) * gaps
  const more = Math.min(WORDS_MAX - WORDS_MIN, Math.ceil(left / 2))
  const wordsRoom = WORDS_MIN + more
  const callRoom = CALL_MIN + left - more

  const model = x.model ?? a?.model ?? ''
  // Never the effort set for it: a model may cap it or take none.
  const effort = x.lastRequest === undefined ? a?.effort : x.lastRequest.effort
  const level = effort === undefined ? '' : `:${effort}`
  const share = x.contextWindowSize !== undefined && x.contextWindowSize > 0 && x.tokenCount > 0 ? Math.round((x.tokenCount / x.contextWindowSize) * 100) : undefined
  const facts: Record<Fact, RowPart> = {
    model: { text: model === '' ? level.slice(1) : `${headFit(modelLabel(model), SLOTS.model - cells(level))}${level}`, color: 'cyan' },
    context: share === undefined ? { text: '' } : { text: `ctx ${share}% (${tokensLabel({ tokens: x.tokenCount })?.toLowerCase()})`, color: shareColor(share) },
    calls: { text: a === undefined || a.calls === 0 ? '' : t.agentCalls(a.calls), color: 'blue' },
    cost: { text: costLabel(x.cost), color: 'magenta' },
  }
  // A part in its column; an empty one leaves the column and the gap before it blank.
  const slot = (p: RowPart, w: number): RowPart[] => {
    const text = headFit(p.text, w)
    return text === '' ? [{ text: ' '.repeat(gap + w) }] : [{ text: gapText(gap), isDim: true }, { ...p, text }, { text: ' '.repeat(w - cells(text)) }]
  }
  const under = belowText(o.below ?? 0)
  const name = `${headFit(x.name ?? x.type, Math.max(1, nameEnd - indent - cells(under)))}${under}`
  const words = headFit(rowWords(x, a), wordsRoom)
  const figures = headFit(figuresText(x, o.now), FIGURES - 1)
  return [
    { text: name, color: o.color, isBold: true },
    { text: `${' '.repeat(Math.max(0, nameEnd - indent - cells(name)) + NAME_GAP)}${words}${' '.repeat(wordsRoom - cells(words))}` },
    ...DRAW_ORDER.filter(id => kept.has(id)).flatMap(id => slot(facts[id], SLOTS[id])),
    ...slot({ text: callText(a, o.now, callRoom), color: a?.recent[0]?.isCalling === true ? 'yellow' : 'green' }, callRoom),
    { text: `${' '.repeat(FIGURES - cells(figures))}${figures}`, isDim: true },
  ].filter(p => p.text !== '')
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
