import { mock } from 'claude-code/testing'
import type { On } from 'claude-code'

import { cells } from '../hooks/strings'
import type { Fire } from './helpers'

// The engine stub and the fixtures every handoff card test file shares (the task and pane
// tests use ./helpers); not a test file itself.

export const WENT_THROUGH = 'stub: the load went through'

export const HOME = '/home/u'
export const MAIN = `${HOME}/repo`
export const CARDS = `${MAIN}/handoff`
export const CLOSED = `${MAIN}/handoff/closed`
export const OTHER = `${HOME}/other`
export const WORKTREE = `${MAIN}/.claude/worktrees/feat`
// Noon on 2026-10-11, local time: the day every age below is counted to.
export const NOW = new Date(2026, 9, 11, 12).getTime()

export const WRITE = 'mcp__manage-pane__card'
export const LIST = 'mcp__manage-pane__card_list'

export const card = (o: { title: string; status?: string; next?: string }) =>
  `---\ntitle: ${o.title}\nstatus: ${o.status ?? 'open'}\nnext: ${o.next ?? `next of ${o.title}`}\n---\n`

// The in-memory map keys every path POSIX-style: a Windows host hands `fs.*` native paths,
// and a POSIX host resolves `C:/...` against the plugin folder, as `<dir>/C:/...`.
// A second drive marker means the mod glued two absolute paths together: fail, never key it.
const norm = (path: string) => {
  if ((path.match(/[A-Za-z]:[\\/]/g) ?? []).length > 1) throw new Error(`doubled path: ${path}`)
  return path.replace(/\\/g, '/').replace(/^(?:.*\/)?[A-Za-z]:(?=\/)/, '')
}
// argv reaches the stub as the mod built it, never resolved against the mod folder.
const argvNorm = (path: string) => path.replace(/\\/g, '/').replace(/^[A-Za-z]:(?=\/)/, '')

// The engine's side: HOME, the session's cwd, git answering per directory, and a file
// system in memory that acts as the engine's does: each file has a version, a write or
// remove given ifVersion acts only on that version (0: absent), a write creates its folder,
// and rename replaces a file already at its target.
export const stub = (
  on: On,
  o: {
    files?: Record<string, string>
    cwd?: string
    env?: Record<string, string>
    git?: Record<string, string>
    // Lines `git status --porcelain` prints in MAIN; every other repo is clean.
    dirty?: number
    // Paths `git status --porcelain` lists as untracked in MAIN, honouring an exclude pathspec.
    dirtyPaths?: string[]
    // `git check-ignore` exits 1 for the card: no ignore rule covers handoff/ (0 otherwise).
    isCardDirUnignored?: boolean
    // What `$.tool.check` answers for every call; 'ask' when left out.
    check?: 'allow' | 'ask' | 'deny' | 'throw'
    isGitMissing?: boolean
    // Git before 2.31: rev-parse echoes the unknown --path-format and prints a relative common dir.
    isGitOld?: boolean
    // Paths `git ls-files --error-unmatch` does not know; every other path is tracked.
    untracked?: string[]
    // Files the folder listing leaves out, as one taken between the listing and the write would be.
    unlisted?: string[]
    language?: string
    // 'closed': every write under handoff/closed/ fails, as in a folder that cannot be created.
    fail?: 'closed' | 'rename'
    // What `$.store` holds before the session starts.
    store?: Record<string, unknown>
  } = {},
) => {
  // Each `$.clock.after` the mod schedules, recorded on its way to the mock clock (a name
  // takes one `on`, so the mock's own handler is wrapped as it registers).
  const afters: unknown[] = []
  const recording = ((name: string, ...rest: unknown[]) => {
    const i = rest.findIndex(a => typeof a === 'function')
    if (name !== 'clock.after' || i < 0) return (on as (...a: unknown[]) => unknown)(name, ...rest)
    const handler = rest[i] as (...a: unknown[]) => unknown
    rest[i] = (...a: unknown[]) => {
      afters.push(a[1])
      return handler(...a)
    }
    return (on as (...a: unknown[]) => unknown)(name, ...rest)
  }) as On
  const clock = mock.clock(recording, { now: NOW })
  // The next folder listing answers the files as they are now, once the test advances the clock
  // by `ms` (holdNextList); later listings answer at once.
  let held: { ms: number; files: Map<string, string> } | undefined
  const holdNextList = (ms: number) => (held = { ms, files: new Map(files) })
  mock.env(on, o.env ?? { HOME })
  mock.store(on, o.store ?? {})
  if (o.language !== undefined) on('settings.read', () => ({ value: { language: o.language } }))
  const check = o.check ?? 'ask'
  const files = new Map(Object.entries(o.files ?? {}))
  const dirs = new Set<string>()
  const isDir = (d: string) => dirs.has(d) || [...files.keys(), ...dirs].some(p => p.startsWith(`${d}/`))
  const exists = (p: string) => files.has(p) || isDir(p)
  const runs: string[][] = []
  // Set `ms` above 0 and every rev-parse after it answers, failed, only that much later.
  const gitHang = { ms: 0 }
  // Set `isOn` and every fs.write after it never settles, as on a stuck network drive.
  const writeHang = { isOn: false }
  // The next fs.exists answers only after this many ms (once).
  const existsHang = { ms: 0 }
  // A seeded card was last changed at noon of its filename's date; a write changes it now.
  const mtimes = new Map<string, number>()
  const mtimeOf = (p: string) => {
    const m = /\/(\d{4})-(\d{2})-(\d{2})-[^/]*$/.exec(p)
    return mtimes.get(p) ?? (m === null ? NOW : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime())
  }
  const session = { id: 'sid-1', cwd: o.cwd ?? MAIN }
  const git: Record<string, string> = {
    [MAIN]: `${MAIN}/.git\n${MAIN}`,
    [WORKTREE]: `${MAIN}/.git\n${WORKTREE}`,
    ...o.git,
  }
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: session.id }))
  // The next session.id answers only after this many ms (once).
  const idHang = { ms: 0 }
  on('session.id', () => {
    const answer = { value: session.id }
    if (idHang.ms === 0) return answer
    const ms = idHang.ms
    idHang.ms = 0
    return clock.sleep(ms).then(() => answer)
  })
  on('session.cwd', () => ({ value: session.cwd }))
  // What the mod registered, as it was handed over.
  const registered: { name: string; description?: string }[] = []
  // Each tool spec whole, traits included.
  const specs: Record<string, unknown>[] = []
  on('command.register', ($, e) => {
    registered.push({ name: `/${e.name}`, description: e.description })
    return { value: { command: e.name } }
  })
  on('tool.register', ($, e) => {
    registered.push({ name: e.name, description: e.description })
    specs.push({ ...e })
    return { value: { tool: `mcp__manage-pane__${e.name}` } }
  })
  on('turn.complete', () => ({ text: '' }))
  // A load (/clear, /resume, /branch, /rewind) the mod passed on reaches this stub. The kit lets a
  // test's session.load hook answer only { skip } or what next() answered, and nothing is under
  // it, so the stub records the load and skips with WENT_THROUGH.
  const loads: unknown[] = []
  on('session.load', ($, e) => {
    loads.push(e)
    return { skip: WENT_THROUGH }
  })
  on('session.state', ($, e) => ({ status: e.status }))
  // Each write the mod asked the exit to wait for, by label.
  const waits: string[] = []
  on('session.waitUntil', ($, e) => (waits.push(e.label ?? ''), { value: undefined }))
  on('classic.CwdChanged', () => ({}))
  // The pane, so a test can mount it beside the cards.
  const panes = new Set<string>()
  on('ui.open', ($, e) => {
    panes.add(e.id)
    return { value: { isPlaced: true as const } }
  })
  on('ui.close', ($, e) => {
    panes.delete(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: [...panes].map(id => ({ id, title: 'Manage', isShown: true, isPlaced: true })) as never }))
  // The engine's verdict for a card call: 'ask' as a session with no rule for the tool gives;
  // 'throw' as an engine that cannot answer the check.
  const checks: unknown[] = []
  on('tool.check', ($, e) => {
    checks.push(e)
    if (check === 'throw') throw new Error('tool.check unavailable')
    return { decision: check, reason: 'deny rule mcp__manage-pane__card' }
  })
  // Each file's version: 0 while absent, a new number on every write.
  const versions = new Map<string, number>()
  let nextVersion = 1
  const versionOf = (p: string) => (files.has(p) ? (versions.get(p) ?? 1000) : 0)
  const put = (p: string, text: string) => {
    files.set(p, text)
    mtimes.set(p, NOW)
    versions.set(p, ++nextVersion)
  }
  // Set `at` and the next fs.write runs it first, as another session's write landing just before.
  const race: { at?: (path: string) => void } = {}
  on('fs.write', ($, e) => {
    if (writeHang.isOn) return new Promise<never>(() => {})
    const path = norm(e.path)
    const before = race.at
    race.at = undefined
    before?.(path)
    if (o.fail === 'closed' && path.includes('/handoff/closed/')) return { deny: `EACCES: permission denied, mkdir '${CLOSED}'` }
    if (e.ifVersion === undefined) {
      put(path, e.text)
      return { value: undefined }
    }
    if (versionOf(path) !== e.ifVersion) return { value: { isSet: false, version: versionOf(path) } }
    put(path, e.text)
    return { value: { isSet: true, version: versionOf(path) } }
  })
  on('fs.stat', ($, e) => {
    const path = norm(e.path)
    if (!exists(path)) return { deny: 'ENOENT' }
    return { value: { kind: files.has(path) ? 'file' : 'dir', size: 1, mtimeMs: mtimeOf(path), isLink: false, version: versionOf(path) } }
  })
  // The engine's rename moves one file, replaces a file at its target, and creates the target's folder.
  const renames: [string, string][] = []
  on('fs.rename', ($, e) => {
    const [from, to] = [norm(e.from), norm(e.to)]
    renames.push([from, to])
    if (o.fail === 'rename') return { deny: `EACCES: permission denied, rename '${from}'` }
    if (!files.has(from) || isDir(to)) return { deny: 'ENOENT' }
    files.set(to, files.get(from)!)
    mtimes.set(to, mtimeOf(from))
    versions.set(to, versionOf(from))
    files.delete(from)
    versions.delete(from)
    return { value: undefined }
  })
  on('fs.remove', ($, e) => {
    const path = norm(e.path)
    if (e.ifVersion !== undefined && versionOf(path) !== e.ifVersion) return { value: { isDeleted: false, version: versionOf(path) } }
    files.delete(path)
    versions.delete(path)
    return { value: e.ifVersion === undefined ? undefined : { isDeleted: true, version: 0 } }
  })
  on('fs.read', ($, e) => (files.has(norm(e.path)) ? { value: files.get(norm(e.path))! } : { deny: 'ENOENT' }))
  on('fs.exists', ($, e) => {
    const answer = { value: exists(norm(e.path)) }
    if (existsHang.ms === 0) return answer
    const ms = existsHang.ms
    existsHang.ms = 0
    return clock.sleep(ms).then(() => answer)
  })
  // Every folder listing asked for, as its path came.
  const lists: string[] = []
  on('fs.list', ($, e) => {
    lists.push(e.path)
    const dir = norm(e.path)
    if (!isDir(dir)) return { deny: 'ENOENT' }
    // A held listing answers the files as they were when the hold was set.
    const source = held === undefined ? files : held.files
    const kinds = new Map<string, 'file' | 'dir'>()
    for (const p of [...source.keys(), ...dirs]) {
      if (!p.startsWith(`${dir}/`) || o.unlisted?.includes(p)) continue
      const rest = p.slice(dir.length + 1)
      const name = rest.split('/')[0]!
      kinds.set(name, rest === name && source.has(p) ? 'file' : 'dir')
    }
    const value = [...kinds].map(([name, kind]) => ({ name, kind, size: 1, mtimeMs: mtimeOf(`${dir}/${name}`), isLink: false }))
    if (held === undefined) return { value }
    const { ms } = held
    held = undefined
    return clock.sleep(ms).then(() => ({ value }))
  })
  const done = (exitCode: number, stderr = '') => ({
    value: { exitCode, stdout: '', stderr, isStdoutTruncated: false, isStderrTruncated: false },
  })
  on('process.run', ($, e) => {
    const argv = [...e.argv]
    runs.push(argv)
    if (argv[0] === 'git') {
      if (o.isGitMissing === true) return { deny: 'spawn git ENOENT' }
      // A git that hangs: the run is killed at its timeout and rejects, once the test advances that far.
      if (gitHang.ms > 0 && argv.includes('rev-parse')) return clock.sleep(gitHang.ms).then(() => ({ deny: 'timed out' }))
      const out = git[e.init?.cwd ?? session.cwd]
      if (out === undefined) return done(128, 'fatal: not a git repository')
      const dirty = (e.init?.cwd ?? session.cwd) === MAIN ? (o.dirty ?? 0) : 0
      const top = out.split('\n').at(-1)!
      // Every git run the mod makes takes no optional locks (the subcommand follows the flag).
      if (argv[1] !== '--no-optional-locks') return done(129, 'stub: git run without --no-optional-locks')
      const args = argv.slice(1)
      const sub = args[1]
      if (sub === 'check-ignore') return done(o.isCardDirUnignored === true ? 1 : 0)
      // `:(top,exclude)<dir>/` drops every listed path under <dir>/ at the repo root, as real git does.
      const excluded = argv.flatMap(a => /^:\(top,exclude\)(.+)$/.exec(a)?.[1] ?? [])
      const listed = (e.init?.cwd ?? session.cwd) === MAIN ? (o.dirtyPaths ?? []) : []
      const paths = listed.filter(p => !excluded.some(x => p.startsWith(x)))
      const stdout =
        sub === 'status'
          ? Array.from({ length: dirty }, (_, i) => ` M f${i}\n`).join('') + paths.map(p => `?? ${p}\n`).join('')
          : sub === 'ls-files'
            ? `${argv.at(-1)}\n`
            : o.isGitOld && args.includes('--path-format=absolute')
              ? `--path-format=absolute\n.git\n${top}\n`
              : args.length === 3 && args[2] === '--show-toplevel'
                ? `${top}\n`
                : `${out}\n`
      if (sub === 'ls-files' && o.untracked?.includes(argvNorm(argv.at(-1)!))) {
        return done(1, `error: pathspec '${argv.at(-1)}' did not match any file(s) known to git`)
      }
      return { value: { ...done(0).value, stdout } }
    }
    return done(1, `${argv[0]}: not stubbed`)
  })
  return { files, session, runs, renames, race, put, loads, specs, registered, checks, clock, holdNextList, gitHang, writeHang, existsHang, idHang, afters, panes, lists, waits }
}

export const UPDATE = 'mcp__manage-pane__task_update'
export const TASKS = 'mcp__manage-pane__task_list'

// The dock's width: a pane mounted for a card test is this wide.
export const DOCK = 44

export const mountDock = ($: Fire, bodyRows: number, surface: 'terminal' | 'desktop' = 'terminal') =>
  $.ui.mount({
    plugin: 'manage-pane',
    surface,
    component: 'Pane',
    requestId: 'manage-pane',
    props: { title: 'Manage', isFocused: false, bodyColumns: DOCK, placement: 'dock', scroll: { offset: 0, bodyRows }, view: {} },
  })

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown }

const kidsOf = (n: Node): unknown[] => [n.children ?? n.props?.children].flat(Infinity as 1).filter(c => c !== undefined && c !== null && c !== false && c !== true && c !== '')

const textOf = (n: unknown): string => {
  if (typeof n === 'string') return n
  if (typeof n === 'number') return String(n)
  if (n === null || typeof n !== 'object') return ''
  const el = n as Node
  return el.type === 'Button' && typeof el.props?.label === 'string' ? el.props.label : kidsOf(el).map(textOf).join('')
}

// A drawn tree as the rows a `columns`-wide terminal shows: a column Box stacks its children
// (its left padding in front of each), a Text is one row, and a row Box sets its children side
// by side, the last at the right edge when it spreads them.
export const rowsOf = (n: unknown, columns: number): string[] => {
  if (Array.isArray(n)) return n.flatMap(c => rowsOf(c, columns))
  if (typeof n === 'string') return n === '' ? [] : [n]
  if (n === null || typeof n !== 'object') return []
  const el = n as Node
  if (el.type !== 'Box') return [textOf(el)]
  const p = el.props ?? {}
  if (p.display === 'none') return []
  const pad = typeof p.paddingLeft === 'number' ? p.paddingLeft : 0
  if (p.flexDirection === 'column') return kidsOf(el).flatMap(k => rowsOf(k, columns - pad)).map(r => ' '.repeat(pad) + r)
  // A row Box around one child (an indent) shows that child's rows.
  if (kidsOf(el).length === 1) return rowsOf(kidsOf(el)[0], columns - pad).map(r => ' '.repeat(pad) + r)
  const parts = kidsOf(el).map(k => rowsOf(k, columns).join(''))
  if (p.justifyContent !== 'space-between' || parts.length < 2) return [' '.repeat(pad) + parts.join('')]
  const left = parts.slice(0, -1).join('')
  const right = parts.at(-1)!
  return [left + ' '.repeat(Math.max(1, columns - cells(left) - cells(right))) + right]
}

// The mounted pane as its rows, trailing blanks trimmed.
export const paneRows = async (ui: { drawn: () => Promise<unknown> }, columns = DOCK) => rowsOf(await ui.drawn(), columns).map(r => r.replace(/\s+$/, ''))

export const said = (r: { result?: unknown; text?: string; deny?: string }) => String(r.deny ?? r.text ?? r.result)

// Closing only ever moves, through the engine's own rename: every command the mod runs is git.
export const onlyGit = (runs: string[][]) => runs.every(argv => argv[0] === 'git')

export const HELD_LOAD = (n: number) =>
  `${n} uncommitted ${n === 1 ? 'change is' : 'changes are'} left. If the work goes on later, ask Claude to write a handoff card. To go ahead anyway, run the same command again.`
