import type { PaneAgent, PaneCall } from '../types'
import { tilde } from './agents'
import { dirLabel, elapsed, modelLabel, tokensLabel, toolLabel } from './agentsTree'
import { isUnder, slashed } from './platform'
import { cells, headFit, type Strings, tailFit } from './strings'
import type { Draw } from './tasks'

// A running subagent's row under the terminal's prompt, drawn whole: its name in its definition's
// colour, its words, then its directory, the model, the context share with its tokens, the calls, the cost and the clock,
// each in a column and a colour of its own, and last the call it is on. Claude Code draws the pointer and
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
  /** The directory it works in: its own (a worktree), else the session's. */
  cwd?: string
  tokenCount: number
  cost?: { usd: number; hasUnknownPrice?: true }
}

export type RowPart = { text: string; color?: string; isDim?: boolean; isBold?: boolean }

// The room between two parts, a dot in its middle: the least, and the most a wide row gives it.
const GAP_MIN = 3
const GAP_MAX = 5
const NAME_GAP = 2
// The most a name's column takes, connector included: a longer name is cut.
const NAME_MAX = 24
// The least of its own words a row keeps, and the most it gets: past that the call has the rest.
const WORDS_MIN = 22
const WORDS_MAX = 48
// The least room set aside for a call, and what it gets of the spare cells before anything else, for a path.
const CALL_MIN = 16
const CALL_FIRST = 16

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

// A file by its path from the directory the agent works in, one outside it by its whole path, a home as `~`.
const fileText = (path: string, cwd: string | undefined) =>
  flat(cwd !== undefined && path !== slashed(cwd) && isUnder(path, cwd) ? path.slice(slashed(cwd).length).replace(/^\//, '') : tilde(path))

// `▸ Read hooks/pane.tsx 8s` while a call is out, `✓ Read hooks/pane.tsx` once it returned; the time is
// never cut, and a path is cut from its start, so the file's name stays.
const callText = (a: PaneAgent | undefined, cwd: string | undefined, now: number, room: number) => {
  const c = a?.recent[0]
  if (c === undefined) return ''
  const time = c.isCalling && c.startedAt !== undefined ? ` ${elapsed(now - c.startedAt)}` : ''
  return `${whatText(c, cwd, room - cells(time))}${time}`
}

const whatText = (c: PaneCall, cwd: string | undefined, room: number) => {
  const head = `${c.isCalling ? '▸' : '✓'} ${toolLabel(c.tool)}`
  const left = room - cells(head) - 1
  return c.path === undefined || left < 2 ? headFit(flat(`${head} ${c.target}`), room) : `${head} ${tailFit(fileText(c.path, cwd), left)}`
}

// `2m 24s`: the seconds go once it has run for an hour.
const clockText = (x: RowAgent, now: number) => {
  const s = Math.max(0, Math.floor((now - x.startTime) / 1000))
  const m = Math.floor(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m > 0 ? `${m}m ${s % 60}s` : `${s}s`
}

// `ctx 23% (46.0k)`: the tokens used and their share of the window, or the tokens alone where it is unknown.
// Dim but for the share, whose colour says how full the window is.
const contextParts = (x: RowAgent): RowPart[] => {
  const tokens = tokensLabel({ tokens: x.tokenCount })?.toLowerCase()
  if (tokens === undefined) return []
  if (x.contextWindowSize === undefined || !(x.contextWindowSize > 0)) return [{ text: tokens, isDim: true }]
  const share = Math.round((x.tokenCount / x.contextWindowSize) * 100)
  return [{ text: 'ctx ', isDim: true }, { text: `${share}%`, color: shareColor(share) }, { text: ` (${tokens})`, isDim: true }]
}

// The name of the directory it works in, or `repo:worktree` anywhere in a worktree Claude Code made
// (`<repo>/.claude/worktrees/<name>`); before the engine says one, where it was spawned.
const placeText = (t: Strings, x: RowAgent, a: PaneAgent | undefined) => {
  const path = x.cwd || a?.dir
  if (path === undefined) return a?.isWorktree === true ? t.worktree : ''
  const made = /^(?:.*\/)?([^/]+)\/\.claude\/worktrees\/([^/]+)/.exec(tilde(slashed(path)))
  if (made !== null) return `${made[1]}:${made[2]}`
  const label = dirLabel(path)
  return label.split('/').filter(s => s !== '').at(-1) ?? label
}

const gapText = (n: number) => `${' '.repeat(Math.floor((n - 1) / 2))}·${' '.repeat(Math.ceil((n - 1) / 2))}`

// ---- the row ----

// The columns between the words and the call, each as wide as what it usually holds (longer is cut), in
// the order they are drawn; the row leaves them out from the last of `KEEP_ORDER` on as it narrows.
const SLOTS = { place: 24, model: 17, context: 16, calls: 10, cost: 7, time: 7 } as const
type Fact = keyof typeof SLOTS
const DRAW_ORDER: readonly Fact[] = ['place', 'model', 'context', 'calls', 'cost', 'time']
const KEEP_ORDER: readonly Fact[] = ['time', 'context', 'model', 'place', 'calls', 'cost']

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
// `reviewer  #3 Fix the parser · app · Opus 5.6:high · ctx 23% (46.0k) · 32 calls · $0.41 · 2m 14s · ▸ Read hooks/pane.tsx 8s`
// Every column's place follows from `columns` and `nameRoom` (the widest name among the rows) alone, never
// from what a row says, so rows line up; a part longer than its column is cut, one not known yet leaves it
// blank. A wide row gives the call CALL_FIRST more, widens the gaps to GAP_MAX, then the words, and the call takes the rest. Too narrow for
// all of it, a row leaves out the cost, the calls, the directory, the model and the context share, in that order.
// Undefined where there is no room for the clock and the call, or once the agent no longer runs: the row is then Claude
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
  let left = o.columns - nameEnd - NAME_GAP - WORDS_MIN - GAP_MIN - CALL_MIN
  if (left < GAP_MIN + SLOTS.time) return undefined
  const kept = new Set<Fact>()
  for (const id of KEEP_ORDER) {
    if (GAP_MIN + SLOTS[id] > left) break
    kept.add(id)
    left -= GAP_MIN + SLOTS[id]
  }
  const first = Math.min(CALL_FIRST, left)
  left -= first
  const gaps = kept.size + 1
  const gap = Math.min(GAP_MAX, GAP_MIN + Math.floor(left / gaps))
  left -= (gap - GAP_MIN) * gaps
  const more = Math.min(WORDS_MAX - WORDS_MIN, Math.ceil(left / 2))
  const wordsRoom = WORDS_MIN + more
  const callRoom = CALL_MIN + first + left - more

  const model = x.model ?? a?.model ?? ''
  // Never the effort set for it: a model may cap it or take none.
  const effort = x.lastRequest === undefined ? a?.effort : x.lastRequest.effort
  const level = effort === undefined ? '' : `:${effort}`
  const facts: Record<Fact, RowPart[]> = {
    place: [{ text: placeText(t, x, a), color: '#f59e0b' }],
    model: [{ text: model === '' ? level.slice(1) : `${headFit(modelLabel(model), SLOTS.model - cells(level))}${level}`, color: 'cyan' }],
    context: contextParts(x),
    calls: [{ text: a === undefined || a.calls === 0 ? '' : t.agentCalls(a.calls), color: 'blue' }],
    cost: [{ text: costLabel(x.cost), color: 'magenta' }],
    time: [{ text: clockText(x, o.now), isDim: true }],
  }
  // A part in its column; an empty one leaves the column and the gap before it blank.
  const slot = (of: readonly RowPart[], w: number): RowPart[] => {
    let room = w
    const shown = of.flatMap(p => {
      const text = headFit(p.text, room)
      room -= cells(text)
      return text === '' ? [] : [{ ...p, text }]
    })
    return shown.length === 0 ? [{ text: ' '.repeat(gap + w) }] : [{ text: gapText(gap), isDim: true }, ...shown, { text: ' '.repeat(room) }]
  }
  const under = belowText(o.below ?? 0)
  const name = `${headFit(x.name ?? x.type, Math.max(1, nameEnd - indent - cells(under)))}${under}`
  const words = headFit(rowWords(x, a), wordsRoom)
  return [
    { text: name, color: o.color, isBold: true },
    { text: `${' '.repeat(Math.max(0, nameEnd - indent - cells(name)) + NAME_GAP)}${words}${' '.repeat(wordsRoom - cells(words))}` },
    ...DRAW_ORDER.filter(id => kept.has(id)).flatMap(id => slot(facts[id], SLOTS[id])),
    ...slot([{ text: callText(a, x.cwd || a?.dir, o.now, callRoom), color: a?.recent[0]?.isCalling === true ? 'yellow' : 'green' }], callRoom),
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
