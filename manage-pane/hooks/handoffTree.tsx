import type { RenderSurface } from 'claude-code'

import type { HandoffCard, PaneCard } from '../types'
import { ageLabel, cardAge, DIR, isStale } from './cards'
import { checkCounts, openSteps } from './checklist'
import { cells, headFit, type Strings } from './strings'
import type { Draw } from './tasks'

// The pane's Handoff section: each open card of the workspace, the most recently changed first, then those
// of the repo the session started in when that is another: its
// title row, then as much of its detail (progress, next step, the steps left of a card this session
// opened) as the pane has rows for. Pressing a card's title copies its file's path (`onCopy`).
// Plain values in, no `$`.

export const OPENED_MARK = '●'

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// The listed cards of the workspace at `root` as the pane draws them.
// `repo`: its name, for cards of the repo the session started in while it works in another.
export const paneCards = (root: string, cards: readonly HandoffCard[], repo?: string): PaneCard[] =>
  cards.map(c => ({
    path: `${root}/${DIR}/${c.file}`,
    file: c.file,
    ...(repo !== undefined ? { repo } : {}),
    title: c.title,
    status: c.status,
    next: c.next,
    ...(c.session !== undefined ? { session: c.session } : {}),
    ...(c.mtimeMs !== undefined ? { mtimeMs: c.mtimeMs } : {}),
    ...checkCounts(c.body),
    steps: openSteps(c.body),
  }))

// Whether another session holds the card: never said while either session is unknown.
export const isElsewhere = (c: Pick<PaneCard, 'status' | 'session'>, session: string | undefined) =>
  c.status === 'active' && c.session !== undefined && session !== undefined && c.session !== session

// One card's title row as plain text, exactly `columns` cells: a mark when this session opened it, the
// title (which gives way), then its age and status at the right edge.
export const handoffRow = (c: PaneCard, now: number, isOpened: boolean, columns: number, status: string = c.status) => {
  const mark = isOpened ? `${OPENED_MARK} ` : '  '
  const age = ageLabel(c, now)
  const right = `${age} ${status}`
  const title = headFit(flat(c.title), Math.max(0, columns - cells(mark) - cells(right) - 2))
  return { mark, title, gap: ' '.repeat(Math.max(2, columns - cells(mark) - cells(title) - cells(right))), age, status, right }
}

// How much of the cards to draw under their titles: whose detail, and how many steps of an opened card.
export type HandoffDetail = { of: 'all' | 'opened' | 'none'; steps: number }

// From the most to the least: the pane draws the first that fits its window, and scrolls only the last.
export const DETAILS: readonly HandoffDetail[] = [
  { of: 'all', steps: 8 },
  { of: 'all', steps: 2 },
  { of: 'opened', steps: 2 },
  { of: 'none', steps: 0 },
]

// Where the Task section already lists an opened card's steps.
export const NO_STEPS: HandoffDetail = { of: 'all', steps: 0 }

// The rows under a card's title, each at most `columns` cells: `3/7 · <next>`, or for an opened card
// with steps left its count and those steps, the one in progress first and `+N` for the rest.
export const detailRows = (c: PaneCard, isOpened: boolean, columns: number, detail: HandoffDetail): { text: string; isLive: boolean }[] => {
  if (detail.of === 'none' || (detail.of === 'opened' && !isOpened)) return []
  const row = (text: string, isLive = false) => ({ text: headFit(text, columns), isLive })
  const count = c.total === 0 ? '' : `${c.checked}/${c.total}`
  if (isOpened && detail.steps > 0 && c.steps.length > 0) {
    const steps = [...c.steps.filter(s => s.isLive), ...c.steps.filter(s => !s.isLive)]
    // A `+1` would take the row of the step it stands for.
    const shown = steps.length <= detail.steps + 1 ? steps : steps.slice(0, detail.steps)
    const more = steps.length - shown.length
    return [row(`  ${count}`), ...shown.map(s => row(`    ${s.isLive ? '[~]' : '[ ]'} ${flat(s.text)}`, s.isLive)), ...(more > 0 ? [row(`    +${more}`)] : [])]
  }
  const line = [count, flat(c.next)].filter(s => s !== '').join(' · ')
  return line === '' ? [] : [row(`  ${line}`)]
}

export const byAge = (cards: readonly PaneCard[], now: number) =>
  [...cards].sort((a, b) => cardAge(a, now) - cardAge(b, now) || (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0) || a.file.localeCompare(b.file))

export const copyCardKey = (file: string) => `copy-card:${file}`

// Two repos may hold cards of one file name.
const keyOf = (c: PaneCard) => (c.repo === undefined ? c.file : `${c.repo}/${c.file}`)

// The workspace's own cards, then under their repo's name those of the repo the session started in.
const grouped = (cards: readonly PaneCard[], now: number) => {
  const others = byAge(cards.filter(c => c.repo !== undefined), now)
  return [...byAge(cards.filter(c => c.repo === undefined), now), ...others].map(c => ({ c, heading: c === others[0] ? c.repo : undefined }))
}

// `opened`: the card files a task of this session was unfolded from; `session`: this session's id.
export const handoffTree = (
  { Box, Text, Button }: Draw,
  t: Strings,
  cards: readonly PaneCard[],
  v: { opened: ReadonlySet<string>; now: number; columns: number; session?: string },
  detail: HandoffDetail,
  onCopy: (path: string, surface?: RenderSurface) => unknown = () => undefined,
) => (
  <Box key="pane-handoff" flexDirection="column">
    {cards.length === 0 && <Text dimColor>{t.noOpenCards}</Text>}
    {grouped(cards, v.now).map(({ c, heading }) => {
      const isOpened = v.opened.has(c.path)
      const isInUse = isElsewhere(c, v.session)
      const r = handoffRow(c, v.now, isOpened, v.columns, isInUse ? t.cardInUse : c.status)
      const stale = isStale(c, v.now)
      const statusColor = isInUse ? 'cyan' : c.status === 'active' ? 'green' : undefined
      return (
        <Box key={`pane-handoff:${keyOf(c)}`} flexDirection="column">
          {heading !== undefined && (
            <Text key={`pane-handoff-repo:${heading}`} dimColor>
              {headFit(heading, v.columns)}
            </Text>
          )}
          <Box key={`pane-handoff-title:${keyOf(c)}`}>
            <Text color="green">{r.mark}</Text>
            <Button key={copyCardKey(keyOf(c))} plain onPress={p => onCopy(c.path, p.surface)}>
              <Text>{r.title}</Text>
            </Button>
            <Text>
              {r.gap}
              <Text color={stale ? 'yellow' : undefined} dimColor={!stale}>
                {r.age}
              </Text>{' '}
              <Text color={statusColor} dimColor={c.status === 'hold'}>
                {r.status}
              </Text>
            </Text>
          </Box>
          {detailRows(c, isOpened, v.columns, detail).map((d, i) => (
            <Text key={`pane-handoff-detail:${keyOf(c)}:${i}`} wrap="truncate-end" dimColor={!d.isLive}>
              {d.text}
            </Text>
          ))}
        </Box>
      )
    })}
  </Box>
)
