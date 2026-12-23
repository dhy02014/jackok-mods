import { expect, test } from 'claude-code/testing'
import { cells } from '../hooks/strings'
import { START, CREATE, UPDATE, LIST, stub, mountPane, said, agentStub, mountRows, done, agentTool, agentCall, spawn, listOf, prompt, step, stepOpen } from './helpers'

test('a subagent’s task_create is its current call and lands in the one list', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Parent', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Plan' })
  await $.tool.call({ tool: CREATE, subject: 'Sub step', description: 'from a1', agentId: 'a1' })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Sub step' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  · manage-pane:task_create from a1' })).toBeDefined()
})

test('an Agent call without #N goes through and its agent is drawn under the task made for it', async ($, on) => {
  agentStub(on)
  const seen = agentTool(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  expect((await agentCall($, 'Review the diff')).deny).toBeUndefined()
  expect(seen.ran).toBe(1)
  await spawn($, 'Review the diff')
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Review the diff' })).toBeDefined()
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeUndefined()
})

test('a spawn whose description opens with #N claims task N: owner, in progress, stored', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'First', description: 'd' })
  await $.tool.call({ tool: CREATE, subject: 'Second', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#2 Trace the flow' })
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [pending] First\n#2 [in_progress] Second (owner: a1)')
  expect(out.json?.('sid-1', '2')).toMatchObject({ owner: 'a1', status: 'in_progress' })
  // The pane draws the agent under its task, with what it was asked.
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  Trace the flow · 0s' })).toBeDefined()
})

test('a #N naming no task or a completed one claims nothing; a # past the start is no mark and gets its own task', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Done', description: 'd' })
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Stale number' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#9 Unknown' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: 'Fix #1 later' })
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#2 [in_progress] Fix #1 later (owner: a3)\n(1 completed, not listed)')
})

test('an Agent call with no mark, or a mark naming no open task, goes through and claims nothing', async ($, on) => {
  agentStub(on)
  const seen = agentTool(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#1 Build it')
  for (const description of ['Review the diff', '#9 Review the diff', '#1 Review the diff']) expect((await agentCall($, description)).deny).toBeUndefined()
  expect(seen.ran).toBe(3)
  expect(await listOf($)).toBe('#1 [in_progress] Build (owner: a1)')
})

test('two Agent calls in one message naming the same task both pass; the first claims, both are drawn under it', async ($, on) => {
  const clock = agentStub(on)
  agentTool(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#1 First')
  await spawn($, '#1 Second')
  await step($, 'a2', 'medium')
  expect(await listOf($)).toContain('#1 [in_progress] Build (owner: a1)')
  let ui = await mountPane($)
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  expect(await ui.find({ key: 'pane-owned:a2' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a2' })).toBeDefined()
  await ui.unmount()

  // The second one's finish stays under the task too.
  await clock.advance(5_000)
  await $.turn.complete(done('a2'))
  ui = await mountPane($)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a2' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '  └ ✓ explorer Sonnet 5.5:medium 5s' })).toBeDefined()
})

test('an agent whose #N named a missing or completed task claims nothing and is drawn under Other', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Done', description: 'd' })
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Late' } as never)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#9 Lost' } as never)
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeUndefined()
  expect(await ui.find({ key: 'pane-owned:a2' })).toBeUndefined()
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a2' })).toBeDefined()
})

test('a spawn’s claim never takes a task another running agent works', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await $.tool.call({ tool: CREATE, subject: 'Review', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Build it' } as never)
  await $.agent.spawn({ prompt: 'p', subagentType: 'checker', description: '#1 Late' } as never)
  expect(String((await $.tool.call({ tool: LIST })).result)).toMatch(/#1 \[in_progress\] Build \(owner: a1\)/)
})

test('on Windows the definition is read under USERPROFILE and paths read with `/` and `~`', async ($, on) => {
  agentStub(on, {}, {
    env: { OS: 'Windows_NT', USERPROFILE: 'C:\\Users\\u' },
    files: { '/Users/u/.claude/agents/isolated.md': '---\nname: isolated\nisolation: worktree\n---\nbody\n' },
  })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Win', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Here', cwd: 'C:\\Users\\u\\proj' } as never)
  await step($, 'a1', 'medium')
  await $.tool.call({ tool: 'Read', file_path: 'C:\\Users\\u\\repo\\parse.ts', agentId: 'a1' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'isolated', description: 'Def' } as never)
  const ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: /^◐ explorer Sonnet 5\.5:medium {2}~\/proj$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  · Read parse.ts' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '◐ isolated Sonnet 5.5  worktree' })).toBeDefined()
})

test('with CLAUDE_CONFIG_DIR set, user definitions are read under it, not under HOME', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out, {
    env: { HOME: '/home/u', CLAUDE_CONFIG_DIR: '/cfg' },
    files: {
      '/home/u/.claude/agents/isolated.md': '---\nname: isolated\n---\nbody\n',
      '/cfg/agents/isolated.md': '---\nname: isolated\nisolation: worktree\n---\nbody\n',
    },
  })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Cfg', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'isolated', description: '#1 Def' } as never)
  const ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: '◐ isolated Sonnet 5.5  worktree' })).toBeDefined()
})

test('on Windows a CLAUDE_CONFIG_DIR with a trailing backslash holds the user definitions, not USERPROFILE', async ($, on) => {
  agentStub(on, {}, {
    env: { USERPROFILE: 'C:\\Users\\u', CLAUDE_CONFIG_DIR: 'C:\\cfg\\' },
    files: {
      '/Users/u/.claude/agents/isolated.md': '---\nname: isolated\n---\nbody\n',
      '/cfg/agents/isolated.md': '---\nname: isolated\nisolation: worktree\n---\nbody\n',
    },
  })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Cfg', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'isolated', description: '#1 Def' } as never)
  const ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: '◐ isolated Sonnet 5.5  worktree' })).toBeDefined()
})

test('an agent’s effort and model are what its requests carried, never a definition’s guess', async ($, on) => {
  agentStub(on)
  const head = async () => {
    const ui = await mountRows($, 40)
    // The agent's head row, not its task's `◐ #1 Work` above it.
    const text = (await ui.find({ type: 'Text', text: /^◐ explorer/ }))?.text
    await ui.unmount()
    return text
  }
  await $.session.start(START)
  // explorer.md pins `effort: medium`; before its first request the effort is unknown.
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: 'Work' } as never)
  expect(await head()).toBe('◐ explorer Sonnet 5.5  ~/proj')
  // A per-call effort, an env override or a cap: the request's level wins over the file's.
  await step($, 'a1', 'low')
  expect(await head()).toBe('◐ explorer Sonnet 5.5:low  ~/proj')
  // The main loop's requests leave the agent's row alone.
  await step($, undefined, 'max', 'claude-opus-5-5')
  expect(await head()).toBe('◐ explorer Sonnet 5.5:low  ~/proj')
  // A model without effort carries none: the row drops it rather than keep a stale one.
  await step($, 'a1', undefined, 'claude-haiku-5')
  expect(await head()).toBe('◐ explorer Haiku 5  ~/proj')
})

test('a plugin agent’s effort is its requests’ too, and the model is the one that answered', async ($, on) => {
  agentStub(on, {}, { answeredBy: 'claude-opus-5-5' })
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'my-plugin:reviewer', description: 'Review' } as never)
  await step($, 'a1', 'xhigh')
  const ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: '◐ my-plugin:reviewer Opus 5.5:xhigh  ~/proj' })).toBeDefined()
})

test('mid-request the row already shows the request’s effort, on the model it was drawn with', async ($, on) => {
  agentStub(on, {}, { isStreamed: true, answeredBy: 'claude-opus-5-5' })
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: 'Work' } as never)
  const stream = stepOpen($, 'a1', 'high', 'claude-haiku-5')
  expect((await stream.next()).done).toBe(false)
  let ui = await mountRows($, 40)
  // The requested model is not the one that answers: only the result names that.
  expect(await ui.find({ type: 'Text', text: '◐ explorer Sonnet 5.5:high  ~/proj' })).toBeDefined()
  await ui.unmount()
  while ((await stream.next()).done !== true) {
    // drain
  }
  ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: '◐ explorer Opus 5.5:high  ~/proj' })).toBeDefined()
})

test('a result with no usage keeps the spawn’s model and still shows the effort', async ($, on) => {
  agentStub(on, {}, { answeredBy: null })
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: 'Work' } as never)
  await step($, 'a1', 'medium', 'claude-opus-5-5')
  const ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: '◐ explorer Sonnet 5.5:medium  ~/proj' })).toBeDefined()
})

test('a placeholder answering model such as <synthetic> is not drawn', async ($, on) => {
  agentStub(on, {}, { answeredBy: '<synthetic>' })
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: 'Work' } as never)
  await step($, 'a1', 'medium')
  const ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: '◐ explorer Sonnet 5.5:medium  ~/proj' })).toBeDefined()
})

test('a request from an agent never spawned here adds no row', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await step($, 'zz', 'high')
  const ui = await mountRows($, 40)
  expect(await ui.find({ type: 'Text', text: /^◐ / })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeUndefined()
})

test('a resumed agent runs again under its new task; the completed task keeps its frozen run', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  const clock = agentStub(on, out)
  on('session.send', () => ({ isDelivered: true as const }))
  const json = (id: string) => out.json?.('sid-1', id)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'First', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Work' } as never)
  await step($, 'a1', 'medium')
  await clock.advance(274_000)
  await $.turn.complete(done('a1'))
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  expect(json('1')).toMatchObject({
    owner: 'a1',
    ownerRun: { type: 'explorer', ms: 274_000, model: 'claude-sonnet-5-5', effort: 'medium' },
  })

  await $.tool.call({ tool: CREATE, subject: 'Second', description: 'd' })
  await $.tool.call({ tool: UPDATE, taskId: '2', status: 'in_progress', owner: 'a1' })
  await $.session.send({ to: 'a1', text: 'next one' } as never)
  // The send alone marks the new run, before the agent makes a call.
  let ui = await mountPane($)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  await ui.unmount()
  await $.tool.call({ tool: 'Bash', command: 'make', agentId: 'a1' } as never)
  ui = await mountPane($)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  · Bash make' })).toBeDefined()
  // The completed task keeps its frozen run while the agent runs again under the next.
  expect(await ui.find({ type: 'Text', text: '  └ ✓ explorer Sonnet 5.5:medium 4m34s' })).toBeDefined()
  await ui.unmount()

  await clock.advance(5_000)
  await $.turn.complete(done('a1'))
  ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: '  └ ✓ explorer Sonnet 5.5:medium 5s' })).toBeDefined()
  expect(json('1')).toMatchObject({ ownerRun: { type: 'explorer', ms: 274_000 } })
})

test('a resume fires agent.spawn without resetting the row or claiming again', async ($, on) => {
  const clock = agentStub(on)
  on('session.send', () => ({ isDelivered: true as const }))
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Work', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Fix the parser' } as never)
  await clock.advance(3_000)
  await $.turn.complete(done('a1'))
  await $.session.send({ to: 'a1', text: 'next' } as never)
  await $.agent.spawn({ prompt: 'next', subagentType: 'explorer', description: '', resume: true } as never)
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
})

test('a call from a finished agent is a resume too', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Work', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Work' } as never)
  await clock.advance(3_000)
  await $.turn.complete(done('a1'))
  await $.tool.call({ tool: 'Bash', command: 'again', agentId: 'a1' } as never)
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  · Bash again' })).toBeDefined()
})

test('a /resume or /branch ends the session: the agents it ran are not drawn under Other', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'checker', description: 'Review the diff' })
  await $.turn.complete(done('a1'))
  await $.session.end({ reason: 'resume', sessionId: 'sid-1', resume: {} as never })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /checker/ })).toBeUndefined()
})

test('an owner given as the 8-character id an Agent result shows is stored as the full id and draws the running block', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out, { agentId: () => 'abc2ea9c-1111-2222-3333-444455556666' })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#9 Build it')
  await $.tool.call({ tool: UPDATE, taskId: '1', owner: 'abc2ea9c' })
  expect(out.json?.('sid-1', '1')).toMatchObject({ owner: 'abc2ea9c-1111-2222-3333-444455556666' })
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-owned:abc2ea9c-1111-2222-3333-444455556666' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:abc2ea9c-1111-2222-3333-444455556666' })).toBeDefined()
  // A value matching no agent stays as given.
  await $.tool.call({ tool: UPDATE, taskId: '1', owner: 'zzzzzzzz' })
  expect(out.json?.('sid-1', '1')).toMatchObject({ owner: 'zzzzzzzz' })
})

test('an owner prefix that matches several agents is refused and changes nothing', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out, { agentId: n => `abc2ea9c-${n}` })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await $.tool.call({ tool: CREATE, subject: 'Other', description: 'd' })
  await spawn($, '#9 One')
  await spawn($, '#9 Two')
  const r = await $.tool.call({ tool: UPDATE, updates: [{ taskId: '2', subject: 'Renamed' }, { taskId: '1', owner: 'abc2ea9c' }] })
  expect(r.deny).toBe('owner "abc2ea9c" matches 2 agents; give more of the id.')
  expect(await listOf($)).not.toContain('Renamed')
  expect(await listOf($)).not.toContain('owner')
})

test('a subagent’s REPL script is no call row of its own; the calls it makes are', async ($, on) => {
  agentStub(on)
  const repl = { inner: [] as string[], midCall: [] as string[] }
  on('tool.call', { tool: 'REPL' }, async () => {
    for (const command of repl.inner) await $.tool.call({ tool: 'Bash', command, agentId: 'a1' })
    const ui = await mountPane($)
    repl.midCall = (await ui.findAll({ type: 'Text', text: /^  [·▸] \S/ })).map(c => c.text)
    await ui.unmount()
    return { result: 'done' } as never
  })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Look', description: 'd' })
  await spawn($, '#1 Find')
  await $.tool.call({ tool: 'REPL', code: 'x', agentId: 'a1' } as never)
  expect(repl.midCall).toEqual([])
  let ui = await mountPane($)
  expect((await ui.findAll({ type: 'Text', text: /^  [·▸] \S/ })).map(c => c.text)).toEqual([])
  await ui.unmount()
  repl.inner = ['make']
  await $.tool.call({ tool: 'REPL', code: 'x', agentId: 'a1' } as never)
  expect(repl.midCall).toEqual(['  · Bash make'])
  ui = await mountPane($)
  expect((await ui.findAll({ type: 'Text', text: /^  [·▸] \S/ })).map(c => c.text)).toEqual(['  · Bash make'])
})
