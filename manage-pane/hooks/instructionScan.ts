import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { bankIfShrunk, diskBody, mergeLoads, scanLoads } from './instructions'
import { interactive } from './session'
import { homeOf } from './workspace'

// The instruction files' `$` half: the list the pane's Prompt section shows, recounted from
// the main conversation as the model is sent it. The pure half is ./instructions; the hooks that
// call these are in ./register.tsx. The atoms below are read and written here only.

const instructions = atom({ plugin: 'manage-pane', key: 'instructions' } as const, {}, { shape: 'v1' })
const instructionsBase = atom({ plugin: 'manage-pane', key: 'instructionsBase' } as const, {}, { shape: 'v1' })
const instructionsLast = atom({ plugin: 'manage-pane', key: 'instructionsLast' } as const, { messages: 0, live: {} }, { shape: 'v1' })

const ignore = () => undefined

// Each loaded file is read back so its size ends where the file does; one that cannot be read
// is sized by its span in the conversation. The same texts say which file imported which.
async function scanOnce($: EngineInterface) {
  const messages = await $.session.messages({ as: 'api' })
  const paths = Object.keys(scanLoads(messages))
  const disk = Object.fromEntries(await Promise.all(paths.map(async p => [p, diskBody(await $.fs.read(p).catch(() => ''))] as const)))
  const live = scanLoads(messages, disk, await homeOf($))
  const shown = await read($, instructions)
  const last = await read($, instructionsLast)
  const base = await update($, instructionsBase, b => bankIfShrunk(shown, b, last, messages.length))
  await update($, instructionsLast, () => ({ messages: messages.length, live }))
  await update($, instructions, prev => mergeLoads(prev, base, live))
}

// The list recounted: the bank (copies a compaction or a rewind took out) plus the live window's copies.
// One at a time: two scans reading the same last scan would bank a shrink twice.
let scanning: Promise<void> = Promise.resolve()
export function scanInstructions($: EngineInterface) {
  return (scanning = scanning.catch(ignore).then(() => scanOnce($)))
}

// A main-loop call's scan, on the clock (off the call's path); calls that end before it runs share it.
// A non-interactive session skips it: only the pane shows the list, and turn.complete still scans.
// A refused timer neither throws nor fires, so a scan queued SCAN_LOST_MS ago counts as lost.
const SCAN_LOST_MS = 1000
let scanQueuedAt: number | undefined
export async function queueScan($: EngineInterface) {
  if (!interactive()) return
  const now = await $.clock.now()
  if (scanQueuedAt !== undefined && now - scanQueuedAt < SCAN_LOST_MS) return
  scanQueuedAt = now
  try {
    $.clock.after(1, () => {
      scanQueuedAt = undefined
      void scanInstructions($).catch(ignore)
    })
  } catch {
    scanQueuedAt = undefined
  }
}

export async function loadsShown($: EngineInterface) {
  return read($, instructions)
}

// A /clear loads the instruction files afresh: the list, its bank and its last scan all go.
export async function resetInstructions($: EngineInterface) {
  await update($, instructions, () => ({}))
  await update($, instructionsBase, () => ({}))
  await update($, instructionsLast, () => ({ messages: 0, live: {} }))
}
