import type { PaneAgent, PaneOwnerRun, PaneTask } from '../types'
import { runOf, short, tilde } from './agents'
import { slashed } from './platform'
import { wrapCells } from './select'
import { cells, headFit, tailFit, type Strings } from './strings'
import { type Draw } from './tasks'

// The subagents' drawing: under the task an agent owns, what it is for and the call it is on
// while it runs, then who ran, on what model and effort, for how long. Their records are ./agents.tsx.

// `mcp__server__tool` reads as `server:tool`, as the state band labels it.
const toolLabel = (name: string) => {
  const m = /^mcp__(.+?)__(.+)$/.exec(name)
  if (m === null) return name
  const server = m[1]!
  const tool = m[2]!
  const serverWords = new Set(server.toLowerCase().split(/[-_]/))
  const kept = tool.split('_').filter(w => !serverWords.has(w.toLowerCase()))
  return short(`${server}:${kept.length > 0 ? kept.join('_') : tool}`, 24)
}

const digitsAtStart = (s: string) => {
  let n = 0
  while (n < s.length && s.charCodeAt(n) >= 48 && s.charCodeAt(n) <= 57) n++
  return s.slice(0, n)
}

// `claude-sonnet-5-5` → `Sonnet 5.5`, wherever the `claude-` part sits in the id. A minor
// version is one or two digits, so the date of `claude-haiku-4-5-20251001` is dropped.
const modelLabel = (id: string) => {
  for (let at = id.indexOf('claude-'); at !== -1; at = id.indexOf('claude-', at + 1)) {
    const [family = '', major = '', minor = ''] = id.slice(at + 'claude-'.length).split('-')
    if (family === '' || family !== family.replace(/[^a-z]/g, '')) continue
    const majorDigits = digitsAtStart(major)
    if (majorDigits === '') continue
    const minorDigits = majorDigits === major ? digitsAtStart(minor) : ''
    const version = minorDigits.length > 0 && minorDigits.length <= 2 ? `${majorDigits}.${minorDigits}` : majorDigits
    return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${version}`
  }
  return id
}

// 42s, 3m12s, 1h05m: how long a finished run took, or a running one has so far.
const elapsed = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`
}

// `✓ explorer Sonnet 5.5:medium 3m12s`: who ran, on what model and effort, for how long;
// model and effort spelled as the state band spells them.
// A run's end mark: ✓ for one that completed (or whose report never came), ✗ for one that failed or was stopped.
const endMark = (a: PaneAgent) => (a.outcome === 'failed' || a.outcome === 'stopped' ? '✗' : '✓')

const finishLabel = (r: PaneOwnerRun, mark = '✓') => {
  const model = r.model !== undefined ? modelLabel(r.model) : undefined
  const run = model !== undefined && r.effort !== undefined ? `${model}:${r.effort}` : (model ?? r.effort)
  return [mark, r.type, run, elapsed(r.ms)].filter(s => s !== undefined).join(' ')
}

// At most the last two segments, a home directory as `~` when the tail starts there:
// `/home/u/work/app` → `~/work/app`, `/a/b/c/d` → `c/d`.
export const dirLabel = (path: string) => {
  const t = tilde(slashed(path))
  const rest = t.split('/').filter(s => s !== '' && s !== '~')
  if (rest.length <= 2) return t
  return rest.slice(-2).join('/')
}

const dirOf = (t: Strings, a: PaneAgent) => (a.dir !== undefined ? dirLabel(a.dir) : a.isWorktree === true ? t.worktree : undefined)

// What the engine counts of an agent it lists: the tokens used, and the model's context window.
export type AgentUse = { tokens: number; window?: number }

// What a draw knows of the agents beyond their records: the time, the engine's counts by agent id,
// whose conversation the main view shows, and what a press that switches it runs (undefined: the main one).
export type AgentsLive = {
  now: number
  uses: Readonly<Record<string, AgentUse>>
  viewed?: string
  /** The agent under Other the selection is on, drawn inverse. */
  picked?: string
  onView?: (id: string | undefined) => unknown
  /** The task the rows are drawn under: an agent on two tasks is drawn twice, and each button needs its own key. */
  at?: string
}

export const usesOf = (list: readonly { id: string; tokenCount: number; contextWindowSize?: number }[]): Record<string, AgentUse> =>
  Object.fromEntries(list.map(a => [a.id, { tokens: a.tokenCount, ...(a.contextWindowSize !== undefined ? { window: a.contextWindowSize } : {}) }]))

// `45.2K 23%`: tokens used and their share of the context window; undefined before the first count,
// the share left out where the window is unknown.
export const tokensLabel = (u: AgentUse | undefined) => {
  if (u === undefined || !(u.tokens > 0)) return undefined
  const n = u.tokens
  const used = n < 1000 ? `${n}` : n < 99_950 ? `${(n / 1000).toFixed(1)}K` : n < 999_500 ? `${Math.round(n / 1000)}K` : `${(n / 1_000_000).toFixed(1)}M`
  return u.window !== undefined && u.window > 0 ? `${used} ${Math.round((n / u.window) * 100)}%` : used
}

// An agent's block as one element, so a follow can bring it into view.
export const agentKey = (id: string) => `pane-agent:${id}`

const under = (at: string | undefined) => (at === undefined ? '' : `:${at}`)
const viewKey = (id: string, at?: string) => `view-agent:${id}${under(at)}`
const backKey = (at?: string) => `view-back${under(at)}`

// The ways back from an agent's conversation, where Claude Code hands a mod no keys and Esc stops the
// agent: a button's own hotkey while the pane has the keyboard, and from the prompt the chord bound to
// an action (ctrl+x b by default), which this button takes only while it is drawn.
const BACK_HOTKEY = 'b'
const BACK_ACTION = 'app:cycleDiffBase'
const backCells = (t: Strings) => cells(`${BACK_HOTKEY}: ${t.viewBack}`)

export const VIEWED_KEY = 'pane-viewed'

// A row of the agent whose conversation the main view shows: `b: back` at its right end returns to the main one.
const viewedRow = ({ Box, Button }: Draw, t: Strings, line: JSX.Element, live: AgentsLive) => (
  <Box key={VIEWED_KEY} justifyContent="space-between">
    <Box flexShrink={1}>{line}</Box>
    <Box flexShrink={0}>
      <Button key={backKey(live.at)} plain hotkey={BACK_HOTKEY} action={BACK_ACTION} label={t.viewBack} onPress={() => live.onView?.(undefined)} />
    </Box>
  </Box>
)

// What a running agent was asked, for how long it has run and its tokens, in rows of at most `room`
// cells: `Fix the parser · 1m12s · 45.2K 23%`, the description wrapped whole and the figures on a row
// of their own when its last row has no room for them. A task line above that shows the same whole
// (`title`: an unmarked dispatch's own task) leaves the figures alone.
const aboutLines = (a: PaneAgent, live: AgentsLive, id: string, room: number, title?: string) => {
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
  const figures = [elapsed(live.now - a.startedAt), tokensLabel(live.uses[id])].filter(s => s !== undefined).join(' · ')
  const what = flat(a.description)
  const lines = title !== undefined && what === flat(title) ? [] : wrapCells(what, room)
  const last = lines.at(-1)
  if (last === undefined) return [figures]
  const joined = `${last} · ${figures}`
  return cells(joined) <= room ? [...lines.slice(0, -1), joined] : [...lines, figures]
}

// One running agent: who and where, what it is for and for how long, the call it is on; drawn under
// the task it owns, or under Other. Claude Code's own row for it under the prompt is hidden while
// the pane shows (the AgentRow hook in ./register.tsx), so what that row says and does is here:
// pressing the head row shows the agent's conversation, for an agent the engine lists.
export const agentBlock = (draw: Draw, t: Strings, id: string, a: PaneAgent, columns: number, live: AgentsLive, title?: string) => {
  const { Box, Text, Button } = draw
  const isViewed = live.viewed === id
  const room = isViewed ? columns - backCells(t) - 1 : columns
  const model = a.model !== '' ? modelLabel(a.model) : undefined
  const run = `${model ?? ''}${a.effort !== undefined ? `${model !== undefined ? ':' : ''}${a.effort}` : ''}`
  const dir = dirOf(t, a)
  // The type, the model and effort, then the directory: each goes on to a row of its own, two cells
  // in, when the row before it has no room. Only a part longer than a whole row is cut.
  const type = headFit(a.type, Math.max(1, room - 2))
  const typeCells = 2 + cells(type)
  const isRunBelow = run !== '' && typeCells + 1 + cells(run) > room
  const before = run === '' ? typeCells : isRunBelow ? 2 + cells(run) : typeCells + 1 + cells(run)
  const isDirBelow = dir !== undefined && before + 2 + cells(dir) > (isRunBelow ? columns : room)
  const runPart = [
    model !== undefined && <Text key="model" color="cyan">{model}</Text>,
    a.effort !== undefined && <Text key="effort" dimColor>{model !== undefined ? ':' : ''}{a.effort}</Text>,
  ]
  const dirPart = dir !== undefined && !isDirBelow && <Text color="blue">  {dir}</Text>
  // Inverse covers only text: the selected row is padded to its whole width.
  const lineCells = isRunBelow ? typeCells : before + (dir !== undefined && !isDirBelow ? 2 + cells(dir) : 0)
  const pad = live.picked === id ? Math.max(0, room - lineCells) : undefined
  const line = (
    <Text wrap="truncate-end" {...(pad !== undefined ? { inverse: true } : {})}>
      <Text color={isViewed ? 'cyan' : 'yellow'}>{isViewed ? '▶ ' : '◐ '}</Text>
      <Text weight="bold" color="magenta">
        {type}
      </Text>
      {run !== '' && !isRunBelow && ' '}
      {!isRunBelow && runPart}
      {!isRunBelow && dirPart}
      {pad !== undefined && pad > 0 && ' '.repeat(pad)}
    </Text>
  )
  const onView = live.uses[id] === undefined ? undefined : live.onView
  return (
    <Box key={agentKey(id)} flexDirection="column">
      {isViewed ? (
        viewedRow(draw, t, line, live)
      ) : onView === undefined ? (
        line
      ) : (
        <Button key={viewKey(id, live.at)} plain onPress={() => onView(id)}>
          {line}
        </Button>
      )}
      {isRunBelow && (
        <Text key={`run:${id}`} wrap="truncate-end">
          {'  '}
          {runPart}
          {dirPart}
        </Text>
      )}
      {isDirBelow && (
        <Text key={`dir:${id}`} wrap="truncate-end" color="blue">
          {'  '}
          {tailFit(dir, columns - 2)}
        </Text>
      )}
      {aboutLines(a, live, id, columns - 2, title).map((row, i) => (
        <Text key={`about:${id}:${i}`} wrap="truncate-end" dimColor>
          {'  '}
          {row}
        </Text>
      ))}
      {/* The call it is on: yellow while in flight, dim once it returned and the agent thinks. */}
      {a.recent.map(c => (
        <Text key={`call:${id}:${c.seq}`} wrap="truncate-end">
          <Text color={c.isCalling ? 'yellow' : 'green'} dimColor={!c.isCalling}>
            {c.isCalling ? '  ▸ ' : '  · '}
          </Text>
          <Text color="cyan" dimColor={!c.isCalling}>
            {toolLabel(c.tool)}
          </Text>
          {c.target !== '' && <Text dimColor> {c.target}</Text>}
        </Text>
      ))}
    </Box>
  )
}

// An agent that no longer runs, as one dim line; `b: back` stays on it while its conversation is on screen.
const doneLine = (draw: Draw, t: Strings, key: string, id: string, label: string, live: AgentsLive) => {
  const { Box, Text } = draw
  const line = (
    <Text key={key} wrap="truncate-end" dimColor>
      {live.viewed === id ? '▶ └ ' : '  └ '}
      {label}
    </Text>
  )
  return live.viewed === id ? <Box key={`${key}:viewed`} flexDirection="column">{viewedRow(draw, t, line, live)}</Box> : line
}

// What a task's owner adds under the task line: the owner's running block, its finish
// time once done, or its short id when this load never saw it spawn (a reload, a resume).
// A completed task's `frozen` run wins over the live record; a resume reopens the task and
// thaws it. Owners are set and tasks completed in ./register.tsx, never here.
export const ownerTree = (
  draw: Draw,
  t: Strings,
  owner: string,
  a: PaneAgent | undefined,
  columns: number,
  live: AgentsLive,
  title: string | undefined,
  frozen?: PaneOwnerRun,
) => {
  const { Box } = draw
  if (frozen === undefined && a?.isRunning === true) {
    return (
      <Box key={`pane-owned:${owner}`} paddingLeft={2}>
        {agentBlock(draw, t, owner, a, columns - 2, live, title)}
      </Box>
    )
  }
  const label = frozen !== undefined ? finishLabel(frozen) : a === undefined ? owner.slice(0, 8) : finishLabel(runOf(a, a.endedAt ?? a.startedAt), endMark(a))
  return doneLine(draw, t, `pane-owned:${owner}`, owner, label, live)
}

// The agents a shown task draws live as its owner (a completed one holds only its frozen run).
export const liveOwners = (list: readonly PaneTask[], isDoneHidden = false) => {
  const isShown = (x: PaneTask) => !(isDoneHidden && x.status === 'completed')
  return new Set(list.flatMap(x => (x.owner === undefined || !isShown(x) || (x.status === 'completed' && x.ownerRun !== undefined) ? [] : [x.owner])))
}

// Everyone working a task: its owner, then each other agent whose `#N` named it — parallel
// spawns of one task, which the task's single owner cannot hold — in spawn order. One that
// another task draws live as its owner (`owners`) is drawn there only.
export const taskAgentsTree = (
  draw: Draw,
  t: Strings,
  task: PaneTask,
  all: Readonly<Record<string, PaneAgent>>,
  columns: number,
  live: AgentsLive,
  owners: ReadonlySet<string> = new Set(),
) => {
  // The task line is cut at the pane's edge: an agent repeats what it says only when that cuts it.
  const subject = task.subject.replace(/\s+/g, ' ')
  // What the line says after the subject (` (blocked by #1)`) takes the subject's last cell for its `…`.
  const tail = task.blockedBy.length > 0 ? 1 : 0
  const here = { ...live, at: task.id }
  const title = cells(`◐ #${task.id} ${subject}`) + tail <= columns ? subject : undefined
  const owner =
    task.owner === undefined
      ? []
      : [ownerTree(draw, t, task.owner, all[task.owner], columns, here, title, task.status === 'completed' ? task.ownerRun : undefined)]
  const others = Object.entries(all)
    .filter(([id, a]) => a.taskId === task.id && id !== task.owner && !owners.has(id))
    .map(([id, a]) => ownerTree(draw, t, id, a, columns, here, title))
  const rows = [...owner, ...others]
  if (rows.length === 0) return undefined
  const { Box } = draw
  return (
    <Box key={`pane-agents:${task.id}`} flexDirection="column">
      {rows}
    </Box>
  )
}

// Agents no task claims: none owned by a task in the list, none whose `#N` names one. Running
// ones first in spawn order, then the newest FINISHED_OTHERS finished, under an `Other` heading.
// The `[open]` filter hides finished ones like completed tasks; with none running the heading goes too.
const FINISHED_OTHERS = 3

// The running agents no shown task draws, by id in spawn order: a running agent is placed when a task
// it owns shows it (a completed one holds only its frozen run) or a shown task its `#N` names, owned
// by someone else, lists it. Other draws the rest, and j/k walk them after the tasks.
export const otherRunning = (list: readonly PaneTask[], all: Readonly<Record<string, PaneAgent>>, isDoneHidden = false) => {
  const placed = liveOwners(list, isDoneHidden)
  const isShown = (x: PaneTask) => !(isDoneHidden && x.status === 'completed')
  const isNamedElsewhere = (id: string, a: PaneAgent) => a.taskId !== undefined && list.some(x => x.id === a.taskId && isShown(x) && x.owner !== id)
  return Object.entries(all).flatMap(([id, a]) => (a.isRunning && !placed.has(id) && !isNamedElsewhere(id, a) ? [id] : []))
}

export const otherAgentsTree = (
  draw: Draw,
  t: Strings,
  list: readonly PaneTask[],
  all: Readonly<Record<string, PaneAgent>>,
  columns: number,
  live: AgentsLive,
  isDoneHidden = false,
) => {
  const owners = new Set(list.flatMap(x => (x.owner === undefined ? [] : [x.owner])))
  const ids = new Set(list.map(x => x.id))
  const isShown = (x: PaneTask) => !(isDoneHidden && x.status === 'completed')
  const isNamed = (a: PaneAgent) => a.taskId !== undefined && ids.has(a.taskId)
  const running = otherRunning(list, all, isDoneHidden)
  const finished = Object.entries(all)
    .filter(([id, a]) => !isDoneHidden && !a.isRunning && !owners.has(id) && !isNamed(a))
    .sort(([, x], [, y]) => (y.endedAt ?? y.startedAt) - (x.endedAt ?? x.startedAt))
    .slice(0, FINISHED_OTHERS)
  // The agent on screen keeps a row, for its `b: back`, when nothing else draws it.
  const seen = live.viewed === undefined ? undefined : all[live.viewed]
  const isUnderTask = seen !== undefined && list.some(x => isShown(x) && (x.owner === live.viewed || x.id === seen.taskId))
  if (live.viewed !== undefined && seen !== undefined && !seen.isRunning && !isUnderTask && !finished.some(([id]) => id === live.viewed)) finished.push([live.viewed, seen])
  if (running.length + finished.length === 0) return undefined
  const { Box, Text } = draw
  return (
    <Box key="pane-other" flexDirection="column">
      <Text key="pane-other-gap"> </Text>
      <Text key="pane-other-heading" dimColor>
        {t.otherAgents}
      </Text>
      {running.map(id => agentBlock(draw, t, id, all[id]!, columns, live))}
      {finished.map(([id, a]) => doneLine(draw, t, `pane-other-done:${id}`, id, finishLabel(runOf(a, a.endedAt ?? a.startedAt), endMark(a)), live))}
    </Box>
  )
}
