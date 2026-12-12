// A task call's time: its wait in the mod's queue counts against the hook's limit. Takes no `$`
// and holds only the set of begun call ids; the queue itself (`serial`) uses `$` and is in ./register.tsx.

// The queue bound when the engine gives a call no `budget.ms` (engines before v2.1.339, whose limit was 10 s).
export const HOOK_LIMIT_MS = 10_000
export const QUEUE_MARGIN_MS = 1000

export const QUEUED_TOO_LONG = 'manage-pane: earlier task calls took too long, so this one did not run; the list is unchanged. Call it again.'

type Budgeted = { signal?: { aborted?: boolean }; budget?: { ms?: number; remainingMs?: number } } | undefined

// Too little left to start a body that would write; an engine with no budget never is.
export const isOutOfTime = (next: Budgeted) =>
  next?.signal?.aborted === true || (next?.budget?.remainingMs ?? Infinity) <= QUEUE_MARGIN_MS

// A failed task call's answer: one the engine timed out before its body began did nothing and
// may be called again; one that began (or carries no id) may already have written.
export const failureText = (errorKind: unknown, toolUseId: string | undefined, started: ReadonlySet<string>) =>
  errorKind === 'timeout' && toolUseId !== undefined && !started.has(toolUseId)
    ? QUEUED_TOO_LONG
    : 'manage-pane: the task tool failed; the list is unchanged.'

// The tool_use_ids whose task body has begun, for `failureText`.
const started = new Set<string>()

// A task hook's error handler: a call the engine timed out while it waited in the queue is told to call again.
export const failedOrQueued = (_: unknown, e: { tool_use_id?: string }, next?: { error?: { kind?: unknown } }) => ({
  deny: failureText(next?.error?.kind, e.tool_use_id, started),
})

// A task call's body: refused when its time ran out while queued (the engine answers that
// call with the error handler while a late body would still write), marked begun otherwise.
export const taskBody = <T,>(next: Parameters<typeof isOutOfTime>[0], id: string | undefined, body: () => Promise<T>) => async () => {
  if (isOutOfTime(next)) return { deny: QUEUED_TOO_LONG }
  if (id !== undefined) started.add(id)
  try {
    return await body()
  } finally {
    if (id !== undefined) started.delete(id)
  }
}
