import { expect, test } from 'claude-code/testing'
import { START, CREATE, UPDATE, LIST, stub, created as createdJson } from './helpers'
import { agentStub, spawn } from './helpers'
import { askLine, updatedLines, updatedText } from '../hooks/toolrow'
import { EN } from '../hooks/strings'

type Ctx = Parameters<Parameters<typeof test>[1]>[0]

type OnFn = Parameters<Parameters<typeof test>[1]>[1]

const toolRowProps = (tool: string, input: unknown, o: { isErrored?: boolean; isInterrupted?: boolean; isRunning?: boolean } = {}) =>
  ({ tool_use_id: 'tu1', tool, input, isRunning: false, isErrored: false, isInterrupted: false, ...o }) as const

const resultProps = (tool: string, output: unknown, o: { id?: string; isErrored?: boolean } = {}) =>
  ({ tool_use_id: o.id ?? 'tu1', tool, output, isErrored: o.isErrored ?? false }) as const

const noUndefined = (v: unknown): boolean =>
  v !== undefined && (typeof v !== 'object' || v === null || Object.values(v).every(noUndefined))

const textOf = (output: unknown) => (typeof output === 'string' ? output : (output as { text: string }[])[0].text)

for (const surface of ['terminal', 'desktop'] as const) {
  // The stub beneath the mod records the props the engine would draw its own row from.
  const drawer = ($: Ctx, on: OnFn) => {
    const seen: Record<string, unknown>[] = []
    for (const component of ['ToolUse', 'ToolResult'] as const) {
      on('ui.render', { component }, ($, e) => {
        seen.push(e.props as Record<string, unknown>)
        const { Text } = $.ui.resolve(e)
        return <Text>engine row</Text>
      })
    }
    const mounted = async (component: 'ToolUse' | 'ToolResult', props: Record<string, unknown>) => {
      const ui = await $.ui.mount({ plugin: 'manage-pane', surface, component, requestId: 'tu1', props } as never)
      await ui.unmount()
      return seen[seen.length - 1]
    }
    return {
      use: (props: ReturnType<typeof toolRowProps>) => mounted('ToolUse', props),
      result: (props: ReturnType<typeof resultProps>) => mounted('ToolResult', props),
    }
  }

  test(`${surface}: the header keeps the engine's row with only a count, under the batch field's name`, async ($, on) => {
    stub(on)
    const draw = drawer($, on)
    await $.session.start(START)
    const batch = await draw.use(toolRowProps(CREATE, { tasks: [{ subject: '통합 (라우터)' }, { subject: 'Second' }, { subject: '세 번째' }] }))
    expect(batch?.input).toEqual({ tasks: 3 })
    expect((await draw.use(toolRowProps(CREATE, { subject: 'One', status: 'in_progress' })))?.input).toEqual({ tasks: 1 })
    const updates = await draw.use(toolRowProps(UPDATE, { updates: [{ taskId: '11', status: 'completed' }, { taskId: '12', owner: 'a1' }] }))
    expect(updates?.input).toEqual({ updates: 2 })
    expect((await draw.use(toolRowProps(UPDATE, { taskId: '5', status: 'completed' })))?.input).toEqual({ updates: 1 })
    // A numeric id, as a script may send it, counts too.
    expect((await draw.use(toolRowProps(UPDATE, { updates: [{ taskId: 5 }, { taskId: 6 }] })))?.input).toEqual({ updates: 2 })
    for (const p of [batch, updates]) expect(noUndefined(p?.input)).toBe(true)
  })

  test(`${surface}: another tool and an input with nothing to show keep the engine's row; errored, interrupted and running keep the count`, async ($, on) => {
    stub(on)
    const draw = drawer($, on)
    await $.session.start(START)
    for (const props of [toolRowProps('Bash', { command: 'ls' }), toolRowProps(CREATE, {}), toolRowProps(UPDATE, { updates: [] })]) {
      expect(await draw.use(props)).toEqual(props)
    }
    for (const o of [{ isErrored: true }, { isInterrupted: true }, { isRunning: true }]) {
      const props = await draw.use(toolRowProps(CREATE, { subject: 'x' }, o))
      expect(props?.input).toEqual({ tasks: 1 })
      expect(props).toMatchObject(o)
    }
  })

  test(`${surface}: task_create's result lists #N subject per line, as created, in the shape it came in`, async ($, on) => {
    stub(on)
    const draw = drawer($, on)
    await $.session.start(START)
    const long = 'z'.repeat(100)
    const created = await $.tool.call({
      tool: CREATE,
      tool_use_id: 'tu1',
      tasks: [{ subject: '파서로 통합 (라우터)' }, { subject: 'Second\n line', status: 'in_progress' }, { subject: long }],
    })
    const original = createdJson(['1', '파서로 통합 (라우터)'], ['2', 'Second\n line'], ['3', long])
    expect(created).toMatchObject({ result: original })
    const asString = await draw.result(resultProps(CREATE, original))
    const lines = (asString?.output as string).split('\n')
    expect(lines).toEqual(['#1 파서로 통합 (라우터)', '#2 Second line', `#3 ${'z'.repeat(59)}…`])
    // The same text in a content-block array and in a `{ content }` wrapper keeps that shape.
    const blocks = await draw.result(resultProps(CREATE, [{ type: 'text', text: original }]))
    expect(blocks?.output).toEqual([{ type: 'text', text: lines.join('\n') }])
    const wrapped = await draw.result(resultProps(CREATE, { content: original }))
    expect(wrapped?.output).toEqual({ content: lines.join('\n') })
    // A later update renaming the task does not change what that call showed.
    await $.tool.call({ tool: UPDATE, tool_use_id: 'tu2', taskId: '1', subject: 'Renamed' })
    expect(((await draw.result(resultProps(CREATE, original)))?.output as string).split('\n')[0]).toBe('#1 파서로 통합 (라우터)')
    // What the model reads is the engine's own text.
    expect(created).toMatchObject({ result: original })
  })

  test(`${surface}: task_update's result shows the mark the call set and the subject, · when it set no status`, async ($, on) => {
    stub(on)
    const draw = drawer($, on)
    await $.session.start(START)
    await $.tool.call({ tool: CREATE, tool_use_id: 'c', tasks: [{ subject: 'Alpha' }, { subject: 'Beta' }, { subject: 'Gamma' }, { subject: 'Delta' }] })
    const updated = await $.tool.call({
      tool: UPDATE,
      tool_use_id: 'tu1',
      updates: [
        { taskId: '1', status: 'completed' },
        { taskId: '2', status: 'in_progress', subject: '베타 이름' },
        { taskId: '3', owner: 'a1' },
        { taskId: '4', status: 'deleted' },
        { taskId: '1', status: 'pending' },
      ],
    })
    const text = 'Updated task #1 status\nUpdated task #2 status, subject'
    const out = await draw.result(resultProps(UPDATE, text))
    expect((out?.output as string).split('\n')).toEqual(['#1 ✓ Alpha', '#2 ◐ 베타 이름', '#3 · Gamma', '#4 ✗ Delta', '#1 ○ Alpha'])
    expect(JSON.stringify(updated)).not.toContain('✓')
  })

  test(`${surface}: every produced line starts at the same column (no leading whitespace, # first)`, async ($, on) => {
    stub(on)
    const draw = drawer($, on)
    await $.session.start(START)
    await $.tool.call({
      tool: CREATE,
      tool_use_id: 'tu1',
      tasks: Array.from({ length: 12 }, (_, i) => ({ subject: i % 2 === 0 ? `  \t짧은 ${i}` : `a\nb ${'x'.repeat(i * 9)}` })),
    })
    const created = (await draw.result(resultProps(CREATE, 'Created')))?.output as string
    await $.tool.call({
      tool: UPDATE,
      tool_use_id: 'tu2',
      updates: Array.from({ length: 12 }, (_, i) => ({ taskId: String(i + 1), status: ['pending', 'in_progress', 'completed'][i % 3] })),
    })
    const updated = (await draw.result(resultProps(UPDATE, 'Updated', { id: 'tu2' })))?.output as string
    for (const block of [created, updated]) {
      const lines = block.split('\n')
      expect(lines).toHaveLength(12)
      for (const line of lines) expect(line).toMatch(/^#\d+ \S/)
    }
  })

  test(`${surface}: errored results, other tools and a call with no kept lines are untouched`, async ($, on) => {
    stub(on)
    const draw = drawer($, on)
    await $.session.start(START)
    await $.tool.call({ tool: CREATE, tool_use_id: 'tu1', subject: 'Kept' })
    const errored = resultProps(CREATE, 'task_create needs a subject', { isErrored: true })
    expect(await draw.result(errored)).toEqual(errored)
    const other = resultProps('Bash', { stdout: 'x', stderr: '' })
    expect(await draw.result(other)).toEqual(other)
    const otherCall = resultProps(LIST, 'whatever')
    expect(await draw.result(otherCall)).toEqual(otherCall)
    const missing = resultProps(CREATE, 'Created #9', { id: 'after-resume' })
    expect(await draw.result(missing)).toEqual(missing)
    const odd = resultProps(CREATE, { stdout: 'x' })
    expect(await draw.result(odd)).toEqual(odd)
    const noId = await $.tool.call({ tool: UPDATE, taskId: '1', status: 'completed' })
    expect(noId).toMatchObject({ result: 'Updated task #1 status' })
    const noIdRow = resultProps(UPDATE, 'Updated task #1 status', { id: 'undefined' })
    expect(await draw.result(noIdRow)).toEqual(noIdRow)
    // JSON that is not task_create's result shape is drawn as it came too.
    for (const text of ['{"created":[]}', '{"created":[{"id":1}]}', 'null', '{']) {
      const row = resultProps(CREATE, text, { id: 'after-resume' })
      expect(await draw.result(row)).toEqual(row)
    }
  })

  test(`${surface}: a task_create row with no kept lines is rebuilt from its JSON result, in the shape it came in`, async ($, on) => {
    stub(on)
    const draw = drawer($, on)
    await $.session.start(START)
    const json = createdJson(['7', 'Seven'], ['8', 'Eight\n line'])
    const asString = await draw.result(resultProps(CREATE, json, { id: 'not-kept' }))
    expect(asString?.output).toBe('#7 Seven\n#8 Eight line')
    expect((await draw.result(resultProps(CREATE, [{ type: 'text', text: json }], { id: 'not-kept' })))?.output).toEqual([
      { type: 'text', text: '#7 Seven\n#8 Eight line' },
    ])
    expect((await draw.result(resultProps(CREATE, { content: json }, { id: 'not-kept' })))?.output).toEqual({ content: '#7 Seven\n#8 Eight line' })
    // An update keeps no such fallback: its result is prose.
    const update = resultProps(UPDATE, json, { id: 'not-kept' })
    expect(await draw.result(update)).toEqual(update)
  })
}

test('above a subagent’s permission prompt, one line names the task it works; a main-loop ask draws none', async ($, on) => {
  agentStub(on)
  let reached: () => void = () => undefined
  const isReached = new Promise<void>(resolve => (reached = resolve))
  let release: () => void = () => undefined
  const held = new Promise<void>(resolve => (release = resolve))
  on('tool.call', { tool: 'Write' }, async () => {
    reached()
    await held
    return { result: 'ok' } as never
  })
  await $.session.start(START)
  await spawn($, 'Fix the parser')
  const call = $.tool.call({ tool: 'Write', file_path: '/x', content: '', agentId: 'a1', tool_use_id: 'tu-1' } as never)
  await isReached
  const ask = (id: string) => $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'Ask', requestId: `site:ask:${id}`, props: { tool: 'Write', input: {}, tool_use_id: id } } as never)
  let ui = await ask('tu-1')
  expect(await ui.find({ type: 'Text', text: 'For task #1 Fix the parser' })).toBeDefined()
  await ui.unmount()
  ui = await ask('tu-main')
  expect(await ui.find({ type: 'Text', text: /^For task/ })).toBeUndefined()
  await ui.unmount()
  release()
  await call
  // The call is over: its id names no agent any more.
  ui = await ask('tu-1')
  expect(await ui.find({ type: 'Text', text: /^For task/ })).toBeUndefined()
})

test('updatedLines takes the subject the patch set, else the written task, else the one from before the call', () => {
  const written = [{ id: '1', subject: 'Written' }, { id: '2', subject: 'Other' }] as never
  const was = new Map([['1', 'Was'], ['3', 'Gone']])
  const p = (id: string, subject?: string) => ({ id, subject, status: 'completed' as const, addBlockedBy: [] })
  expect(updatedLines([p('1', 'Set'), p('1'), p('3'), p('9')], written, was)).toEqual(['#1 ✓ Set', '#1 ✓ Written', '#3 ✓ Gone', '#9 ✓ '])
  // A task the call started by itself follows, in progress.
  expect(updatedLines([p('1')], written, was, ['2'])).toEqual(['#1 ✓ Written', '#2 ◐ Other'])
})

test('updatedText names the fields changed, or (no changes)', () => {
  expect(updatedText([{ id: '1', fields: ['status', 'owner'] }, { id: '2', fields: [] }])).toBe('Updated task #1 status, owner\nUpdated task #2 (no changes)')
  expect(updatedText([{ id: '1', fields: ['status'] }], ['2'])).toBe('Updated task #1 status\nStarted task #2 automatically.')
})

test('askLine draws the task line above what it is given', () => {
  const draw = { Box: 'Box', Text: 'Text', Button: 'Button' } as never
  const line = JSON.stringify(askLine(draw, EN, { id: '4', subject: 'Fix it' } as never, 'below-text' as never))
  expect(line).toContain(EN.askTask('4', 'Fix it'))
  expect(line).toContain('below-text')
})
