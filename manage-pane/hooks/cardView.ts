import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { cardRoots, markStart } from './cardHome'
import { paneCards } from './handoffTree'
import { interactive } from './session'
import { baseName, loadAll, where } from './workspace'

// The workspace's open cards as the pane's Handoff section last read them. Another session may
// write or close a card at any time, so the view is read again at session start, on a cwd
// change, when the session stops being busy, and after this session's own card writes; none of
// those waits on the git probe. A
// non-interactive session draws no pane: it reads nothing here and runs no git.

const cardView = atom({ plugin: 'manage-pane', key: 'cardView' } as const, { roots: [], cards: [] }, { shape: 'v3' })

const ignore = () => undefined

// Only the newest refresh writes the view: an unawaited one that ends after a later one would
// put older cards back.
let refreshSeq = 0
// The session's status as session.state last said it: a refresh runs only on a change.
let lastStatus: string | undefined

export async function cardsShown($: EngineInterface) {
  return (await read($, cardView)).cards
}

// `roots`: the workspace's own, then the one the session started in, whose cards carry its name.
export async function reloadCards($: EngineInterface, roots: readonly string[], seq = ++refreshSeq) {
  if (!interactive()) return
  const lists = await Promise.all(roots.map(async (root, i) => paneCards(root, (await loadAll($, root)).cards, i === 0 ? undefined : baseName(root))))
  if (seq === refreshSeq) await update($, cardView, () => ({ roots: [...roots], cards: lists.flat() }))
}

// The view read again where it was last read: no git run, so a tool call may await it.
export async function reloadShown($: EngineInterface) {
  const { roots } = await read($, cardView)
  if (roots.length > 0) await reloadCards($, roots)
}

// A git run past its limit leaves the root unknown: the last known root is read again, since this
// refresh's sequence has already put any reload still out aside. Under that same sequence, and
// only while it is still the newest: a refresh begun since has the newer answer.
export async function refreshCards($: EngineInterface, cwd?: string) {
  if (!interactive()) return
  const seq = ++refreshSeq
  const at = await where($, cwd)
  if (!at.isTimedOut) return reloadCards($, await cardRoots($, at), seq)
  const { roots } = await read($, cardView)
  if (roots.length > 0 && seq === refreshSeq) await reloadCards($, roots, seq)
}

export async function cardsOnStart($: EngineInterface, cwd: string | undefined) {
  lastStatus = undefined
  await markStart($, cwd)
  return refreshCards($, cwd)
}

// Idle (a turn ended) or waiting (a prompt or dialog is up), once per change, never while busy.
// Left running: its git probe never holds the session, and its view write redraws the pane.
export function cardsOnState($: EngineInterface, status: string) {
  const was = lastStatus
  lastStatus = status
  if (interactive() && status !== was && status !== 'busy') void refreshCards($).catch(ignore)
}
