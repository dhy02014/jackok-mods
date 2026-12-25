import type { RenderSurface } from 'claude-code'

import type { PaneAgent, PaneCard, PaneTask } from '../types'
import { type AgentsLive, type AgentUse, liveOwners, otherAgentsTree, taskAgentsTree } from './agentsTree'
import { DETAILS, type HandoffDetail, handoffTree, NO_STEPS } from './handoffTree'
import { formatBytes, instructionsTree, loadsTotal, type Loads } from './instructions'
import { cells, type Strings } from './strings'
import type { Draw } from './tasks'
import { doneFilter, tasksTree } from './tasks'
import { type WorkingBlock, workingCount, workingTree } from './working'

// The pane's sections, top to bottom. The terminal draws its tasks under the prompt (./taskStrip.tsx)
// and its pane from Handoff down, with a Working section under it while a subagent runs; every other
// surface has the Task section first. On the terminal
// Handoff fills the rows the others leave; Working and Prompt each open with a rule of their own and take
// what they hold, up to a quarter of the pane or what Handoff leaves free, whichever is more.
// A pane too short gives up Prompt.
export type RegionId = 'task' | 'handoff' | 'working' | 'prompt'

// The pane's frame: one header row with the first section's title on the left (`Task 2/5`) and its
// controls on the right; one dim rule `columns` wide; then the sections as `body` stacks them.
export const paneTree = (
  { Box, Text }: Draw,
  title: string,
  controls: JSX.Element | undefined,
  body: JSX.Element,
  columns: number,
  hint: { above: number; below: number } = { above: 0, below: 0 },
) => {
  return (
    <Box flexDirection="column">
      <Box key="pane-header" justifyContent="space-between">
        <Box key="pane-title" flexShrink={0}>
          <Text bold>{title}</Text>
        </Box>
        {controls !== undefined && <Box flexShrink={0}>{controls}</Box>}
      </Box>
      {headerRule({ Text }, columns, hint)}
      {body}
    </Box>
  )
}

export const sectionTitle = (name: string, count: string) => (count === '' ? name : `${name} ${count}`)

// The Prompt rule's totals, ` (12.3K, 840 lines)`, each part only where some file has it.
export const totalsLabel = (total: { bytes?: number; lines?: number }) => {
  const parts = [...(total.bytes === undefined ? [] : [formatBytes(total.bytes)]), ...(total.lines === undefined ? [] : [`${total.lines} ${total.lines === 1 ? 'line' : 'lines'}`])]
  return parts.length === 0 ? '' : ` (${parts.join(', ')})`
}

// ---- the pane's own window: the header stays, the view under it scrolls ----

// The header row and its rule: drawn above the window, never scrolled away.
export const HEADER_ROWS = 2

type El = { type?: unknown; children?: unknown; props?: Record<string, unknown> & { children?: unknown; key?: unknown }; key?: unknown }

// Rows a tree takes on the terminal as this pane draws it: a Text, a Button or a bare string is
// one row (every line here is cut, never wrapped), a column Box its children stacked plus its own
// vertical margins and padding, a row Box its tallest child. A Box drawn `display: none` takes none.
const childrenOf = (n: El): unknown[] =>
  [n.children ?? n.props?.children].flat(Infinity as 1).filter(c => c !== undefined && c !== null && c !== false && c !== true && c !== '')

const spacing = (p: Record<string, unknown>, side: 'Top' | 'Bottom') => {
  const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0)
  return num(p[`margin${side}`] ?? p.marginY ?? p.margin) + num(p[`padding${side}`] ?? p.paddingY ?? p.padding)
}

const isColumn = (el: El) => el.type === 'Box' && (el.props?.flexDirection === 'column' || el.props?.flexDirection === 'column-reverse')

const hasVerticalSpace = (el: El) => spacing(el.props ?? {}, 'Top') + spacing(el.props ?? {}, 'Bottom') > 0

export const treeRows = (n: unknown): number => {
  if (Array.isArray(n)) return n.reduce((sum: number, c) => sum + treeRows(c), 0)
  if (typeof n === 'string') return n === '' ? 0 : 1
  if (typeof n === 'number') return 1
  if (n === null || typeof n !== 'object') return 0
  const el = n as El
  if (el.type !== 'Box') return el.type === 'Text' || el.type === 'Button' ? 1 : 0
  const p = el.props ?? {}
  if (p.display === 'none') return 0
  const kids = childrenOf(el).map(treeRows)
  const body = isColumn(el) ? kids.reduce((a, b) => a + b, 0) : Math.max(0, ...kids)
  return body + spacing(p, 'Top') + spacing(p, 'Bottom')
}

const withChildren = (el: El, kids: unknown[]): El =>
  el.children !== undefined || el.props?.children === undefined ? { ...el, children: kids } : { ...el, props: { ...el.props, children: kids } }

// The rows `from` to `from + count` of a tree, as a tree: a column Box keeps the children in
// range, cut the same way; anything else is one block, kept whole when its first row is in range.
export const sliceRows = (n: unknown, from: number, count: number): unknown => {
  const rows = treeRows(n)
  if (count <= 0 || rows === 0 || from >= rows || from + count <= 0) return undefined
  if (from <= 0 && rows <= from + count) return n
  if (Array.isArray(n) || n === null || typeof n !== 'object') return from <= 0 ? n : undefined
  const el = n as El
  if (hasVerticalSpace(el) || el.type !== 'Box') return from <= 0 ? n : undefined
  // A row Box: each child cut by the same window, side by side.
  if (!isColumn(el)) {
    const side = childrenOf(el).map(k => sliceRows(k, from, count)).filter(k => k !== undefined)
    return side.length === 0 ? undefined : withChildren(el, side)
  }
  const kept: unknown[] = []
  let top = 0
  for (const kid of childrenOf(el)) {
    const r = treeRows(kid)
    const cut = sliceRows(kid, from - top, count)
    if (cut !== undefined && top + r > from && top < from + count) kept.push(cut)
    top += r
  }
  return withChildren(el, kept)
}

export const clampOffset = (offset: number, listRows: number, win: number) =>
  Math.min(Math.max(0, Math.round(offset)), Math.max(0, listRows - win))

// The view as a `win`-row window shows it: `want` clamped to the view, and the rows left above and below.
export const windowed = (view: JSX.Element, win: number, want: number) => {
  const listRows = treeRows(view)
  if (win <= 0) return { view: undefined as unknown as JSX.Element, offset: 0, win: 0, listRows, above: 0, below: 0 }
  if (listRows <= win) return { view, offset: 0, win, listRows, above: 0, below: 0 }
  const offset = clampOffset(want, listRows, win)
  return { view: sliceRows(view, offset, win) as JSX.Element, offset, win, listRows, above: offset, below: listRows - offset - win }
}

// Each section's rows on a `bodyRows`-row pane: a later section takes its rule plus what it holds,
// at most a quarter of the pane or the rows the first section leaves free (less what the sections after
// it are owed), whichever is more, and
// never under two rows (its rule and one row), or none at all when fewer than two rows are left after the first section's one; the first takes
// what is left under the header, at least one row, blank rows filling what its view leaves so the
// later sections sit at the pane's foot. `top` is the first row of its window.
export const sectionRows = (bodyRows: number, held: readonly number[]) => {
  // What the first leaves free is shared: a later section counts only what those before it left.
  let free = bodyRows - HEADER_ROWS - Math.max(1, held[0] ?? 0)
  // The first keeps one row; a later section gets only what is left, and none (no rule
  // either) when that is under two rows, so the tree never outgrows the pane.
  let room = Math.max(0, bodyRows - HEADER_ROWS - 1)
  const quarter = Math.max(2, Math.floor(bodyRows / 4))
  const later = held.slice(1).map((n, i, all) => {
    // What the sections after this one are sure of is not free to it.
    const owed = all.slice(i + 1).reduce((sum, k) => sum + Math.min(1 + k, quarter), 0)
    const want = Math.min(1 + n, Math.max(quarter, free - owed))
    const got = want <= room ? want : room >= 2 ? room : 0
    room -= got
    free -= got
    return got
  })
  const first = Math.max(1, bodyRows - HEADER_ROWS - later.reduce((a, b) => a + b, 0))
  let at = HEADER_ROWS
  return [first, ...later].map((rows, i) => {
    const ruled = i > 0 && rows > 0
    const top = at + (ruled ? 1 : 0)
    const win = i === 0 ? rows : Math.max(0, rows - 1)
    at = top + win
    return { top, win, ruled: i > 0 && ruled }
  })
}

// Rows of a `total`-row tree past the bottom of the window `scroll` describes: for a surface
// that scrolls the whole tree itself (no window of the pane's own).
export const rowsBelow = (total: number, scroll: { offset: number; bodyRows: number }) =>
  Math.max(0, total - Math.max(0, scroll.offset) - Math.max(0, scroll.bodyRows))

// The dim rule under the header, `columns` wide; while rows lie past the window it carries
// ` N more below ` (or ` N more above `, or both) near its right end, so the person sees the
// list goes on and scrolls. ASCII only: an arrow glyph is two cells wide in some terminals.
export const ruleLabel = (above: number, below: number) =>
  above > 0 && below > 0 ? ` ${above} above, ${below} below ` : below > 0 ? ` ${below} more below ` : above > 0 ? ` ${above} more above ` : ''

export const ruleParts = (columns: number, above: number, below: number) => {
  const n = Math.max(0, columns)
  const label = ruleLabel(above, below)
  const tail = 2
  if (label === '' || label.length + tail + 2 > n) return { head: '─'.repeat(n), label: '', tail: '' }
  return { head: '─'.repeat(n - label.length - tail), label, tail: '─'.repeat(tail) }
}

const headerRule = ({ Text }: Pick<Draw, 'Text'>, columns: number, hint: { above: number; below: number }) => {
  const r = ruleParts(columns, hint.above, hint.below)
  if (r.label === '') {
    return (
      <Text key="pane-header-rule" dimColor>
        {r.head}
      </Text>
    )
  }
  return (
    <Text key="pane-header-rule">
      <Text dimColor>{r.head}</Text>
      <Text color="yellow">{r.label}</Text>
      <Text dimColor>{r.tail}</Text>
    </Text>
  )
}

// A later section's rule, `columns` wide: `── Prompt 6 (12.3K, 840 lines) ───`, the title at full strength,
// and while its rows run past its window the same count the header rule carries. ASCII only.
export const sectionRule = ({ Box, Text }: Pick<Draw, 'Box' | 'Text'>, id: RegionId, title: string, columns: number, hint: { above: number; below: number }) => {
  const lead = '── '
  const room = Math.max(0, columns - cells(lead) - cells(title) - 1)
  const r = ruleParts(room, hint.above, hint.below)
  return (
    <Box key={`pane-section-rule:${id}`}>
      <Text wrap="truncate-end">
        <Text dimColor>{lead}</Text>
        <Text>{title}</Text>
        <Text dimColor>{` ${r.head}`}</Text>
        {r.label !== '' && <Text color="yellow">{r.label}</Text>}
        {r.label !== '' && <Text dimColor>{r.tail}</Text>}
      </Text>
    </Box>
  )
}

// ---- the pane's draw, from the values the render hook reads ----

// Where each section's window starts on the terminal, which draws no Task section.
export type ScrollTop = { handoff: number; working: number; prompt: number }

// One section's window as last drawn on the terminal, which a wheel tick moves from: `top` is
// the pane row its window starts on, so a tick's pointer row finds the section it is over.
export type RegionWindow = { id: keyof ScrollTop; top: number; offset: number; listRows: number; win: number }

// The windows as last drawn; undefined while every section fits.
export type ShownWindow = { regions: RegionWindow[] }

// The section a wheel tick or scroll key moves: the one under the pointer (its rule counting as
// its own), else the first.
export const regionAt = (s: ShownWindow, row: number | undefined): RegionWindow | undefined => {
  if (row === undefined) return s.regions[0]
  return [...s.regions].reverse().find((r, i, all) => i === all.length - 1 || row >= r.top - 1)
}

// The whole pane: the header with the first section's title, then the sections, each later one under
// its rule. On the terminal the first is Handoff (the workspace's open cards), Working comes under it
// while a subagent runs (so Handoff never moves as agents come and go), and each section is a
// window of its own (`window`: where each stands, undefined while all fit). Another surface has the
// Task section first, its filter on the header, the tasks (a card's under its header row) in it.
export const paneView = (
  draw: Draw,
  t: Strings,
  v: {
    surface: string
    columns: number
    scroll: { offset: number; bodyRows: number }
    list: readonly PaneTask[]
    agents: Readonly<Record<string, PaneAgent>>
    /** The engine's token counts by agent id, and the agent whose conversation the main view shows. */
    uses?: Readonly<Record<string, AgentUse>>
    viewed?: string
    loads: Loads
    /** The CLI's config directory, where known: its `rules` files are tagged in the Prompt section. */
    config?: string
    /** The workspace's open cards as last read, and the time their ages and a running agent's clock count to. */
    cards: readonly PaneCard[]
    now: number
    /** This session's id, where known: an active card naming another is drawn as in use. */
    session?: string
    isHidden: boolean
    isLit: boolean
    top: ScrollTop
    /** The terminal's Working section: the running agents by task, and the colour of each agent type's name. */
    working?: readonly WorkingBlock[]
    colors?: Readonly<Record<string, string>>
  },
  cbs: { onDoneHidden: (isHidden: boolean) => unknown; onView?: (id: string | undefined) => unknown; onCopyCard?: (path: string, surface?: RenderSurface) => unknown },
) => {
  const { Box, Text } = draw
  const { list, columns, isHidden } = v
  const doneCount = list.filter(x => x.status === 'completed').length
  const total = loadsTotal(v.loads)
  const titles = {
    task: sectionTitle(t.sections.task, list.length === 0 ? '' : `${doneCount}/${list.length}`),
    handoff: sectionTitle(t.sections.handoff, String(v.cards.length)),
    working: sectionTitle(t.sections.working, String(workingCount(v.working ?? []))),
    prompt: sectionTitle(t.sections.prompt, `${Object.keys(v.loads).length}${totalsLabel(total)}`),
  }
  const live: AgentsLive = {
    now: v.now,
    uses: v.uses ?? {},
    ...(v.viewed !== undefined ? { viewed: v.viewed } : {}),
    ...(cbs.onView !== undefined ? { onView: cbs.onView } : {}),
  }
  const about = { opened: new Set(list.flatMap(x => (x.card === undefined ? [] : [x.card.path]))), now: v.now, columns, ...(v.session !== undefined ? { session: v.session } : {}) }
  const promptView = instructionsTree(draw, t, v.loads, v.config)
  const workingAt = (isCompact: boolean) =>
    workingTree(draw, t, v.working ?? [], { agents: v.agents, colors: v.colors ?? {}, ...(v.viewed !== undefined ? { viewed: v.viewed } : {}), now: v.now, isLit: v.isLit, columns, isCompact }, cbs.onView)
  const workingView = () => {
    const whole = workingAt(false)
    return treeRows(whole) > Math.floor((v.scroll.bodyRows - HEADER_ROWS) / 2) ? workingAt(true) : whole
  }
  const working: { id: keyof ScrollTop; view: JSX.Element }[] = v.surface !== 'terminal' || (v.working ?? []).length === 0 ? [] : [{ id: 'working', view: workingView() }]
  const laterAt = (detail: HandoffDetail): { id: keyof ScrollTop; view: JSX.Element }[] => [
    { id: 'handoff', view: handoffTree(draw, t, v.cards, about, detail, cbs.onCopyCard) },
    ...working,
    { id: 'prompt', view: promptView },
  ]
  if (v.surface !== 'terminal') {
    const tasks = (
      <Box flexDirection="column">
        {tasksTree(draw, t, list, v.isLit, (x, indent) => taskAgentsTree(draw, t, x, v.agents, columns - indent, live, liveOwners(list, isHidden)), isHidden, { cards: v.cards, columns, ...(cbs.onCopyCard !== undefined ? { onCopy: cbs.onCopyCard } : {}) })}
        {otherAgentsTree(draw, t, list, v.agents, columns, live, isHidden)}
      </Box>
    )
    const regions: { id: RegionId; view: JSX.Element }[] = [{ id: 'task', view: tasks }, ...laterAt(NO_STEPS)]
    const controls = doneFilter(draw, t, list, { isHidden, onSet: cbs.onDoneHidden })
    // Another surface scrolls the whole tree itself; a phone wraps cut lines, so no count there.
    const body = (
      <Box flexDirection="column">
        {regions.map((r, i) => (
          <Box key={`pane-section:${r.id}`} flexDirection="column">
            {i > 0 && sectionRule(draw, r.id, titles[r.id], columns, { above: 0, below: 0 })}
            {r.view}
          </Box>
        ))}
      </Box>
    )
    const below = v.surface === 'mobile' ? 0 : rowsBelow(HEADER_ROWS + treeRows(body), v.scroll)
    return { tree: paneTree(draw, titles.task, controls, body, columns, { above: 0, below }), window: undefined }
  }
  // The cards' detail goes before any title scrolls out: the most of it that fits, else titles alone.
  const layoutAt = (detail: HandoffDetail) => {
    const later = laterAt(detail)
    return { later, placed: sectionRows(v.scroll.bodyRows, later.map(r => treeRows(r.view))) }
  }
  let layout = layoutAt(DETAILS[0]!)
  for (const detail of DETAILS.slice(1)) {
    if (treeRows(layout.later[0]!.view) <= layout.placed[0]!.win) break
    layout = layoutAt(detail)
  }
  const { later, placed } = layout
  const shown = later.map((r, i) => ({ ...r, ...placed[i]!, w: windowed(r.view, placed[i]!.win, v.top[r.id]) }))
  const body = (
    <Box flexDirection="column">
      {shown.map((r, i) => (
        <Box key={`pane-section:${r.id}`} flexDirection="column">
          {r.ruled && sectionRule(draw, r.id, titles[r.id], columns, r.w)}
          {r.win > 0 && r.w.view}
          {Array.from({ length: Math.max(0, r.win - treeRows(r.w.view)) }, (_, k) => (
            <Text key={`pane-fill:${r.id}:${k}`}> </Text>
          ))}
        </Box>
      ))}
    </Box>
  )
  const first = shown[0]!.w
  const window: ShownWindow | undefined = shown.some(r => r.w.listRows > r.w.win)
    ? { regions: shown.filter(r => r.win > 0).map(r => ({ id: r.id, top: r.top, offset: r.w.offset, listRows: r.w.listRows, win: r.w.win })) }
    : undefined
  return { tree: paneTree(draw, titles[later[0]!.id], undefined, body, columns, { above: first.above, below: first.below }), window }
}

// The stored offsets after a wheel tick or scroll key of `by` rows over the section window `s`:
// from the stored offset, so ticks landing before the redraw add up.
export const scrolledTop = (cur: ScrollTop, s: RegionWindow, by: number): ScrollTop => ({
  ...cur,
  [s.id]: clampOffset(clampOffset(cur[s.id], s.listRows, s.win) + by, s.listRows, s.win),
})
