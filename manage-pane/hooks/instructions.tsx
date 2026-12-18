import type { PaneInstruction } from '../types'
import { tilde } from './agents'
import { slashed } from './platform'
import type { Strings } from './strings'
import type { Draw } from './tasks'

// The instruction files' pure half: which ones the context carried this conversation, how
// many times each went in and how big its body was, read off the conversation the model is
// sent (`$.session.messages({ as: 'api' })`): every `Contents of <path>` framing the engine put
// inside a system reminder, in the first message's context or riding a tool result as a
// nested CLAUDE.md or a path-scoped rule. `prompt.context`, `prompt.attachment` and
// `session.compact` are not used: where an organization manages Claude Code they pass over
// an installed plugin. A compaction (or a rewind) shortens the conversation and drops the
// old copies, so a scan that finds fewer messages than the last one banks the last one's
// counts first. The hooks are in ./register.tsx.

export type Loads = Record<string, PaneInstruction>
export type Scan = Record<string, { kind: string; count: number; bytes?: number; lines?: number; from?: string }>
export type LastScan = { messages: number; live: Scan }

// The bank after a scan of `messages` messages: the last scan's copies join it when the
// conversation got shorter, since those copies were sent and are gone from the window.
export const bankIfShrunk = (shown: Loads, base: Loads, last: LastScan, messages: number): Loads =>
  messages < last.messages ? mergeLoads(shown, base, last.live) : base

const OPEN = '<system-reminder>'
const CLOSE = '</system-reminder>'
// The engine's framing line: `Contents of <path>:` or `Contents of <path> (<what it is>):`.
const CONTENTS = /^Contents of (.+?)(?: \([^()\n]*\))?:[ \t]*$/gm

// A string's length in UTF-8 bytes; the module has no TextEncoder to lean on.
export const utf8Bytes = (s: string) => {
  let n = 0
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4
  }
  return n
}

// The files one text frames as loaded, only inside a system reminder, so a tool's output
// that quotes the framing counts nothing. A file's span runs from its framing line to the
// next framing line or the reminder's close, whichever comes first, trimmed. The span can
// overrun the file: the engine may join other context (a hook's note, the token count) into
// the same reminder after a rule's body, so `scanLoads` trims it against the file on disk.
export const contentsIn = (text: string): { path: string; body: string }[] => {
  const found = [...text.matchAll(CONTENTS)].filter(m => text.lastIndexOf(OPEN, m.index) > text.lastIndexOf(CLOSE, m.index))
  return found.map((m, i) => {
    const start = m.index + m[0].length
    const close = text.indexOf(CLOSE, start)
    const end = Math.min(found[i + 1]?.index ?? text.length, close === -1 ? text.length : close)
    return { path: slashed(m[1]!), body: text.slice(start, end).trim() }
  })
}

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))

const FRONTMATTER = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/

// A file's text as the engine frames it: line ends as `\n`, its YAML frontmatter (a rule's
// `paths:`) left out, trimmed.
export const diskBody = (text: string) => text.replace(/\r\n?/g, '\n').replace(FRONTMATTER, '').trim()

// A copy's size: the file's own body when the span opens with it, so whatever followed in the
// reminder counts nothing; else (no file read, or it changed since it loaded) the whole span.
const copyOf = (body: string, disk: string | undefined) => (disk !== undefined && disk !== '' && body.startsWith(disk) ? disk : body)

// The `@path` imports a body writes, as written (a `\ ` standing for a space), in order: an
// `@` at a line's start or after whitespace, outside fenced code blocks and code spans, where
// the engine imports nothing either. A fence opens on a line with no later backtick and closes
// on a bare run of its own mark at least as long; a code span closes within its paragraph, and a
// fenced block ends one (its lines are left blank).
export const importsIn = (body: string): string[] => {
  let fence: string | undefined
  const prose = body
    .split('\n')
    .map(line => {
      if (fence === undefined) {
        const open = line.match(/^\s*(?:(`{3,})(?!.*`)|(~{3,}))/)
        fence = open?.[1] ?? open?.[2]
        return fence === undefined ? line : ''
      }
      const close = line.match(/^\s*(`{3,}|~{3,})[ \t]*$/)?.[1]
      if (close !== undefined && close[0] === fence[0] && close.length >= fence.length) fence = undefined
      return ''
    })
    .join('\n')
    .split(/\n[ \t]*\n/)
    .map(p => p.replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, ' '))
    .join('\n\n')
  return [...prose.matchAll(/(?:^|\s)@((?:\\ |\S)+)/g)].map(m => m[1]!.replace(/\\ /g, ' '))
}

// A drive-letter path folds case, as `isUnder` does.
const keyOf = (p: string) => (/^[A-Za-z]:/.test(p) ? p.toLowerCase() : p)

// An import's target as an absolute path: `~/` from `home`, an absolute one as is, any other
// from the importing file's directory; `.`, `..` and empty segments folded (a UNC path keeps its
// leading pair). Undefined with no home.
const resolveImport = (target: string, from: string, home: string | undefined) => {
  const t = slashed(target)
  const abs = t.startsWith('~/') ? (home === undefined ? undefined : `${home === '/' ? '' : home}/${t.slice(2)}`) : t.startsWith('/') || /^[A-Za-z]:\//.test(t) ? t : `${parentOf(from)}/${t}`
  if (abs === undefined) return undefined
  const out: string[] = []
  const lead = abs.startsWith('//') ? 1 : 0
  for (const [i, seg] of abs.split('/').entries()) {
    if (seg === '.' || (seg === '' && i > lead)) continue
    if (seg === '..' && out.length > 1) out.pop()
    else if (seg !== '..') out.push(seg)
  }
  return out.join('/')
}

// Which loaded file imported which: `bodies` holds each loaded file's text by path, in load
// order ('' where it could not be read). A target counts only when it is itself loaded; a
// sentence's closing punctuation after it is let go. The first importer in load order keeps a
// file, and an import that would close a loop is left out, so every chain ends at a file
// nothing imported.
export const importersOf = (bodies: Readonly<Record<string, string>>, home?: string): Record<string, string> => {
  const loaded = new Map(Object.keys(bodies).map(p => [keyOf(p), p]))
  const from: Record<string, string> = {}
  const loops = (importer: string, target: string) => {
    for (let up: string | undefined = importer; up !== undefined; up = from[up]) if (up === target) return true
    return false
  }
  for (const [path, body] of Object.entries(bodies)) {
    for (const written of importsIn(body)) {
      const hit = [written, written.replace(/[.,;:!?)\]]+$/, '')].flatMap(w => {
        const abs = resolveImport(w, path, home)
        const found = abs === undefined ? undefined : loaded.get(keyOf(abs))
        return found === undefined ? [] : [found]
      })[0]
      if (hit !== undefined && from[hit] === undefined && !loops(path, hit)) from[hit] = path
    }
  }
  return from
}

// A text's lines: an empty one has none, a last line with no newline still counts.
export const lineCount = (s: string) => (s === '' ? 0 : s.split('\n').length)

type ApiLike = { role?: unknown; content?: unknown }
type BlockLike = { type?: unknown; text?: unknown; content?: unknown }

// Each file's copies in the live conversation, in the order they first appear: `context` at
// a message's top level, `nested` inside a tool result. The model's own turns are skipped.
// The newest copy's size stands for the file: a reload after an edit carries the new body.
// `disk` holds each file's `diskBody` by path, where it could be read; a file one of the
// others imports (see `importersOf`) carries its importer as `from`.
export const scanLoads = (messages: readonly ApiLike[], disk: Readonly<Record<string, string>> = {}, home?: string): Scan => {
  const found: Scan = {}
  const add = (text: unknown, kind: string) => {
    if (typeof text !== 'string') return
    for (const { path, body } of contentsIn(text)) {
      const copy = copyOf(body, disk[path])
      const bytes = utf8Bytes(copy)
      const lines = lineCount(copy)
      const f = found[path]
      found[path] = f === undefined ? { kind, count: 1, bytes, lines } : { ...f, count: f.count + 1, bytes, lines }
    }
  }
  const walk = (content: unknown, kind: string) => {
    if (typeof content === 'string') return add(content, kind)
    if (!Array.isArray(content)) return
    for (const b of content as BlockLike[]) {
      if (b?.type === 'text') add(b.text, kind)
      else if (b?.type === 'tool_result') walk(b.content, 'nested')
    }
  }
  for (const m of messages) if (m.role === 'user') walk(m.content, 'context')
  const from = importersOf(Object.fromEntries(Object.keys(found).map(p => [p, disk[p] ?? ''])), home)
  for (const [path, by] of Object.entries(from)) found[path] = { ...found[path]!, from: by }
  return found
}

// The pane's list: what earlier context windows carried (`base`) plus the live window's
// copies. A path keeps the place it first took; a new one takes the next. Its size is the
// live window's copy, else the last one banked; so is its importer.
export const mergeLoads = (prev: Loads, base: Loads, live: Scan): Loads => {
  const next: Loads = {}
  let order = Math.max(0, ...[...Object.values(prev), ...Object.values(base)].map(f => f.order))
  for (const path of new Set([...Object.keys(base), ...Object.keys(live)])) {
    const count = (base[path]?.count ?? 0) + (live[path]?.count ?? 0)
    const kind = live[path]?.kind ?? base[path]?.kind ?? 'nested'
    const bytes = live[path]?.bytes ?? base[path]?.bytes
    const lines = live[path]?.lines ?? base[path]?.lines
    const f: PaneInstruction = { kind, count, order: prev[path]?.order ?? base[path]?.order ?? ++order }
    const from = (live[path] ?? base[path])?.from
    next[path] = { ...f, ...(bytes === undefined ? {} : { bytes }), ...(lines === undefined ? {} : { lines }), ...(from === undefined ? {} : { from }) }
  }
  return next
}

// A row's `depth` is how many imports lead to it: 0 for a file nothing listed imported.
export type LoadRow = { path: string; rel: string; depth: number; count: number; bytes?: number; lines?: number }
export type LoadGroup = { dir: string; rows: LoadRow[] }

// The shallowest directory at or above `dir` that itself holds a loaded file.
const rootOf = (dir: string, dirs: Set<string>) => {
  let root = dir
  for (let up = parentOf(dir); up !== ''; up = parentOf(up)) if (dirs.has(up)) root = up
  return root
}

// The files by workspace root, each written once as a header: a file at any depth below a
// directory that itself holds a loaded file joins it (`~/.claude` + `rules/style.md`,
// `memory/MEMORY.md`), so a config's rules and memory sit under its
// CLAUDE.md. Groups and rows keep load order, except that a file another listed file imports
// leaves its own place and follows its importer, one `depth` further in, wherever it lives: one
// outside the group's root is written by its path from `~` or `/`.
export const groupLoads = (all: Loads): LoadGroup[] => {
  const sorted = Object.entries(all).sort(([, a], [, b]) => a.order - b.order)
  const importerOf = (path: string, f: PaneInstruction) => (f.from !== undefined && f.from !== path && all[f.from] !== undefined ? f.from : undefined)
  const groups = new Map<string, LoadGroup>()
  const placed = new Set<string>()
  const place = (group: LoadGroup, path: string, f: PaneInstruction, depth: number) => {
    if (placed.has(path)) return
    placed.add(path)
    const rel = path.startsWith(`${group.dir}/`) ? path.slice(group.dir.length + 1) : tilde(path)
    group.rows.push({ path, rel, depth, count: f.count, bytes: f.bytes, lines: f.lines })
    for (const [kid, k] of sorted) if (importerOf(kid, k) === path) place(group, kid, k, depth + 1)
  }
  const tops = sorted.filter(([path, f]) => importerOf(path, f) === undefined)
  const dirs = new Set(tops.map(([path]) => parentOf(path)))
  // Stored importers that form a loop have no top above them: each such file stands as one.
  for (const [path, f] of [...tops, ...sorted]) {
    if (placed.has(path)) continue
    const dir = rootOf(parentOf(path), dirs)
    const group = groups.get(dir) ?? { dir, rows: [] }
    groups.set(dir, group)
    place(group, path, f, 0)
  }
  return [...groups.values()]
}

// What a listed file is, where its path says so: `skill` for a skill's own file
// (`skills/<name>/SKILL.md`), `rule` for a file below the `rules` directory of the CLI's config
// directory (`config`, where known) or of any `.claude` directory. Any other file has none.
export type LoadTag = 'skill' | 'rule'
export const loadTag = (path: string, config?: string): LoadTag | undefined => {
  if (/\/skills\/[^/]+\/SKILL\.md$/i.test(path)) return 'skill'
  if (/\/\.claude\/rules\/[^/]/.test(path)) return 'rule'
  const root = config === undefined ? '' : slashed(config).replace(/\/+$/, '')
  return root !== '' && keyOf(path).startsWith(`${keyOf(root)}/rules/`) ? 'rule' : undefined
}

// A path below its root shows at most its last three segments, `…/` standing for the rest; an
// absolute path's leading `/` is no segment.
const MAX_DEPTH = 3
export const shortRel = (rel: string) => {
  const parts = rel.split('/')
  const segments = parts[0] === '' ? parts.length - 1 : parts.length
  return segments > MAX_DEPTH ? `…/${parts.slice(-MAX_DEPTH).join('/')}` : rel
}

// A size in the pane's column: bytes under 1 KiB, else KiB with one decimal, whole from 100K.
export const formatBytes = (n: number) => (n < 1024 ? `${n}B` : n < 100 * 1024 ? `${(n / 1024).toFixed(1)}K` : `${Math.round(n / 1024)}K`)

// The sizes' and lines' totals, each undefined while no file has one (a file loaded before
// they were kept has none and adds nothing). The Prompt section's rule carries them.
export const loadsTotal = (all: Loads) => {
  const sum = (pick: (f: PaneInstruction) => number | undefined) => {
    const got = Object.values(all).flatMap(f => (pick(f) === undefined ? [] : [pick(f)!]))
    return got.length === 0 ? undefined : got.reduce((a, b) => a + b, 0)
  }
  return { bytes: sum(f => f.bytes), lines: sum(f => f.lines) }
}

// How many steps a branch moves in at most, so a long import chain leaves the name its room.
const MAX_INDENT = 3

// The size column's least width: `11.1K`.
const SIZE_COLUMNS = 5

// The Prompt section's body: per directory a dim header, then its files indented, each with its
// body's line count dim at its left (`312L`, right-aligned to the widest count shown so the `L`s
// stand in one column: `103L`, ` 23L`, `  1L`), one space either side of that column, and its
// size dim at the right edge, right-aligned in a column that always holds `11.1K` (two digits, a
// decimal and the unit; a longer size widens it for all rows), so the sizes' units stand in one
// column. A skill's file or a rule (see `loadTag`) carries `skill` or `rule` dim before its size,
// right-aligned in a column drawn only while some file has one; the name gives way to it.
// A file with no count keeps the column blank, so the names line up. An imported file's name follows a dim `└─`, two cells further in for each import above the first, up to MAX_INDENT. No load count: a file goes in once and rides every request
// after, so the count says nothing. A path too wide gives way from its start, so the file name
// and its size stay.
export const instructionsTree = ({ Box, Text }: Draw, t: Strings, all: Loads, config?: string) => {
  const groups = groupLoads(all)
  const tagOf = (path: string) => {
    const tag = loadTag(path, config)
    return tag === undefined ? '' : t.loadTags[tag]
  }
  const tagWidth = Math.max(0, ...Object.keys(all).map(p => tagOf(p).length))
  const counted = Object.values(all).flatMap(f => (f.lines === undefined ? [] : [`${f.lines}L`.length]))
  const lineWidth = Math.max(0, ...counted)
  const sizeWidth = Math.max(SIZE_COLUMNS, ...Object.values(all).map(f => (f.bytes === undefined ? 0 : formatBytes(f.bytes).length)))
  return (
    <Box key="pane-instructions" flexDirection="column">
      {groups.length === 0 && <Text dimColor>{t.noInstructions}</Text>}
      {groups.map(g => (
        <Box key={`pane-instruction-dir:${g.dir}`} flexDirection="column">
          <Text dimColor wrap="truncate-start">
            {tilde(g.dir)}
          </Text>
          {g.rows.map(r => (
            <Box key={`pane-instruction:${r.path}`} paddingLeft={lineWidth > 0 ? 1 : 2} flexDirection="row">
              {lineWidth > 0 && (
                <Box flexShrink={0} paddingRight={1}>
                  <Text dimColor>{(r.lines === undefined ? '' : `${r.lines}L`).padStart(lineWidth)}</Text>
                </Box>
              )}
              {r.depth > 0 && (
                <Box flexShrink={0} paddingLeft={2 * Math.min(r.depth - 1, MAX_INDENT)} paddingRight={1}>
                  <Text dimColor>└─</Text>
                </Box>
              )}
              <Box flexGrow={1} flexShrink={1}>
                <Text wrap="truncate-start">{shortRel(r.rel)}</Text>
              </Box>
              {tagWidth > 0 && (
                <Box flexShrink={0} paddingLeft={1}>
                  <Text key={`pane-instruction-tag:${r.path}`} dimColor>
                    {tagOf(r.path).padStart(tagWidth)}
                  </Text>
                </Box>
              )}
              {r.bytes !== undefined && (
                <Box flexShrink={0} paddingLeft={1}>
                  <Text key={`pane-instruction-size:${r.path}`} dimColor>
                    {formatBytes(r.bytes).padStart(sizeWidth)}
                  </Text>
                </Box>
              )}
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  )
}
