import type { Elements, RenderSurface } from 'claude-code'

import type { HudGit } from '../types'
import { MIN_PART, cells, truncateEnd } from './fit'
import type { BandLabels } from './strings'

// The band's git row: the branch on the left, what changed under it on the right. Pure: no `$`.

type Draw = Pick<Elements[RenderSurface], 'Box' | 'Text'>

// Cells kept between the branch and the count.
const GAP = 1
// Cells between the count and its breakdown.
const BREAKDOWN_GAP = 2
// A branch cut below this many cells gives the breakdown's cells back instead.
const MIN_BRANCH = 8

export type GitRowText = {
  /** The branch and its ahead/behind marks, already cut to fit. */
  left: string
  /** `7 files`, or `clean`. */
  count: string
  /** `S2`, `M4`, `?1`: staged, unstaged, untracked. A file can be both staged and unstaged. */
  breakdown: readonly [string, string, string] | null
}

// What the row says in `room` cells. The count never gives way: the branch is cut first, and
// once it would fall under MIN_BRANCH cells the breakdown goes and the branch gets its cells.
export const fitGitRow = (g: HudGit, room: number, labels: BandLabels['git']): GitRowText => {
  const marks = (g.ahead > 0 ? ' ↑' + g.ahead : '') + (g.behind > 0 ? ' ↓' + g.behind : '')
  const full = g.branch + marks
  const changed = typeof g.changed === 'number' ? g.changed : 0
  const isClean = changed === 0
  const count = isClean ? labels.clean : labels.files(changed)
  // A value stored by a version that counted only `changed` has no breakdown to show.
  const breakdown: GitRowText['breakdown'] =
    isClean || g.staged === undefined || g.unstaged === undefined || g.untracked === undefined
      ? null
      : ['S' + g.staged, 'M' + g.unstaged, '?' + g.untracked]
  const breakdownCells = breakdown === null ? 0 : BREAKDOWN_GAP + cells(breakdown.join(' '))
  const cut = (width: number) => {
    if (cells(full) <= width) return full
    const name = width - cells(marks)
    if (name >= MIN_PART) return truncateEnd(g.branch, name) + marks
    // No room for the marks: a name that fits still ends in `…`, so a hidden mark never reads as in sync.
    return cells(g.branch) < width ? g.branch + '…' : truncateEnd(g.branch, width)
  }
  const withAll = room - GAP - cells(count) - breakdownCells
  if (breakdown === null || withAll >= Math.min(cells(full), MIN_BRANCH)) return { left: cut(withAll), count, breakdown }
  return { left: cut(room - GAP - cells(count)), count, breakdown: null }
}

/** One row of exactly `columns` cells at most: the caller passes the band's width less its indent. */
export const gitRow = ({ Box, Text }: Draw, g: HudGit, columns: number, labels: BandLabels['git']) => {
  const f = fitGitRow(g, columns, labels)
  return (
    <Box justifyContent="space-between">
      <Box flexShrink={1}>
        <Text color="magenta" wrap="truncate-end">
          {f.left}
        </Text>
      </Box>
      <Box flexShrink={0} paddingLeft={GAP}>
        <Text dimColor={g.changed === 0}>{f.count}</Text>
        {f.breakdown !== null && (
          <Text>
            {' '.repeat(BREAKDOWN_GAP)}
            <Text color="green">{f.breakdown[0]}</Text> <Text color="yellow">{f.breakdown[1]}</Text>{' '}
            <Text dimColor>{f.breakdown[2]}</Text>
          </Text>
        )}
      </Box>
    </Box>
  )
}
