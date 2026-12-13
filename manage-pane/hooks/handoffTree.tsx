import type { RenderSurface } from 'claude-code'

import type { HandoffCard, PaneCard } from '../types'
import { cardAge, DIR } from './cards'
import { checkCounts } from './checklist'
import { cells, headFit, type Strings } from './strings'
import type { Draw } from './tasks'

// The pane's Handoff section: one row per open card of the workspace, the most recently changed
// first. Pressing a card's title copies its file's path (`onCopy`). Plain values in, no `$`.

export const OPENED_MARK = '●'

// The listed cards of the workspace at `root` as the pane draws them.
export const paneCards = (root: string, cards: readonly HandoffCard[]): PaneCard[] =>
  cards.map(c => ({
    path: `${root}/${DIR}/${c.file}`,
    file: c.file,
    title: c.title,
    status: c.status,
    ...(c.mtimeMs !== undefined ? { mtimeMs: c.mtimeMs } : {}),
    ...checkCounts(c.body),
  }))

// One card's row as plain text, exactly `columns` cells: a mark when this session opened it, the
// title (which gives way), then its age in days and status at the right edge.
export const handoffRow = (c: PaneCard, now: number, isOpened: boolean, columns: number) => {
  const mark = isOpened ? `${OPENED_MARK} ` : '  '
  const right = `${cardAge(c, now)}d ${c.status}`
  const title = headFit(c.title.replace(/\s+/g, ' '), Math.max(0, columns - cells(mark) - cells(right) - 2))
  return { mark, title, gap: ' '.repeat(Math.max(2, columns - cells(mark) - cells(title) - cells(right))), right }
}

export const byAge = (cards: readonly PaneCard[], now: number) =>
  [...cards].sort((a, b) => cardAge(a, now) - cardAge(b, now) || (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0) || a.file.localeCompare(b.file))

// `opened`: the card files a task of this session was unfolded from.
export const copyCardKey = (file: string) => `copy-card:${file}`

export const handoffTree = (
  { Box, Text, Button }: Draw,
  t: Strings,
  cards: readonly PaneCard[],
  opened: ReadonlySet<string>,
  now: number,
  columns: number,
  onCopy: (path: string, surface?: RenderSurface) => unknown = () => undefined,
) => (
  <Box key="pane-handoff" flexDirection="column">
    {cards.length === 0 && <Text dimColor>{t.noOpenCards}</Text>}
    {byAge(cards, now).map(c => {
      const r = handoffRow(c, now, opened.has(c.path), columns)
      return (
        <Box key={`pane-handoff:${c.file}`}>
          <Text color="green">{r.mark}</Text>
          <Button key={copyCardKey(c.file)} plain onPress={p => onCopy(c.path, p.surface)}>
            <Text>{r.title}</Text>
          </Button>
          <Text dimColor>
            {r.gap}
            {r.right}
          </Text>
        </Box>
      )
    })}
  </Box>
)
