import { expect, mock, test } from 'claude-code/testing'
import { START, stub, done, instructionStub, opening, afterRead, reply, MEASURE, mountPrompt, rows } from './helpers'

test('a turn that ends recounts the list; a growing conversation banks nothing', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  await $.session.start(START)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  const { agentId: _, ...main } = done('a1')
  await $.turn.complete(main)
  convo.messages = [...convo.messages, reply, afterRead('/home/u/.claude/rules/style.md')]
  await $.turn.complete(main)
  const ui = await mountPrompt($)
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md', 'rules/style.md'])
})

test('a compaction shortens the conversation: what it dropped stays listed', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  await $.session.start(START)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md', '/home/u/.claude/memory/c/MEMORY.md'), reply, afterRead('/home/u/.claude/rules/style.md')]
  await $.session.measure(MEASURE)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  await $.session.measure(MEASURE)
  // Scanning the same window again banks nothing more.
  await $.session.measure(MEASURE)
  const ui = await mountPrompt($)
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md', 'memory/c/MEMORY.md', 'rules/style.md'])
})

test('a load mid-conversation counts what the conversation holds, once however often it loads', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  await $.session.start(START)
  await $.session.start(START)
  const ui = await mountPrompt($)
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md'])
})

test('a /clear empties the instruction list, its bank and its last scan', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md'), reply, afterRead('/home/u/.claude/rules/style.md')]
  await $.session.start(START)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  await $.session.measure(MEASURE)
  await $.session.end({ reason: 'clear' } as never)
  convo.messages = []
  const ui = await mountPrompt($)
  expect(await rows(ui)).toEqual([])
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  await $.session.measure(MEASURE)
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md'])
})

test('main-loop calls that end before the scan share one, a REPL call and its script’s calls included', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  stub(on)
  const seen = { scans: 0 }
  on('session.messages', () => {
    seen.scans++
    return { value: [] } as never
  })
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '', interrupted: false } }))
  // As the engine runs it: the REPL call returns at dispatch, before its script's calls run.
  on('tool.call', { tool: 'REPL' }, () => ({ result: 'dispatched' }) as never)
  const settle = () => new Promise(r => setTimeout(r, 0))
  const bash = async () => {
    for (const command of ['a', 'b', 'c']) await $.tool.call({ tool: 'Bash', command })
  }
  await $.session.start(START)
  await clock.advance(1)
  await settle()
  const base = seen.scans
  await bash()
  await clock.advance(1)
  await settle()
  expect(seen.scans - base).toBe(1)
  await $.tool.call({ tool: 'REPL', code: 'x' } as never)
  await bash()
  await clock.advance(1)
  await settle()
  expect(seen.scans - base).toBe(2)
  // A call after the scan ran queues the next.
  await bash()
  await clock.advance(1)
  await settle()
  expect(seen.scans - base).toBe(3)
})

// A refused timer does not throw: its callback just never runs. That a fired one scans is the test above.
test('a scan timer the engine refuses stops no later scan: a call a second on queues another', async ($, on) => {
  stub(on)
  const clock = { now: 0, scanTimers: 0 }
  on('clock.now', () => ({ value: clock.now }))
  on('clock.after', (_, e) => {
    if (e.ms === 1) clock.scanTimers++
    return { deny: 'refused' } as never
  })
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '', interrupted: false } }))
  await $.session.start(START)
  const base = clock.scanTimers
  await $.tool.call({ tool: 'Bash', command: 'a' })
  expect(clock.scanTimers - base).toBe(1)
  // Within the second the lost scan still counts as queued; past it, a call queues afresh.
  clock.now = 999
  await $.tool.call({ tool: 'Bash', command: 'b' })
  expect(clock.scanTimers - base).toBe(1)
  clock.now = 1000
  await $.tool.call({ tool: 'Bash', command: 'c' })
  expect(clock.scanTimers - base).toBe(2)
})
