import type { EngineInterface } from 'claude-code'

import type { HandoffCard } from '../types'
import { DIR, isAbsolute, parseCard, rootOf } from './cards'
import { slashed } from './platform'

// The workspace as `$` reads it: the home folder, where the workspace root is, the handoff
// cards in its folder, and what git says about it. Nothing here writes, and nothing here reads or writes an atom.

// Windows has no HOME by default: USERPROFILE stands in.
export async function homeOf($: EngineInterface) {
  const home = (await $.env.get('HOME').catch(() => undefined)) || (await $.env.get('USERPROFILE').catch(() => undefined))
  return home === undefined || home === '' ? undefined : slashed(home)
}

// A queued card call waits on the one before it (see `serially` in ./cardQueue): no git run outlives this.
export const RUN_LIMIT = { timeoutMs: 5000 }

// The workspace is the repo's main checkout, so a git worktree of it reads
// and writes the cards of the checkout it came from, unpushed ones included. Git before
// 2.31 has no --path-format: its toplevel stands, a worktree's own. Without git, or outside
// a repo, the session's directory is the workspace. `isGit`: git resolved the root.
// `isTimedOut`: a git run failed only after RUN_LIMIT, so whether this is a repo is unknown
// and the session's directory may be the wrong workspace; a clock that fails never sets it.
export type Workspace = { root: string; cwd: string; isGit: boolean; isTimedOut: boolean }

export async function where($: EngineInterface, cwd?: string): Promise<Workspace> {
  const at = slashed(cwd ?? (await $.session.cwd()))
  let isTimedOut = false
  const git = async (args: string[]) => {
    const t0 = await $.clock.now().catch(() => undefined)
    const r = await $.process.run(['git', '--no-optional-locks', ...args], { cwd: at, ...RUN_LIMIT }).catch(() => undefined)
    if (r?.exitCode !== 0 && t0 !== undefined) {
      const t1 = await $.clock.now().catch(() => t0)
      if (t1 - t0 >= RUN_LIMIT.timeoutMs) isTimedOut = true
    }
    return r
  }
  const r = await git(['rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel'])
  let root = r?.exitCode === 0 ? rootOf(r.stdout) : undefined
  if (r?.exitCode === 0 && root === undefined) {
    const top = await git(['rev-parse', '--show-toplevel'])
    const line = top?.exitCode === 0 ? top.stdout.trim() : ''
    root = line.split('\n').length === 1 && isAbsolute(line) ? line : undefined
  }
  return { root: root ?? at, cwd: at, isGit: root !== undefined, isTimedOut }
}

export const GIT_SLOW = `card: git did not answer within ${RUN_LIMIT.timeoutMs / 1000} s; no card written. Call it again.`
export const LIST_SLOW = `card_list: git did not answer within ${RUN_LIMIT.timeoutMs / 1000} s; nothing listed. Call it again.`

export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

// A folder (handoff/closed/) is skipped: only the open cards are listed. `names` is every
// entry in handoff/, folders and unreadable files included, so a new card never takes one;
// `unreadable` is each `.md` file that does not read as a card, so `card_list` can name it.
export async function loadAll($: EngineInterface, root: string) {
  const dir = `${root}/${DIR}`
  const cards: HandoffCard[] = []
  const names: string[] = []
  const unreadable: string[] = []
  for (const en of await $.fs.list(dir).catch(() => [])) {
    names.push(en.name)
    if (en.kind === 'dir' || !en.name.endsWith('.md')) continue
    const text = await $.fs.read(`${dir}/${en.name}`).catch(() => undefined)
    const card = text === undefined ? undefined : parseCard(en.name, String(text))
    if (card !== undefined) cards.push({ ...card, mtimeMs: en.mtimeMs })
    else unreadable.push(en.name)
  }
  return { cards, names, unreadable }
}

// A listed card as its file reads now, with the version the file had before the read, which
// an update's write must still find. undefined when it no longer reads as a card.
export async function reread($: EngineInterface, path: string) {
  const stat = await $.fs.stat(path).catch(() => undefined)
  const text = await $.fs.read(path).catch(() => undefined)
  const card = text === undefined ? undefined : parseCard(baseName(path), String(text))
  return stat?.version === undefined || card === undefined ? undefined : { card: { ...card, mtimeMs: stat.mtimeMs }, version: stat.version }
}

// A card file's text as it reads now, with the version a write of it must still find.
export async function readRaw($: EngineInterface, path: string) {
  const stat = await $.fs.stat(path).catch(() => undefined)
  const text = await $.fs.read(path).catch(() => undefined)
  return stat?.version === undefined || text === undefined ? undefined : { text: String(text), version: stat.version }
}

export function exists($: EngineInterface, path: string) {
  return $.fs.exists(path).catch(() => false)
}

// Uncommitted changes in the workspace: zero without git or outside a repo. The repo's own
// card folder is left out (`:/` is the whole repo from any subfolder), so cards never count.
export async function dirtyCount($: EngineInterface) {
  const cwd = slashed(await $.session.cwd())
  const argv = ['git', '--no-optional-locks', 'status', '--porcelain', '--', ':/', `:(top,exclude)${DIR}/`]
  const git = await $.process.run(argv, { cwd }).catch(() => undefined)
  return git?.exitCode === 0 ? git.stdout.split('\n').filter(l => l.trim() !== '').length : 0
}

// The line a folder's first card gains when git would list the card folder as untracked:
// said once, and never for a repo whose cards are already there (tracked or not).
export async function unignoredNote($: EngineInterface, root: string, path: string, dir: string) {
  const r = await $.process
    .run(['git', '--no-optional-locks', 'check-ignore', '-q', '--', path], { cwd: root, ...RUN_LIMIT })
    .catch(() => undefined)
  return r?.exitCode === 1
    ? `${dir}/ is not git-ignored, so git status lists the cards. Tell the user they can add /${DIR}/ to .gitignore or .git/info/exclude to keep them local; do not edit either file unless asked.`
    : undefined
}
