import type { Elements, RenderSurface } from 'claude-code'

import type { HudAdvisor, HudGit, HudSnap, HudTool, HudWeekly } from '../types'
import { cells, fitParts, truncateEnd, truncateStart } from './fit'
import { displayModel } from './format'
import { BREAKDOWN_FORMS, cutBranch, gitParts, gitStatus, statusCells } from './gitrow'
import { isUnder } from './platform'
import type { BandLabels } from './strings'

// The band's pure half: text helpers and the tree. Every atom read and every `$`
// call stays in ./register.tsx (the engine follows `$` into no imported file).

export type Draw = Pick<Elements[RenderSurface], 'Box' | 'Text' | 'Button'>

// Left indent of every row under the `── state ──` rule, in cells.
const CONTENT_INDENT = 2

// Below this many band columns the top line shows an 8-character id prefix.
const NARROW_COLUMNS = 100
const SHORT_ID = 8

// Cells between the top line's last part and the id, so a cut cwd never runs into it.
const ID_GAP = 1

// ` | ` between parts.
const SEP_CELLS = 3

// `[+] ` before the tools and agents lines.
const TOGGLE_CELLS = 4

export const kTokens = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

const level = (p: number) => (p >= 80 ? 'red' : p >= 50 ? 'yellow' : 'green')

// The context fill turns yellow and red earlier than a rate limit does.
const ctxLevel = (p: number) => (p >= 85 ? 'red' : p >= 70 ? 'yellow' : 'green')

export const short = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`)

// `mcp__claude-code-docs__search_claude_code_docs` → `claude-code-docs:search`: the
// server keeps its name, the tool drops the words it repeats from the server.
// Display only; counts stay keyed by the full name.
const toolLabel = (name: string) => {
  const m = /^mcp__(.+?)__(.+)$/.exec(name)
  if (m === null) return name
  const [, server = '', tool = ''] = m
  const serverWords = new Set(server.toLowerCase().split(/[-_]/))
  const kept = tool.split('_').filter(w => !serverWords.has(w.toLowerCase()))
  return short(`${server}:${kept.length > 0 ? kept.join('_') : tool}`, 24)
}

// Time left to `iso`, rounded up to the minute: `12m`, `3h 26m`, `140h`; empty once it has passed.
export const formatReset = (iso: string | undefined, now: number) => {
  const left = (iso === undefined ? Number.NaN : new Date(iso).getTime()) - now
  if (Number.isNaN(left) || left <= 0) return ''
  const total = Math.ceil(left / 60_000)
  const hours = Math.trunc(total / 60)
  const minutes = total - hours * 60
  const parts = [hours > 0 ? `${hours}h` : '', minutes > 0 || hours === 0 ? `${minutes}m` : '']
  return parts.filter(p => p !== '').join(' ')
}

/** Always in k with two decimals, so the token count stays exact enough to read. */
const kPrecise = (n: number) => `${(n / 1000).toFixed(2)}k`

// At most the last two segments (`…/worktrees/feature-x`), so a deep
// worktree path never wraps the top line; a short path keeps its `~` or `/` root.
const CWD_SEGMENTS = 2

// Windows paths (`C:\Users\me\proj`) split on `\` too; the label keeps the path's own separator.
const cwdLabel = (cwd: string, home: string | undefined) => {
  const underHome = home !== undefined && isUnder(cwd, home)
  const full = underHome ? `~${cwd.slice(home.length)}` : cwd
  const sep = full.includes('\\') && !full.includes('/') ? '\\' : '/'
  const parts = full.split(/[\\/]/).filter(p => p !== '')
  return parts.length > CWD_SEGMENTS ? `…${sep}${parts.slice(-CWD_SEGMENTS).join(sep)}` : full
}

export type BandInput = {
  /** None of these sits where titleRule counts cells. */
  labels: BandLabels
  snap: HudSnap
  git: HudGit | null
  weekly: HudWeekly | null
  effort: string | null
  advisor: HudAdvisor
  blink: boolean
  tools: readonly HudTool[]
  toolCounts: Record<string, number>
  agentTally: Record<string, number>
  isExpanded: boolean
  turnTokens: number | null
  history: readonly number[]
  now: number
  home: string | undefined
  columns: number
  isFolded: boolean
  onToggleFold: () => unknown
  onToggle: () => unknown
  isAgentsExpanded: boolean
  onToggleAgents: () => unknown
  onCopyId: (surface?: RenderSurface) => unknown
  onCopyCwd: (surface?: RenderSurface) => unknown
}

// `── label ─────` exactly `columns` cells wide, the label a button: pressing it folds the band.
// The label is cut to fit, so a narrow band never pushes the row past `columns`. `.length`
// counts cells only for an ASCII label: a double-width one would overrun.
const titleRule = ({ Box, Button, Text }: Draw, label: string, columns: number, onPress: () => unknown) => {
  const shown = label.slice(0, Math.max(0, columns - 4))
  return (
    <Box>
      <Text dimColor>── </Text>
      <Button key="fold" plain dimColor label={shown} onPress={onPress} />
      <Text dimColor>{` ${'─'.repeat(Math.max(0, columns - 4 - shown.length))}`}</Text>
    </Box>
  )
}

export const bandTree = ({ Box, Button, Text }: Draw, o: BandInput, below: JSX.Element) => {
  // Folded, the rule row is all the band draws.
  const head = titleRule({ Box, Button, Text }, 'state', o.columns, o.onToggleFold)
  if (o.isFolded) {
    return (
      <Box flexDirection="column">
        {head}
        {below}
      </Box>
    )
  }
  const s = o.snap
  const g = o.git
  const wk = o.weekly
  const eff = o.effort
  const adv = o.advisor
  const blink = o.blink
  const expanded = o.isExpanded
  const agentsExpanded = o.isAgentsExpanded
  const trend = o.history
  const now = o.now
  const last = trend.at(-1)
  const prev = trend.at(-2)
  const delta = last !== undefined && prev !== undefined ? last - prev : undefined

  const ctx = s.ctxPercent ?? 0
  const total = s.ctxTokens
  const added = o.turnTokens ?? undefined
  const inFlight = o.tools.filter(t => !t.isDone)
  const running = inFlight.at(-1)
  // One entry per agent type, most spawned first, its runs grouped by model and then effort:
  // `explorer (Sonnet 5.5:medium x1, high x1, Opus 5.5:high x2)`.
  type EffortRuns = { effort: string; n: number }
  type ModelRuns = { model: string; n: number; efforts: EffortRuns[] }
  const byType = new Map<string, { n: number; models: Map<string, ModelRuns> }>()
  for (const [key, n] of Object.entries(o.agentTally)) {
    const [type = '', id = '', effort = ''] = key.split('\t')
    const model = id === '' ? '' : displayModel(id)
    const t = byType.get(type) ?? { n: 0, models: new Map<string, ModelRuns>() }
    const m = t.models.get(model) ?? { model, n: 0, efforts: [] }
    const ef = m.efforts.find(x => x.effort === effort)
    if (ef !== undefined) ef.n += n
    else m.efforts.push({ effort, n })
    m.n += n
    t.n += n
    t.models.set(model, m)
    byType.set(type, t)
  }
  const spawned = [...byType.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([type, t]) => ({
      type,
      models: [...t.models.values()]
        .sort((a, b) => b.n - a.n)
        .map(m => ({ ...m, efforts: [...m.efforts].sort((a, b) => b.n - a.n) })),
    }))
  const allTools = Object.entries(o.toolCounts).sort((a, b) => b[1] - a[1])

  const usage = [
    // The engine gives one decimal (23.5); the band prints whole percents.
    ...s.limits.map(l => ({ label: o.labels.limits[l.kind] ?? l.kind, percent: Math.round(l.percent), resetsAt: l.resetsAt })),
    ...(wk?.models ?? []).map(m => ({ label: m.name, percent: m.percent, resetsAt: m.resetsAt })),
  ]

  const SEP = <Text dimColor> | </Text>
  // The top line stays one row: the context part keeps its width, and the model and the cwd
  // give way. Their widths are fitted here, in cells, rather than left to the engine, which
  // wraps a Text inside a Button instead of truncating it. The cwd, at most two segments,
  // truncates from the left and copies the full path when pressed; the model (an unparsed id
  // can be a long ARN) truncates at the end. A short part keeps its width; long ones are cut
  // to a share divided by weight: cwd 2, model 1; one cut below MIN_PART cells is dropped, the
  // cwd first. Too narrow even for the context alone, its optional figures go, the compaction
  // drop first. The branch follows the cwd, and what changed under it ends the line: its
  // breakdown is spelled out, then abbreviated, then dropped before the cwd is cut; the
  // branch is cut last (weights cwd 3, model 2, branch 1). The count never gives way.
  const idText = o.columns < NARROW_COLUMNS ? s.sessionId.slice(0, SHORT_ID) : s.sessionId
  // The id ends the usage row; with no usage row it ends this line instead.
  const hasUsage = usage.length > 0 || wk?.error !== undefined || s.usd !== undefined
  const gp = g === null ? null : gitParts(g, o.labels.git)
  const base = o.columns - CONTENT_INDENT - (hasUsage ? 0 : ID_GAP + cells(idText))
  const statusAt = (form: (typeof BREAKDOWN_FORMS)[number]) => (gp === null ? 0 : statusCells(gp, form, o.labels.git))
  const room = base - statusAt('none')
  const ctxTotal = total !== undefined ? ` (${kPrecise(total)})` : ''
  const ctxAdded = added !== undefined && added > 0 ? ` ▲+${kPrecise(added)}` : ''
  const ctxDrop = delta !== undefined && delta < 0 ? ` ▼${kTokens(delta)}` : ''
  const ctxHead = `${o.labels.context} ${ctx}%`
  const ctxShown = [ctxTotal, ctxAdded, ctxDrop]
  for (let i = ctxShown.length - 1; i >= 0 && cells(ctxHead + ctxShown.join('')) > room; i--) ctxShown[i] = ''
  const [shownTotal, shownAdded, shownDrop] = ctxShown
  const modelName = displayModel(s.model)
  const modelFull = modelName + (eff !== null ? `:${eff}` : '')
  const cwdFull = cwdLabel(s.cwd, o.home)
  const branchFull = gp === null ? '' : gp.branch + gp.marks
  const ctxCells = cells(ctxHead + ctxShown.join(''))
  const natural = ctxCells + SEP_CELLS * (gp === null ? 2 : 3) + cells(modelFull) + cells(cwdFull) + cells(branchFull)
  const form = BREAKDOWN_FORMS.find(f => natural + statusAt(f) <= base) ?? 'none'
  const [modelW, cwdW, branchW] = fitParts(
    [
      { width: cells(modelFull), weight: 2 },
      { width: cells(cwdFull), weight: 3 },
      ...(gp === null ? [] : [{ width: cells(branchFull), weight: 1 }]),
    ],
    base - statusAt(form) - ctxCells,
    SEP_CELLS,
  )
  const BRANCH = gp !== null && branchW !== undefined && branchW >= 0 && (
    <Box flexShrink={1}>
      <Text color="magenta" wrap="truncate-end">
        {cutBranch(gp, branchW)}
      </Text>
    </Box>
  )
  const CWD = cwdW !== undefined && cwdW >= 0 && (
    <Box flexShrink={2}>
      <Button key="copy-cwd" plain onPress={p => o.onCopyCwd(p.surface)}>
        <Text color="yellow" wrap="truncate-start">{truncateStart(cwdFull, cwdW)}</Text>
      </Button>
    </Box>
  )
  // `Opus 5.5:medium`, spelled and colored as the agents line spells a subagent's run.
  const modelShown = modelW !== undefined && modelW >= 0 ? truncateEnd(modelFull, modelW) : ''
  const MODEL = modelW !== undefined && modelW >= 0 && (
    <Box flexShrink={1}>
      <Text wrap="truncate-end">
        <Text color="cyan">{modelShown.slice(0, modelName.length)}</Text>
        {modelShown.length > modelName.length && <Text dimColor>{modelShown.slice(modelName.length)}</Text>}
      </Text>
    </Box>
  )
  const shrinking = new Set<unknown>([CWD, MODEL, BRANCH])
  type Piece = JSX.Element | false | null | undefined
  const present = (p: Piece): p is JSX.Element => p !== null && p !== false && p !== undefined
  // `a | b | c` from whichever parts are present.
  const joined = (parts: readonly Piece[]): JSX.Element[] => parts.filter(present).flatMap((p, i) => (i === 0 ? [p] : [SEP, p]))
  const joinedFixed = (parts: readonly Piece[]) => joined(parts).map(p => (shrinking.has(p) ? p : <Box flexShrink={0}>{p}</Box>))

  // Pressing the id copies it; the button itself is the label. It never shrinks; below
  // NARROW_COLUMNS it is a fixed prefix and the press still copies it whole.
  const ID = (
    <Box flexShrink={0} paddingLeft={ID_GAP}>
      <Button key="copy-id" plain onPress={p => o.onCopyId(p.surface)}>
        <Text color="cyan">{idText}</Text>
      </Button>
    </Box>
  )
  // The top line's right end: what changed under the branch, then the id when no usage row takes it.
  const RIGHT = (gp !== null || !hasUsage) && (
    <Box flexShrink={0}>
      {gp !== null && gitStatus({ Box, Text }, gp, form, o.labels.git)}
      {!hasUsage && ID}
    </Box>
  )

  const usageParts = [
    ...usage.map(u => {
      const reset = formatReset(u.resetsAt, now)
      return (
        <Text>
          <Text dimColor>{u.label} </Text>
          <Text color={level(u.percent)}>{u.percent}%</Text>
          {reset !== '' && <Text dimColor> ({reset})</Text>}
        </Text>
      )
    }),
    wk?.error !== undefined && <Text color="yellow">⚠ {o.labels.usage} ({wk.error})</Text>,
    s.usd !== undefined && <Text dimColor>${s.usd.toFixed(2)}</Text>,
  ]

  // Only the tally sits on the tools line; in-flight calls get their own rows
  // below it, so the tally never shifts sideways as calls start and finish.
  // Folded, the line keeps to one row: as many of the most-called tools as fit, then a dim
  // `+N` for the ones hidden; expanded, every tool, the line wrapping as a whole.
  type Tally = { cells: number; el: JSX.Element }
  const tallies: Tally[] = [
    ...allTools.map(([name, n]) => ({
      cells: cells(`✓ ${toolLabel(name)} ×${n}`),
      el: (
        <Text>
          <Text color="green">✓ </Text>
          <Text>{toolLabel(name)} </Text>
          <Text dimColor>×{n}</Text>
        </Text>
      ),
    })),
    // The advisor tallies like a tool; subagents' calls ride along as `+N sub`.
    ...(adv.calls + adv.agentCalls > 0
      ? [
          {
            cells: cells(`✓ advisor ×${adv.calls}`) + (adv.agentCalls > 0 ? cells(` +${adv.agentCalls} ${o.labels.sub}`) : 0),
            el: (
              <Text>
                <Text color="green">✓ </Text>
                <Text>advisor </Text>
                <Text dimColor>×{adv.calls}</Text>
                {adv.agentCalls > 0 && <Text dimColor> +{adv.agentCalls} {o.labels.sub}</Text>}
              </Text>
            ),
          },
        ]
      : []),
  ]
  const toolsRoom = o.columns - CONTENT_INDENT - TOGGLE_CELLS
  const lineCells = (k: number) =>
    tallies.slice(0, k).reduce((n, t) => n + t.cells, 0) + SEP_CELLS * Math.max(0, k - 1) + (k < tallies.length ? cells(` +${tallies.length - k}`) : 0)
  let shownTools = tallies.length
  if (!expanded) while (shownTools > 1 && lineCells(shownTools) > toolsRoom) shownTools--
  const hiddenTools = tallies.length - shownTools
  const toolParts = tallies.slice(0, shownTools).map(t => t.el)

  // Folded, the agents line keeps its top types with their run counts (`explorer x3`) on one
  // row; expanded, each type's runs by model and effort.
  // Folded, as many types as fit one row, then a dim `+N` for the ones hidden, as on the tools line.
  const agentsRoom = o.columns - CONTENT_INDENT - TOGGLE_CELLS
  const agentCells = spawned.map(a => cells(`${a.type} x${a.models.reduce((n, m) => n + m.n, 0)}`))
  const agentsLineCells = (k: number) =>
    agentCells.slice(0, k).reduce((n, w) => n + w, 0) + SEP_CELLS * Math.max(0, k - 1) + (k < spawned.length ? cells(` +${spawned.length - k}`) : 0)
  let shownAgents = spawned.length
  if (!agentsExpanded) while (shownAgents > 1 && agentsLineCells(shownAgents) > agentsRoom) shownAgents--
  const hiddenAgents = spawned.length - shownAgents
  const agentParts = spawned.slice(0, shownAgents).map(a =>
    agentsExpanded ? (
      <Text>
        <Text color="magenta">{a.type} </Text>
        <Text dimColor>(</Text>
        {a.models
          .flatMap(m =>
            m.efforts.map((ef, i) => (
              <Text>
                {/* The model names the first of its efforts and the rest of that model's follow bare;
                    an unrecorded model or effort reads `?`, so a bare entry is always a further effort. */}
                {i === 0 && <Text color="cyan">{m.model !== '' ? m.model : '?'}</Text>}
                {i === 0 ? (
                  ef.effort !== '' && <Text dimColor>:{ef.effort}</Text>
                ) : (
                  <Text dimColor>{ef.effort !== '' ? ef.effort : '?'}</Text>
                )}
                <Text dimColor> x{ef.n}</Text>
              </Text>
            )),
          )
          .flatMap((p, i) => (i === 0 ? [p] : [<Text dimColor>, </Text>, p]))}
        <Text dimColor>)</Text>
      </Text>
    ) : (
      <Text>
        <Text color="magenta">{a.type} </Text>
        <Text dimColor>x{a.models.reduce((n, m) => n + m.n, 0)}</Text>
      </Text>
    ),
  )

  return (
    // No sizing props here: the engine refuses its own node (`below`) under a
    // Box carrying `width`, and the band is already sized to bodyColumns.
    <Box flexDirection="column">
      {/* A labelled rule so the band never reads as one block with the engine's task row above it. */}
      {head}
      {/* Rows sit indented under the rule. */}
      <Box flexDirection="column" paddingLeft={CONTENT_INDENT}>
      <Box justifyContent="space-between">
        <Box flexShrink={1}>
          {joinedFixed([
            <Text>
              <Text dimColor>{o.labels.context} </Text>
              <Text color={ctxLevel(ctx)}>{ctx}%</Text>
              {shownTotal !== '' && <Text dimColor>{shownTotal}</Text>}
              {shownAdded !== '' && <Text color="cyan">{shownAdded}</Text>}
              {/* A drop between turns is a compaction; growth is already the ▲ figure. */}
              {shownDrop !== '' && <Text color="green">{shownDrop}</Text>}
            </Text>,
            MODEL,
            CWD,
            BRANCH,
          ])}
        </Box>
        {RIGHT}
      </Box>
      {/* Limits and cost, the id at the right end; the limits give way, never the id. */}
      {hasUsage && (
        <Box justifyContent="space-between">
          <Box flexShrink={1}>
            <Text wrap="truncate-end">{joined(usageParts)}</Text>
          </Box>
          {ID}
        </Box>
      )}
      {/* The fold toggle leads the tools line it folds. The tally stays one Text,
          not a Box of parts: a Box squeezes each part when the line is too long,
          splitting names mid-word; a Text wraps the line as a whole. */}
      {toolParts.length > 0 && (
        <Box>
          <Box flexShrink={0}>
            <Button key="toggle" plain label={expanded ? '[-]' : '[+]'} onPress={o.onToggle} />
            <Text> </Text>
          </Box>
          <Box flexShrink={1}>
            <Text wrap={expanded ? 'wrap' : 'truncate-end'}>
              {joined(toolParts)}
              {hiddenTools > 0 && <Text dimColor> +{hiddenTools}</Text>}
            </Text>
          </Box>
        </Box>
      )}
      {/* Which subagents this conversation called, under the tools they were called with,
          led by its own fold toggle as the tools line is: folded, the top types and their
          run counts; expanded, every type with its runs by model and effort. */}
      {spawned.length > 0 && (
        <Box>
          <Box flexShrink={0}>
            <Button key="toggle-agents" plain label={agentsExpanded ? '[-]' : '[+]'} onPress={o.onToggleAgents} />
            <Text> </Text>
          </Box>
          <Box flexShrink={1}>
            <Text wrap={agentsExpanded ? 'wrap' : 'truncate-end'}>
              {joined(agentParts)}
              {hiddenAgents > 0 && <Text dimColor> +{hiddenAgents}</Text>}
            </Text>
          </Box>
        </Box>
      )}
      {/* One row, always drawn: blank while idle, so the band never grows and
          shrinks as calls start and finish. Parallel calls show the newest and a count. */}
      {adv.inFlight !== undefined ? (
        // An advisor call runs server-side inside the model request: it takes the
        // tool row, its mark blinking while the call is open.
        <Text wrap="truncate-end">
          <Text color="yellow">{blink ? '  ◐ ' : '    '}</Text>
          <Text color="cyan">advisor</Text>
          {adv.inFlight.agentId !== undefined && <Text dimColor> ({o.labels.subagent})</Text>}
        </Text>
      ) : running === undefined ? (
        <Text> </Text>
      ) : (
        <Text wrap="truncate-end">
          <Text color="yellow">{'  ◐ '}</Text>
          <Text color="cyan">{toolLabel(running.name)}</Text>
          {inFlight.length > 1 && <Text color="yellow"> +{inFlight.length - 1}</Text>}
          {running.target !== '' && <Text dimColor>: {running.target}</Text>}
        </Text>
      )}
      {/* Tasks and each running subagent's rows are in the task pane (the manage-pane mod). */}
      </Box>
      {below}
    </Box>
  )
}
