import type { EngineInterface } from 'claude-code'

const ignore = () => undefined

// Card calls run one at a time: a script's concurrent calls would otherwise list the folder
// together and pick, then write, the same new file. A queued call's wait counts against its
// hook's time limit (the call's own `next.budget.ms`), so the body checks what is left before
// it starts. HOOK_LIMIT_MS stands in only when the engine gives no budget.
export const HOOK_LIMIT_MS = 10_000
export const QUEUE_MARGIN_MS = 1000
export const QUEUED = 'card: earlier card calls took too long, so this one did not run; no card changed. Call it again.'
// A later call waits on a run for at most that run's hook limit, so one `$.fs` call that never
// settles cannot hold every later call; a non-interactive session starts no timer.
let isInteractive = true
let cardQueue: Promise<unknown> = Promise.resolve()

export function setInteractive(value: boolean) {
  isInteractive = value
}

// Also read by register.tsx: a non-interactive session runs no git on start or on a state change.
export function interactive() {
  return isInteractive
}

// The bound starts when a call's turn comes, so a slow call that is not stuck keeps the queue
// for its full limit and never overlaps the next one.
// `late()` turns true once the bound let the queue past this run: a run that resumes after it
// must not write, since a later call may already have written the same card.
export function serially<T>($: EngineInterface, limitMs: number, run: (late: () => boolean) => Promise<T>): Promise<T> {
  let timer: { cancel: () => void } | undefined
  let isLate = false
  let release: () => void = ignore
  const stalled = new Promise<void>(resolve => (release = () => { isLate = true; resolve() }))
  const turn = cardQueue.then(() => {
    if (isInteractive) {
      try {
        timer = $.clock.after(limitMs, release)
      } catch {
        // No clock: the queue waits on the run alone.
      }
    }
    return run(() => isLate)
  })
  const settled = turn.then(
    () => timer?.cancel(),
    () => timer?.cancel(),
  )
  cardQueue = Promise.race([settled, stalled]).catch(ignore)
  return turn
}
