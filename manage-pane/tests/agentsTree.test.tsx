import { expect, test } from 'claude-code/testing'
import { START, CREATE, UPDATE, LIST, mountPane, said, agentStub, mountRows, done, spawn, step, listOf } from './helpers'
import { paneRows } from './cardFixture'
import type { PaneAgent, PaneTask } from '../types'
import { otherRunning, tokensLabel } from '../hooks/agentsTree'
import { cells } from '../hooks/strings'

test('a running agent shows under its task: what it is for, for how long, and the call it is on', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Some task', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Fix the parser', cwd: `${START.cwd}/.claude/worktrees/fix-parser` })
  await step($, 'a1', 'medium')
  await $.tool.call({ tool: 'Bash', command: 'rg -n "x" /home/u/repo/src\nsecond line', agentId: 'a1' })
  await $.tool.call({ tool: 'Read', file_path: '/repo/src/parse.ts', agentId: 'a1' })
  await clock.advance(72_000)

  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Some task' })).toBeDefined()
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  // Two cells in under its task, the directory has no room and goes on to a row of its own.
  expect(await ui.find({ type: 'Text', text: '◐ explorer Sonnet 5.5:medium' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  worktrees/fix-parser' })).toBeDefined()
  // What it was asked and its running clock, in one dim row.
  expect((await ui.find({ type: 'Text', text: '  Fix the parser · 1m12s' }))?.props.dimColor).toBe(true)
  expect(await ui.find({ type: 'Text', text: /calls/ })).toBeUndefined()
  // Only the latest call, a file by its name; no history, no per-tool counts.
  const calls = await ui.findAll({ type: 'Text', text: /^  · \S/ })
  expect(calls.map(c => c.text)).toEqual(['  · Read parse.ts'])
})

test('an agent under the task made from its own description shows its clock alone', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await spawn($, 'Review the diff')
  await clock.advance(5_000)
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Review the diff' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Review the diff ·/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '  5s' })).toBeDefined()
})

test('a long description wraps in cells at the 44-column dock, none of it lost', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await spawn($, `#9 ${'로그 파서 호출 흐름 '.repeat(6)}`)
  await clock.advance(72_000)
  const ui = await mountRows($, 40, 44)
  const about = (await paneRows(ui)).filter(r => /로그|파서|호출|흐름|1m12s/.test(r))
  expect(about.join(' ').replace(/\s+/g, ' ').trim()).toBe(`${'로그 파서 호출 흐름 '.repeat(6).trim()} 1m12s`)
  for (const r of about) expect(cells(r)).toBeLessThanOrEqual(44)
})

test('the clock of an agent no task holds ticks while it runs', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await spawn($, '#9 Look around')
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: '  Look around · 0s' })).toBeDefined()
  await clock.advance(3_000)
  expect(await ui.find({ type: 'Text', text: '  Look around · 3s' })).toBeDefined()
})

test('a command shows by its first line with ~ for home', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Look', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Search' })
  await $.tool.call({ tool: 'Bash', command: 'rg -n "x" /home/u/repo/src\nsecond line', agentId: 'a1' })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: '  · Bash rg -n "x" ~/repo/src' })).toBeDefined()
})

test('a call in flight is marked, and the next call replaces it', async ($, on) => {
  agentStub(on)
  let midCall: unknown
  on('tool.call', { tool: 'Grep' }, async () => {
    const ui = await mountPane($)
    midCall = await ui.find({ type: 'Text', text: '  ▸ Grep TODO' })
    await ui.unmount()
    return { result: { mode: 'files_with_matches', filenames: [], numFiles: 0 } }
  })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Look', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Find' })
  for (const c of ['a', 'b', 'c']) await $.tool.call({ tool: 'Bash', command: c, agentId: 'a1' })
  await $.tool.call({ tool: 'Grep', pattern: 'TODO', agentId: 'a1' })
  expect(midCall).toBeDefined()

  const ui = await mountPane($)
  const calls = await ui.findAll({ type: 'Text', text: /^  · \S/ })
  expect(calls.map(c => c.text)).toEqual(['  · Grep TODO'])
})

// `#9` names no task: the spawn neither claims one nor gets its own, so its agent is unclaimed.
test('an agent no task claims is drawn under Other: running as a block, finished as one dim line', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Some task', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'checker', description: '#9 Review the diff' })
  let ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Some task' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  Review the diff · 0s' })).toBeDefined()
  await ui.unmount()

  await clock.advance(5_000)
  await $.turn.complete(done('a1'))
  ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^  └ ✓ checker/ }))?.props.dimColor).toBe(true)
})

test('only the 3 newest finished unclaimed agents are drawn, running ones first; [open] keeps only the running', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Done', description: 'd' })
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  for (const type of ['t1', 't2', 't3', 't4']) {
    await $.agent.spawn({ prompt: 'p', subagentType: type, description: `#9 ${type}` })
    await clock.advance(1_000)
    await $.turn.complete(done(`a${['t1', 't2', 't3', 't4'].indexOf(type) + 1}`))
  }
  await $.agent.spawn({ prompt: 'p', subagentType: 'live', description: '#9 Still going' })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: /^  └ ✓ t1/ })).toBeUndefined()
  for (const type of ['t2', 't3', 't4']) expect(await ui.find({ type: 'Text', text: new RegExp(`^  └ ✓ ${type}`) })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a5' })).toBeDefined()
  await ui.press({ key: 'filter-open' })
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a5' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^  └ ✓/ })).toBeUndefined()
  await ui.press({ key: 'filter-all' })
  expect(await ui.find({ type: 'Text', text: /^  └ ✓ t4/ })).toBeDefined()
})

test('[open] with only finished unclaimed agents drops the Other heading', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Done', description: 'd' })
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'checker', description: '#9 Review' })
  await clock.advance(1_000)
  await $.turn.complete(done('a1'))
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  await ui.press({ key: 'filter-open' })
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^  └ ✓ checker/ })).toBeUndefined()
})

test('with every agent claimed there is no Other heading', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#1 Build it')
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeUndefined()
})

test('an owned running agent is drawn under its task once; an unowned one under Other', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Owned work', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#9 Does the owned work' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'checker', description: '#9 Free agent' })
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'in_progress', owner: 'a1' })
  await $.tool.call({ tool: 'Bash', command: 'make', agentId: 'a1' })

  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-owned:a1' })).toBeDefined()
  expect(await ui.findAll({ key: 'pane-agent:a1' })).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: '  · Bash make' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a2' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /── agents/ })).toBeUndefined()
})

test('an owned agent whose turn ended is one dim line under its task, and its task is left as it was', async ($, on) => {
  const clock = agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Owned work', description: 'd' })
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Does the owned work' })
  await step($, 'a1', 'medium')
  await clock.advance(192_000)
  await $.turn.complete(done('a1'))

  // Only the run's report completes a task: a turn's end changes neither status nor owner.
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [in_progress] Owned work (owner: a1)')
  const ui = await mountPane($)
  // Who ran, on what model and effort, for how long.
  const line = await ui.find({ type: 'Text', text: '  └ ✓ explorer Sonnet 5.5:medium 3m12s' })
  expect(line?.props.dimColor).toBe(true)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '✓ explorer Does the owned work' })).toBeUndefined()
})

test('an agent’s directory follows its effort: the last two segments, on a row of its own when there is no room', async ($, on) => {
  agentStub(on)
  on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'a4', description: 'Call', prompt: 'p', outputFile: '/o' } }) as never)
  const heads = async (ui: { findAll: (q: { type: 'Text'; text: RegExp }) => Promise<{ text: string }[]> }) =>
    (await ui.findAll({ type: 'Text', text: /^◐ / })).map(t => t.text)
  await $.session.start(START)
  for (const s of ['One', 'Two', 'Three', 'Four']) await $.tool.call({ tool: CREATE, subject: s, description: 'd' })
  // The session's directory is shown too, home as `~`.
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#1 Here' } as never)
  await step($, 'a1', 'medium')
  let ui = await mountPane($)
  expect(await heads(ui)).toContain('◐ explorer Sonnet 5.5:medium  ~/proj')
  await ui.unmount()

  await $.agent.spawn({ prompt: 'p', subagentType: 'checker', description: '#2 Far', cwd: '/a/b/c/dddddddddddd' } as never)
  await step($, 'a2', 'high')
  ui = await mountPane($)
  expect(await heads(ui)).toContain('◐ checker Sonnet 5.5:high  c/dddddddddddd')
  await ui.unmount()
  // Under its task the block is 2 cells in: at 42 columns the directory goes to the next row.
  ui = await mountRows($, 30, 42)
  expect(await heads(ui)).toContain('◐ checker Sonnet 5.5:high')
  expect(await ui.find({ type: 'Text', text: '  c/dddddddddddd' })).toBeDefined()
  await ui.unmount()
  ui = await mountRows($, 30, 30)
  expect(await heads(ui)).toContain('◐ checker Sonnet 5.5:high')
  await ui.unmount()

  // An isolated agent, by its definition or by the call: its worktree is on no event.
  await $.agent.spawn({ prompt: 'p', subagentType: 'isolated', description: '#3 Def' } as never)
  await $.tool.call({ tool: 'Agent', prompt: 'p', description: '#4 Call', subagent_type: 'explorer', isolation: 'worktree', tool_use_id: 'tu-4' } as never)
  // In a session the spawn runs inside that call; here it follows it, under the same tool_use_id.
  await $.agent.spawn({ prompt: 'p', subagentType: 'explorer', description: '#4 Call', tool_use_id: 'tu-4' } as never)
  await step($, 'a4', 'medium')
  ui = await mountRows($, 40)
  expect(await heads(ui)).toContain('◐ isolated Sonnet 5.5  worktree')
  expect(await heads(ui)).toContain('◐ explorer Sonnet 5.5:medium  worktree')
})

test('a running agent whose only task is completed with its frozen run is drawn under Other', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#1 Build it')
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  // a1 still runs (a resume by SendMessage looks the same) and holds only the frozen run.
  const ui = await mountPane($)
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
})

test('an agent whose claimed task was deleted is drawn under Other', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#1 Build it')
  expect(await listOf($)).toContain('(owner: a1)')
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'deleted' })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  expect(await ui.find({ key: 'pane-agent:a1' })).toBeDefined()
})

test('Other at the 44-column dock: a long type and a directory leave no row wider than 44 cells', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'a-very-long-subagent-type-name', description: `#9 ${'x'.repeat(80)}`, cwd: '/a/b/c/dddddddddddd' } as never)
  const ui = await mountRows($, 40, 44)
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  // The head row is what this layout cuts to fit; the description row is truncated by the renderer.
  const heads = (await ui.findAll({ type: 'Text', text: /^◐ a-very/ })).map(t => String(t.text))
  expect(heads).toHaveLength(1)
  expect(cells(heads[0]!)).toBeLessThanOrEqual(44)
})

test('an agent that claimed task N by #N and still runs when N completes is drawn once, under Other', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#1 Build it')
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  const ui = await mountPane($)
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  expect(await ui.findAll({ key: 'pane-agent:a1' })).toHaveLength(1)
})

test('the same under the [open] filter, which hides the completed task', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Build', description: 'd' })
  await spawn($, '#1 Build it')
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  const ui = await mountPane($)
  await ui.press({ key: 'filter-open' })
  expect(await ui.find({ type: 'Text', text: 'Other' })).toBeDefined()
  expect(await ui.findAll({ key: 'pane-agent:a1' })).toHaveLength(1)
})

test('tokens read short with their share of the context window; none before the first count, no share for an unknown window', () => {
  expect([950, 45_230, 99_960, 123_400, 999_600].map(tokens => tokensLabel({ tokens }))).toEqual(['950', '45.2K', '100K', '123K', '1.0M'])
  expect(tokensLabel({ tokens: 45_230, window: 200_000 })).toBe('45.2K 23%')
  expect(tokensLabel({ tokens: 45_230, window: 0 })).toBe('45.2K')
  expect([tokensLabel(undefined), tokensLabel({ tokens: 0, window: 200_000 })]).toEqual([undefined, undefined])
})

test('a running agent’s tokens follow its clock, on a row of their own when the description leaves no room', async ($, on) => {
  const listed = [{ id: 'a1', tokenCount: 0, contextWindowSize: 200_000 }]
  const clock = agentStub(on, {}, { listed })
  await $.session.start(START)
  await spawn($, '#9 로그 파서의 호출 흐름을 끝까지 추적')
  const ui = await mountRows($, 40, 44)
  expect(await ui.find({ type: 'Text', text: '  로그 파서의 호출 흐름을 끝까지 추적 · 0s' })).toBeDefined()
  listed[0]!.tokenCount = 45_230
  await clock.advance(72_000)
  expect(await ui.find({ type: 'Text', text: '  로그 파서의 호출 흐름을 끝까지 추적' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  1m12s · 45.2K 23%' })).toBeDefined()
})

test('pressing a listed agent shows its conversation; one the engine does not list is no button', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out, { listed: [{ id: 'a1', tokenCount: 5 }] })
  await $.session.start(START)
  await spawn($, '#9 One')
  await spawn($, '#9 Two')
  const ui = await mountPane($)
  expect(await ui.find({ key: 'view-agent:a2' })).toBeUndefined()
  await ui.press({ key: 'view-agent:a1' })
  expect(out.views).toEqual(['a1'])
  expect(out.toasts).toEqual([])
})

test('the agent on screen is marked with b: back, running or finished, no row past 44 cells; b: back shows the main conversation', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out, { listed: [{ id: 'a1', tokenCount: 5 }] })
  await $.session.start(START)
  await $.agent.spawn({ prompt: 'p', subagentType: 'a-very-long-subagent-type-name', description: '#9 One' } as never)
  await step($, 'a1', 'medium')
  let ui = await mountRows($, 40, 44, { agentId: 'a1' })
  const head = (await ui.findAll({ type: 'Text', text: /^▶ a-very/ })).map(t => String(t.text))
  expect(head).toHaveLength(1)
  expect(cells(head[0]!) + 1 + cells('b: back')).toBeLessThanOrEqual(44)
  expect(await ui.find({ key: 'view-agent:a1' })).toBeUndefined()
  // The keys that work there: the pane's own hotkey, and a chord from the prompt.
  expect((await ui.find({ key: 'view-back' }))?.props).toMatchObject({ hotkey: 'b', action: 'app:cycleDiffBase' })
  await ui.press({ key: 'view-back' })
  expect(out.views).toEqual([undefined])
  await ui.unmount()

  await $.turn.complete(done('a1'))
  ui = await mountRows($, 40, 44, { agentId: 'a1' })
  await ui.press({ key: 'view-back' })
  expect(out.views).toEqual([undefined, undefined])
  await ui.unmount()
  ui = await mountRows($, 40, 44)
  expect(await ui.find({ key: 'view-back' })).toBeUndefined()
})

test('a refused switch says why', async ($, on) => {
  const out: Parameters<typeof agentStub>[1] = {}
  agentStub(on, out, { listed: [{ id: 'a1', tokenCount: 5 }], viewDeny: 'no agent holds the id' })
  await $.session.start(START)
  await spawn($, '#9 One')
  const ui = await mountPane($)
  await ui.press({ key: 'view-agent:a1' })
  expect(out.toasts!.map(t => t.text)).toEqual(['Could not show that conversation (no agent holds the id)'])
})

test('at 44 columns every part of an agent’s block goes on to the next row instead of being cut', async ($, on) => {
  const listed = [{ id: 'a1', tokenCount: 45_230, contextWindowSize: 200_000 }, { id: 'a2', tokenCount: 950 }]
  const clock = agentStub(on, {}, { listed })
  await $.session.start(START)
  // Its task's line cuts the description, so the agent says it whole.
  await $.agent.spawn({ prompt: 'p', subagentType: 'implementer', description: '결제 모듈의 로그 파서 호출 흐름을 추적하고 정리', cwd: '/repo/worktrees/fix-parser' } as never)
  await $.agent.spawn({ prompt: 'p', subagentType: 'a-very-long-plugin:subagent-type', description: '#9 Look' } as never)
  await step($, 'a1', 'medium')
  await step($, 'a2', 'medium')
  await clock.advance(72_000)
  const drawn = async (agentId?: string) => {
    const ui = await mountRows($, 40, 44, agentId === undefined ? {} : { agentId })
    const rows = await paneRows(ui)
    await ui.unmount()
    for (const r of rows.slice(3, 13)) expect(cells(r)).toBeLessThanOrEqual(44)
    return rows.slice(3, 13)
  }
  expect(await drawn()).toEqual([
    '  ◐ implementer Sonnet 5.5:medium',
    '    worktrees/fix-parser',
    '    결제 모듈의 로그 파서 호출 흐름을',
    '    추적하고 정리 · 1m12s · 45.2K 23%',
    '',
    'Other',
    '◐ a-very-long-plugin:subagent-type',
    '  Sonnet 5.5:medium  ~/proj',
    '  Look · 1m12s · 950',
    '',
  ])
  expect((await drawn('a1'))[0]).toBe('  ▶ implementer Sonnet 5.5:medium       back')
})

test('an agent on two tasks is a button of its own under each', async ($, on) => {
  agentStub(on, {}, { listed: [{ id: 'a1', tokenCount: 5 }] })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'One' }, { subject: 'Two' }] })
  await spawn($, '#1 Work')
  await $.tool.call({ tool: UPDATE, taskId: '2', status: 'in_progress', owner: 'a1' })
  let ui = await mountPane($)
  for (const at of ['1', '2']) expect(await ui.findAll({ key: `view-agent:a1:${at}` })).toHaveLength(1)
  await ui.unmount()
  ui = await mountRows($, 40, 50, { agentId: 'a1' })
  for (const at of ['1', '2']) expect(await ui.findAll({ key: `view-back:${at}` })).toHaveLength(1)
})

test('the finished agent on screen keeps its marked row under [open], which hides its task', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  await spawn($, 'Work')
  await $.turn.complete(done('a1'))
  await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
  const ui = await mountRows($, 40, 44, { agentId: 'a1' })
  expect(await ui.find({ type: 'Text', text: /^▶ └ ✓ explorer/ })).toBeDefined()
  await ui.press({ key: 'filter-open' })
  expect(await ui.find({ type: 'Text', text: /^▶ └ ✓ explorer/ })).toBeDefined()
  expect(await ui.find({ key: 'view-back' })).toBeDefined()
})

test('a task line that its blocked-by tail cuts leaves the description to the agent', async ($, on) => {
  agentStub(on)
  await $.session.start(START)
  const subject = 'x'.repeat(39)
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'First' }, { subject }] })
  await spawn($, `#2 ${subject}`)
  let ui = await mountRows($, 40, 44)
  expect(await ui.find({ type: 'Text', text: `  ${subject}` })).toBeUndefined()
  await ui.unmount()
  await $.tool.call({ tool: UPDATE, taskId: '2', addBlockedBy: ['1'] })
  ui = await mountRows($, 40, 44)
  expect(await ui.find({ type: 'Text', text: `  ${subject}` })).toBeDefined()
})

test('otherRunning lists the running agents no shown task draws, in spawn order', () => {
  const agent = (o: Partial<PaneAgent> = {}): PaneAgent => ({ type: 't', model: '', description: '', isRunning: true, startedAt: 0, calls: 0, recent: [], ...o })
  const task = (o: Partial<PaneTask>): PaneTask => ({ id: '1', subject: 'T', description: '', status: 'in_progress', blocks: [], blockedBy: [], ...o })
  const all = { a1: agent(), a2: agent({ taskId: '1' }), a3: agent({ taskId: '9' }), a4: agent({ isRunning: false }), a5: agent() }
  expect(otherRunning([task({ owner: 'a1' })], all)).toEqual(['a3', 'a5'])
  // A completed task holds only its owner's frozen run; hidden by [open] it lists no one.
  const over = task({ owner: 'a1', status: 'completed', ownerRun: { type: 't', ms: 1 } })
  expect(otherRunning([over], all)).toEqual(['a1', 'a3', 'a5'])
  expect(otherRunning([over], all, true)).toEqual(['a1', 'a2', 'a3', 'a5'])
})
