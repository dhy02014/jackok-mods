import { expect, mock, test } from 'claude-code/testing'
import { START, CREATE, stub, said } from './helpers'
import { failureText, isOutOfTime, QUEUE_MARGIN_MS, QUEUED_TOO_LONG } from '../hooks/queue'

// The test host's `next.budget.ms` for a tool call: the engine's 40 s hook limit.
const BUDGET_MS = 40_000

test('a queued task call runs only with more than the margin left; an engine with no budget always runs it', () => {
  expect(isOutOfTime(undefined)).toBe(false)
  expect(isOutOfTime({})).toBe(false)
  expect(isOutOfTime({ budget: { remainingMs: QUEUE_MARGIN_MS + 1 } })).toBe(false)
  expect(isOutOfTime({ budget: { remainingMs: QUEUE_MARGIN_MS } })).toBe(true)
  expect(isOutOfTime({ budget: { remainingMs: 0 } })).toBe(true)
  expect(isOutOfTime({ signal: { aborted: true }, budget: { remainingMs: 9000 } })).toBe(true)
})

test('a task call timed out before its body began is told to call again; any other failure is the generic one', () => {
  const generic = 'manage-pane: the task tool failed; the list is unchanged.'
  expect(failureText('timeout', 'tu1', new Set())).toBe(QUEUED_TOO_LONG)
  expect(QUEUED_TOO_LONG).toMatch(/Call it again\.$/)
  // Its body had begun: it may have written.
  expect(failureText('timeout', 'tu1', new Set(['tu1']))).toBe(generic)
  // No id to tell whether it began.
  expect(failureText('timeout', undefined, new Set())).toBe(generic)
  expect(failureText('throw', 'tu1', new Set())).toBe(generic)
  expect(failureText(undefined, 'tu1', new Set())).toBe(generic)
})

test('a task run that never settles holds later task calls for its own hook budget, not a fixed 10 s', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const hang = { isOn: false }
  stub(on, { stallWrites: hang })
  await $.session.start(START)
  hang.isOn = true
  void $.tool.call({ tool: CREATE, subject: 'Stuck' })
  await new Promise(r => setTimeout(r, 0))
  hang.isOn = false
  const later = $.tool.call({ tool: CREATE, subject: 'Later' })
  let isDone = false
  void Promise.resolve(later).then(() => (isDone = true))
  await new Promise(r => setTimeout(r, 0))
  expect(isDone).toBe(false)
  // The test host gives a task call the engine's 40 s budget: a run slow past the old 10 s bound
  // but within its budget still holds the queue, so the later call cannot overlap its write.
  await clock.advance(10_000)
  await clock.settle()
  expect(isDone).toBe(false)
  await clock.advance(BUDGET_MS - 10_000)
  expect(JSON.parse(said(await later)).created[0].subject).toBe('Later')
})

test('a spawn’s claim that never settles holds a later task call for the spawn hook’s budget, not a fixed 10 s', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const hang = { isOn: false }
  stub(on, { stallWrites: hang })
  on('session.cwd', () => ({ value: START.cwd }))
  on('fs.exists', () => ({ value: false }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }) as never)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'First', description: 'd' })
  hang.isOn = true
  void $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Work' } as never)
  await clock.settle()
  hang.isOn = false
  const later = $.tool.call({ tool: CREATE, subject: 'Later' })
  let isDone = false
  void Promise.resolve(later).then(() => (isDone = true))
  await clock.settle()
  expect(isDone).toBe(false)
  await clock.advance(10_000)
  await clock.settle()
  expect(isDone).toBe(false)
  await clock.advance(BUDGET_MS - 10_000)
  expect(JSON.parse(said(await later)).created[0].subject).toBe('Later')
})

test('the limit counts from a run’s turn: a call queued behind a run released late waits that run’s full limit', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const hang = { isOn: false }
  stub(on, { stallWrites: hang })
  await $.session.start(START)
  hang.isOn = true
  void $.tool.call({ tool: CREATE, subject: 'Stuck' })
  await new Promise(r => setTimeout(r, 0))
  // Queued at once, its turn comes only when the first run's limit lets the queue go.
  void $.tool.call({ tool: CREATE, subject: 'Second' })
  await new Promise(r => setTimeout(r, 0))
  const third = $.tool.call({ tool: CREATE, subject: 'Third' })
  let isDone = false
  void Promise.resolve(third).then(() => (isDone = true))
  await clock.advance(BUDGET_MS)
  hang.isOn = false
  await new Promise(r => setTimeout(r, 0))
  // The second run began at the limit and still runs: the third waits for its own limit.
  expect(isDone).toBe(false)
  await clock.advance(BUDGET_MS)
  expect(JSON.parse(said(await third)).created[0].subject).toBe('Third')
})
