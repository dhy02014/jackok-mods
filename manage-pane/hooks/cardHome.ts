import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { slashed } from './platform'
import { type Workspace, where } from './workspace'

// The workspace the session started in. A session that moves into another repo (a worktree of it, a
// `cd`) works with that repo's cards, and keeps the ones it started beside.

// In `$.state` for a plugin reload, which starts this module over in whatever directory the session is by then.
const cardStart = atom({ plugin: 'manage-pane', key: 'cardStart' } as const, '')
let startCwd: string | undefined
// What git said of `startCwd`: asked once.
let startAt: Workspace | undefined

export async function markStart($: EngineInterface, cwd: string | undefined) {
  const kept = await read($, cardStart).catch(() => '')
  const at = kept || (cwd === undefined ? '' : slashed(cwd))
  startCwd = at === '' ? undefined : at
  if (kept === '' && at !== '') await update($, cardStart, () => at)
}

// The workspace the session started in, when `here` is another one; undefined too when git was too slow to say.
export async function startWorkspace($: EngineInterface, here: Workspace): Promise<Workspace | undefined> {
  const cwd = startCwd ?? ((await read($, cardStart).catch(() => '')) || undefined)
  if (cwd === undefined || here.isTimedOut) return undefined
  if (here.cwd === cwd) startAt = here
  if (startAt?.cwd !== cwd) {
    const at = await where($, cwd)
    if (at.isTimedOut) return undefined
    startAt = at
  }
  return startAt.root === here.root ? undefined : startAt
}

// The roots whose cards the session shows: its own workspace's, then the one it started in.
export async function cardRoots($: EngineInterface, here: Workspace) {
  const start = await startWorkspace($, here)
  return start === undefined ? [here.root] : [here.root, start.root]
}
