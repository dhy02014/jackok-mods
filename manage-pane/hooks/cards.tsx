import type { HandoffCard, HandoffStatus } from '../types'
import { isUnder, isWindowsPath, slashed } from './platform'

// The handoff cards' pure half: the card format, workspace matching and ages; the tool specs
// are in ./cardSpec. Every hook is in ./register.tsx; nothing here takes `$`.

// Both relative to the workspace root: the repo's main checkout, also from a worktree, or
// the session's directory outside git. A closed card, and its retired doc, go into CLOSED_DIR.
export const DIR = 'handoff'
export const CLOSED_DIR = 'handoff/closed'
export const STALE_DAYS = 14

// A card's status mark in the tool rows; a closed card reads `✓` there.
export const MARK: Record<HandoffStatus, string> = { open: '●', hold: '◌', active: '◉' }
export const CLOSED_MARK = '✓'

export const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined)

export const asStatus = (v: unknown): HandoffStatus | undefined => (v === 'open' || v === 'hold' || v === 'active' ? v : undefined)

// The statuses a `card` call may give: `active` is set only by `open: true`, never by the model.
export const asGivenStatus = (v: unknown): 'open' | 'hold' | undefined => (v === 'open' || v === 'hold' ? v : undefined)

// One line: a frontmatter value never spans two.
export const oneLine = (s: string) => s.replace(/\s*\r?\n\s*/g, ' ').trim()

// ---- paths: stored with `~`, compared expanded ----

const trimSlash = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)

export const expandHome = (p: string, home: string) =>
  trimSlash(p === '~' ? home : p.startsWith('~/') ? `${home}${p.slice(1)}` : p)

export const tildify = (p: string, home: string) => {
  const q = slashed(p)
  return isUnder(q, home) ? `~${q.slice(home.length)}` : q
}

export const isAbsolute = (p: string) => p.startsWith('/') || /^[A-Za-z]:\//.test(p)

// `git rev-parse --path-format=absolute --git-common-dir --show-toplevel`: the common
// dir's parent is the main checkout, also from a worktree; a common dir not named
// `.git` (a submodule's) falls back to the toplevel. So does a bare repo's worktree, whose
// cards then live in that worktree: accepted. Git before 2.31 echoes the unknown flag and
// prints a relative common dir, so anything but two absolute lines is undefined.
export const rootOf = (out: string): string | undefined => {
  const lines = out.split('\n').map(l => l.trim()).filter(l => l !== '')
  if (lines.length !== 2 || !lines.every(isAbsolute)) return undefined
  const [common, top] = lines as [string, string]
  return common.endsWith('/.git') ? common.slice(0, -'/.git'.length) || '/' : top
}

// A doc path as stored, absolute; undefined for a `~` path with no home to expand it.
const docAt = (doc: string, home: string | undefined) =>
  home !== undefined ? slashed(expandHome(doc, home)) : doc.startsWith('~') ? undefined : slashed(doc)

const samePath = (a: string, b: string) => isUnder(a, b) && isUnder(b, a)

// The home folder or a filesystem root (`/`, `C:/`): outside git, no project to hold cards.
export const isNoProject = (root: string, home: string) => samePath(root, home) || /^(?:[A-Za-z]:)?\/*$/.test(slashed(root))

// One path holds the other, either way round, or both are the same.
const overlaps = (a: string, b: string) => isUnder(a, b) || isUnder(b, a)

// What closing `card` does with its doc: it follows the card into CLOSED_DIR only from
// inside the card's repo (a doc elsewhere is not the repo's to retire), never from inside
// handoff/ (other cards, closed/), and only when no card still open in `others` names it, a
// folder holding it, or a file inside it. `from` is the doc as found, for the result line.
// ./cardClosing's retireDoc adds the checks that need `$`: a file, not a folder, tracked by git.
export const docPlan = (
  card: HandoffCard,
  others: readonly HandoffCard[],
  root: string,
  home: string | undefined,
): { from: string; left?: string } | undefined => {
  if (card.doc === undefined) return undefined
  const from = docAt(card.doc, home)
  if (from === undefined) return { from: card.doc, left: 'HOME/USERPROFILE is unset' }
  if (from.split('/').some(s => s === '.' || s === '..')) return { from, left: 'the path has a . or .. segment' }
  if (!isUnder(from, root) || samePath(from, root)) return { from, left: 'outside this repo' }
  if (isUnder(from, `${root}/${DIR}`)) return { from, left: `it is inside ${DIR}/` }
  for (const c of others) {
    if (c.file === card.file || c.doc === undefined) continue
    const at = docAt(c.doc, home)
    // A `~` path with no home to expand it cannot be told apart: kept, as a sharer would be.
    if (at === undefined) return { from, left: `card ${c.file} names ${c.doc}, which cannot be compared` }
    if (!overlaps(at, from)) continue
    return { from, left: samePath(at, from) ? `card ${c.file} still names it` : `card ${c.file} names ${c.doc}, which overlaps it` }
  }
  return { from }
}

// `name` itself when no file in the folder has it, else `<stem>-2<ext>`, `-3`, ... (as freshFile
// numbers a slug): a move never lands on a file that is already there. Case-insensitive, as
// the default macOS and Windows file systems are.
export const freeName = (name: string, taken: ReadonlySet<string>) => {
  const low = new Set([...taken].map(n => n.toLowerCase()))
  const dot = name.lastIndexOf('.')
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  let candidate = name
  for (let n = 2; low.has(candidate.toLowerCase()); n++) candidate = `${stem}-${n}${ext}`
  return candidate
}

// ---- the card file ----

// A quoted scalar is unquoted; an unquoted one loses a trailing ` # comment`.
const scalar = (raw: string) => {
  const v = raw.trim()
  if (v.startsWith('"')) {
    try {
      return String(JSON.parse(v.slice(0, v.lastIndexOf('"') + 1)))
    } catch {
      return undefined
    }
  }
  if (v.startsWith("'")) return v.slice(1, v.lastIndexOf("'") > 0 ? v.lastIndexOf("'") : undefined).replace(/''/g, "'")
  return v.replace(/\s+#.*$/, '').trim()
}

// Undefined for anything short of a card: no frontmatter, no title or next, a bad
// status. An `updated` or `workspaces` line from an older card is ignored. Never throws.
export const parseCard = (file: string, text: string): HandoffCard | undefined => {
  try {
    const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/.exec(text)
    if (m === null) return undefined
    const raw = new Map<string, string>()
    for (const line of (m[1] ?? '').split(/\r?\n/)) {
      const kv = /^([A-Za-z][\w-]*)[ \t]*:(.*)$/.exec(line)
      if (kv !== null) raw.set(kv[1]!, kv[2]!)
    }
    const field = (k: string) => {
      const v = raw.get(k)
      return v === undefined ? undefined : str(scalar(v))
    }
    const title = field('title')
    const next = field('next')
    // A card written before `hold` was named so reads `on-hold`; the tool accepts only open and hold.
    const rawStatus = field('status')
    const status = !raw.has('status') ? 'open' : rawStatus === 'on-hold' ? 'hold' : asStatus(rawStatus)
    if (title === undefined || next === undefined || status === undefined) return undefined
    const doc = field('doc')
    const summary = field('summary')
    // The session that opened an `active` card; on any other status the line means nothing.
    const session = status === 'active' ? field('session') : undefined
    return {
      file,
      title,
      status,
      ...(session !== undefined ? { session } : {}),
      next,
      ...(summary !== undefined ? { summary } : {}),
      ...(doc !== undefined ? { doc } : {}),
      body: (m[2] ?? '').replace(/\s+$/, ''),
    }
  } catch {
    return undefined
  }
}

// Quoted only where an unquoted value would read back otherwise.
const yaml = (s: string) => (/^[\s"'[\]{}#&*!|>%@`,-]|: | #|\s$|^$/.test(s) ? JSON.stringify(s) : s)

export const cardText = (c: HandoffCard) =>
  [
    '---',
    `title: ${yaml(oneLine(c.title))}`,
    `status: ${c.status}`,
    ...(c.status === 'active' && c.session !== undefined ? [`session: ${yaml(oneLine(c.session))}`] : []),
    `next: ${yaml(oneLine(c.next))}`,
    ...(c.summary !== undefined ? [`summary: ${yaml(oneLine(c.summary))}`] : []),
    ...(c.doc !== undefined ? [`doc: ${yaml(oneLine(c.doc))}`] : []),
    '---',
    ...(c.body !== '' ? [c.body] : []),
    '',
  ].join('\n')

// ---- names ----

export const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '') || 'handoff'

export const isSlug = (s: string) => /^[a-z0-9][a-z0-9-]*$/.test(s)

export const slugOf = (file: string) => file.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '')

// A card by its filename (with or without `.md`) or its slug.
export const findCard = (cards: readonly HandoffCard[], key: string) =>
  cards.find(c => c.file === key || c.file === `${key}.md`) ?? cards.find(c => slugOf(c.file) === key)

// `<date>-<slug>.md`, `-2`, `-3`, ... past a slug a card already has and past any name in the
// folder (`names`, unreadable files and folders included), compared case-insensitively.
export const freshFile = (date: string, slug: string, cards: readonly HandoffCard[], names: readonly string[]) => {
  const used = new Set(cards.map(c => slugOf(c.file).toLowerCase()))
  const taken = new Set(names.map(n => n.toLowerCase()))
  const isFree = (s: string) => !used.has(s.toLowerCase()) && !taken.has(`${date}-${s}.md`.toLowerCase())
  let s = slug
  for (let n = 2; !isFree(s); n++) s = `${slug}-${n}`
  return `${date}-${s}.md`
}

// The card text with its one frontmatter `doc:` line now naming `doc`; undefined when the
// text has no frontmatter or not exactly one such line. Nothing else in the text changes.
export const withDocLine = (text: string, doc: string): string | undefined => {
  const m = /^(---\r?\n)([\s\S]*?)(\r?\n---[ \t]*(?:\r?\n[\s\S]*)?)$/.exec(text)
  if (m === null) return undefined
  const head = m[2]!
  if ((head.match(/^doc[ \t]*:/gm) ?? []).length !== 1) return undefined
  return `${m[1]}${head.replace(/^doc[ \t]*:.*$/m, `doc: ${yaml(oneLine(doc))}`)}${m[3]}`
}

// The card text with every frontmatter `status:` line replaced by one set to `status`, where the
// last one was (the one parseCard reads), and a `session:` line right after it naming `session`,
// or none when `session` is undefined; undefined when the text has no frontmatter. Each other line
// keeps its own ending, so a file mixing CRLF and LF changes only in those lines.
export const withStatusLine = (text: string, status: HandoffStatus, session?: string): string | undefined => {
  const m = /^(---\r?\n)([\s\S]*?)(\r?)(\n---[ \t]*(?:\r?\n[\s\S]*)?)$/.exec(text)
  if (m === null) return undefined
  // Split on \n only: a line keeps its \r, the last line the one before the closing ---.
  const lines = `${m[2]}${m[3]}`.split('\n')
  const isStatus = (l: string) => /^status[ \t]*:/.test(l)
  const last = lines.reduce((found, l, i) => (isStatus(l) ? i : found), -1)
  const kept: string[] = []
  let at = -1
  lines.forEach((l, i) => {
    if (i === last) at = kept.length
    if (!isStatus(l) && !/^session[ \t]*:/.test(l)) kept.push(l)
  })
  const set = [`status: ${status}`, ...(session !== undefined ? [`session: ${yaml(oneLine(session))}`] : [])]
  if (at >= 0) {
    const cr = lines[last]!.endsWith('\r') ? '\r' : ''
    kept.splice(at, 0, ...set.map(l => l + cr))
  } else {
    // Appended: the new lines end as the old last line did.
    const cr = m[3]!
    kept.push(...set.map(l => l + cr))
  }
  return `${m[1]}${kept.join('\n')}${m[4]}`
}

// ---- dates: the local calendar day ----

const pad = (n: number) => String(n).padStart(2, '0')

export const today = (now: number) => {
  const d = new Date(now)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const dayStart = (t: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

const daysBetween = (then: number, now: number) => Math.max(0, Math.round((dayStart(now) - dayStart(then)) / 86_400_000))

// When the card last changed: its file's mtime, so any edit counts, by the tool or by
// hand; the filename's creation date only when the listing gave no mtime.
const changedAt = (c: Pick<HandoffCard, 'file' | 'mtimeMs'>) => {
  if (c.mtimeMs !== undefined && c.mtimeMs > 0) return c.mtimeMs
  const m = /^(\d{4})-(\d{2})-(\d{2})-/.exec(c.file)
  return m === null ? 0 : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
}

// Whole calendar days from the card's last change to today, counted afresh each call.
export const cardAge = (c: Pick<HandoffCard, 'file' | 'mtimeMs'>, now: number) => daysBetween(changedAt(c), now)

// The age as the pane shows it: hours in the first day where the file's mtime is known (`<1h`, `3h`),
// else calendar days (`2d`).
export const ageLabel = (c: Pick<HandoffCard, 'file' | 'mtimeMs'>, now: number) => {
  const days = cardAge(c, now)
  if (c.mtimeMs === undefined || c.mtimeMs <= 0) return `${days}d`
  const hours = Math.floor((now - c.mtimeMs) / 3_600_000)
  return hours >= 24 ? `${Math.max(1, days)}d` : hours < 1 ? '<1h' : `${hours}h`
}

export const isStale = (c: Pick<HandoffCard, 'file' | 'mtimeMs'>, now: number) => cardAge(c, now) > STALE_DAYS

const RANK: Record<HandoffStatus, number> = { active: 0, open: 1, hold: 2 }

// Active, then open, then hold, then the most recently changed first.
export const ordered = (cards: readonly HandoffCard[]) =>
  [...cards].sort((a, b) => RANK[a.status] - RANK[b.status] || changedAt(b) - changedAt(a) || a.file.localeCompare(b.file))

// ---- what the model reads ----

// `dir` is the workspace's card folder as the model reads it: absolute, `~`-prefixed under home.
export const cardPath = (dir: string, c: HandoffCard) => `${dir}/${c.file}`

// The card folder as the model and the person read it: `~`-prefixed under home.
export const shownDir = (root: string, home: string | undefined) => {
  const dir = `${root}/${DIR}`
  return home === undefined ? dir : tildify(dir, home)
}

// The card folder in a tool result: absolute, as `card_list` gives it, so the model can Read it as given.
export const absDir = (root: string) => slashed(`${root}/${DIR}`)

// A card's doc field: `~`-prefixed or absolute, POSIX or Windows.
export const isPath = (s: string) => s === '~' || s.startsWith('~/') || s.startsWith('/') || isWindowsPath(s)

const pointer = (dir: string, c: HandoffCard, now: number) => {
  const age = cardAge(c, now)
  const stale = age > STALE_DAYS ? ', STALE — verify current state before acting' : ''
  return `${cardPath(dir, c)} "${c.title}" [${c.status}, updated ${age}d ago${stale}]`
}

// Pointers only: the cards may be stale or forgotten, so neither `next` nor a body
// goes in, and the line says not to act on them unasked.
// `start`: the cards of the repo the session started in, when it works in another.
export const contextText = (dir: string, cards: readonly HandoffCard[], now: number, start?: { dir: string; cards: readonly HandoffCard[] }) =>
  cards.length + (start?.cards.length ?? 0) === 0
    ? undefined
    : `Handoff cards exist for this workspace (pointers only — do not read or act on them unless the user asks to resume that work): ${[...ordered(cards).map(c => pointer(dir, c, now)), ...ordered(start?.cards ?? []).map(c => pointer(start?.dir ?? dir, c, now))].join('; ')}`

// One line per card, then one per `.md` file in the folder that does not parse as a card
// (`unreadable`, file names), so none goes unseen; `dir` and every path here are absolute,
// never `~`, so the model can Read them as given.
export const listText = (dir: string, cards: readonly HandoffCard[], home: string | undefined, unreadable: readonly string[] = []) =>
  [
    ...(cards.length === 0
      ? ['No handoff cards for this workspace.']
      : ordered(cards).map(c => {
          const doc = c.doc === undefined ? '' : ` (doc: ${home === undefined ? c.doc : slashed(expandHome(c.doc, home))})`
          return `[${c.status}] ${c.title} — ${cardPath(dir, c)}${doc}`
        })),
    ...[...unreadable].sort().map(name => `[unreadable] ${dir}/${name}`),
  ].join('\n')
