import type { EngineInterface } from 'claude-code'

import type { HandoffCard } from '../types'
import { CLOSED_DIR, docPlan, freeName, tildify, withDocLine } from './cards'
import { baseName, exists, RUN_LIMIT } from './workspace'

// Closing a handoff card moves files and never deletes one: the never-overwrite move a closed card and its doc
// take into handoff/closed/. Nothing here reads or writes an atom.

const ignore = () => undefined

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/'))) || '/'

// Moves one file into `dir` under a name no file there has yet; never replaces or deletes
// anything, and on any failure the file stays where it was. `$.fs.rename` replaces a file at
// its target (v2.1.336), so the name is first claimed by a create-only write, which also makes
// the folder; rename then replaces only that empty claim, which a failed rename takes back.
export async function moveInto($: EngineInterface, from: string, dir: string): Promise<{ to: string } | { left: string }> {
  const taken = new Set((await $.fs.list(dir).catch(() => [])).map(en => en.name))
  const name = freeName(baseName(from), taken)
  const to = `${dir}/${name}`
  const claim = await $.fs.write(to, '', { ifVersion: 0 }).catch((err: unknown) => errorText(err))
  if (typeof claim === 'string') return { left: `could not claim ${name} in its folder: ${claim}` }
  if (!claim.isSet) return { left: `a file took the name ${name} in its folder meanwhile` }
  const failure = await $.fs.rename(from, to).then(() => undefined, (err: unknown) => errorText(err))
  if (failure === undefined) return { to }
  await $.fs.remove(to, { ifVersion: claim.version }).catch(ignore)
  return { left: `move failed: ${failure}` }
}

// The closed card's doc, per docPlan, then the checks that need `$`: a file rather than a
// folder, and one git tracks in this repo (which also refuses a path through a symlinked
// folder); without git nothing vouches for it, so it stays. One line for the result, or none
// when the card has no doc. The card has already moved to `closedAt`, so a failure here is
// reported, never a deny. Once the doc has moved, the closed copy's `doc:` line names its
// new path: an edit of that copy, the only write closing makes.
export async function retireDoc(
  $: EngineInterface,
  at: { root: string; isGit: boolean },
  home: string | undefined,
  card: HandoffCard,
  all: readonly HandoffCard[],
  closedAt: string,
) {
  const { root } = at
  const plan = docPlan(card, all, root, home)
  if (plan === undefined) return undefined
  const shown = (p: string) => (home === undefined ? p : tildify(p, home))
  const left = (why: string) => `Left its doc ${shown(plan.from)} in place: ${why}.`
  if (plan.left !== undefined) return left(plan.left)
  if (!(await exists($, plan.from))) return left('not found')
  const entry = (await $.fs.list(parentOf(plan.from)).catch(() => undefined))?.find(en => en.name === baseName(plan.from))
  if (entry === undefined) return left('its folder could not be listed')
  if (entry.kind === 'dir') return left('it is a folder')
  if (!at.isGit) return left('no git repo here to confirm it is tracked')
  const tracked = await $.process.run(['git', '--no-optional-locks', 'ls-files', '--error-unmatch', '--', plan.from], { cwd: root, ...RUN_LIMIT }).catch(() => undefined)
  if (tracked?.exitCode !== 0) return left('git does not track it in this repo')
  const moved = await moveInto($, plan.from, `${root}/${CLOSED_DIR}`)
  if ('left' in moved) return left(moved.left)
  const line = `Moved its doc ${shown(plan.from)} to ${shown(moved.to)}`
  const text = await $.fs.read(closedAt).catch(() => undefined)
  const edited = text === undefined ? undefined : withDocLine(String(text), shown(moved.to))
  const isWritten = edited !== undefined && (await $.fs.write(closedAt, edited).then(() => true, () => false))
  return isWritten ? line : `${line}\nThe closed card ${shown(closedAt)} still names its old doc path: its doc: line could not be edited.`
}
