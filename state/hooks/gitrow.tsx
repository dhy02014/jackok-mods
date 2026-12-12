import type { Elements, RenderSurface } from 'claude-code'

import type { HudGit } from '../types'
import { MIN_PART, cells, truncateEnd } from './fit'
import type { BandLabels } from './strings'

// The git part of the band's top line: the branch rides after the cwd, and what changed
// under it sits at the line's right end. Pure: no `$`.

type Draw = Pick<Elements[RenderSurface], 'Box' | 'Text'>

// Cells kept before the count.
export const GAP = 1
// Cells between the count and its breakdown.
const BREAKDOWN_GAP = 2

/** How the breakdown is spelled, widest first: `staged 2 · modified 4 · new 1`, `S2 M4 ?1`, or left out. */
export type BreakdownForm = 'words' | 'short' | 'none'
export const BREAKDOWN_FORMS: readonly BreakdownForm[] = ['words', 'short', 'none']

export type GitParts = {
  branch: string
  /** ` ↑2 ↓1`, empty when in sync. */
  marks: string
  /** `7 files`, or `clean`. */
  count: string
  isClean: boolean
  /** Staged, unstaged and untracked counts; null when clean or stored by a version without them. */
  counts: readonly [number, number, number] | null
}

export const gitParts = (g: HudGit, labels: BandLabels['git']): GitParts => {
  const marks = (g.ahead > 0 ? ' ↑' + g.ahead : '') + (g.behind > 0 ? ' ↓' + g.behind : '')
  const changed = typeof g.changed === 'number' ? g.changed : 0
  const isClean = changed === 0
  const counts =
    isClean || g.staged === undefined || g.unstaged === undefined || g.untracked === undefined
      ? null
      : ([g.staged, g.unstaged, g.untracked] as const)
  return { branch: g.branch, marks, count: isClean ? labels.clean : labels.files(changed), isClean, counts }
}

/** The branch and its marks in at most `width` cells: the name is cut first, the marks kept while it has room. */
export const cutBranch = (p: GitParts, width: number) => {
  const full = p.branch + p.marks
  if (cells(full) <= width) return full
  const name = width - cells(p.marks)
  if (name >= MIN_PART) return truncateEnd(p.branch, name) + p.marks
  // No room for the marks: a name that fits still ends in `…`, so a hidden mark never reads as in sync.
  return truncateEnd(p.branch + '…', width)
}

// Each kind with its count, zero counts left out, in the colors the breakdown draws with.
const entries = (p: GitParts, form: BreakdownForm, labels: BandLabels['git']) => {
  if (p.counts === null || form === 'none') return []
  const kinds = [
    { n: p.counts[0], word: labels.staged, mark: 'S', color: 'green' as const },
    { n: p.counts[1], word: labels.modified, mark: 'M', color: 'yellow' as const },
    { n: p.counts[2], word: labels.untracked, mark: '?', color: undefined },
  ]
  return kinds.filter(k => k.n > 0).map(k => ({ text: form === 'words' ? `${k.word} ${k.n}` : k.mark + k.n, color: k.color }))
}

const separator = (form: BreakdownForm) => (form === 'words' ? ' · ' : ' ')

/** The status text as drawn, for tests and width checks. */
export const statusText = (p: GitParts, form: BreakdownForm, labels: BandLabels['git']) => {
  const e = entries(p, form, labels)
  return p.count + (e.length > 0 ? ' '.repeat(BREAKDOWN_GAP) + e.map(x => x.text).join(separator(form)) : '')
}

/** Cells the status takes at the line's right end, its leading gap included. */
export const statusCells = (p: GitParts, form: BreakdownForm, labels: BandLabels['git']) => GAP + cells(statusText(p, form, labels))

/** The right-end status: the count, then its breakdown. Never shrinks; the caller picks a form that fits. */
export const gitStatus = ({ Box, Text }: Draw, p: GitParts, form: BreakdownForm, labels: BandLabels['git']) => {
  const e = entries(p, form, labels)
  return (
    <Box flexShrink={0} paddingLeft={GAP}>
      <Text dimColor={p.isClean}>{p.count}</Text>
      {e.length > 0 && (
        <Text>
          {' '.repeat(BREAKDOWN_GAP)}
          {e.flatMap((x, i) => [
            ...(i === 0 ? [] : [<Text dimColor>{separator(form)}</Text>]),
            <Text color={x.color} dimColor={x.color === undefined}>
              {x.text}
            </Text>,
          ])}
        </Text>
      )}
    </Box>
  )
}
