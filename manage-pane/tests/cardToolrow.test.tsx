import { expect, test } from 'claude-code/testing'

import { card, CARDS, LIST, MAIN, said, stub, WRITE } from './cardFixture'

const CARD = 'mcp__manage-pane__card'

let n = 0
const row = (tool: string, input: unknown, o: { isRunning?: boolean; isErrored?: boolean; isInterrupted?: boolean } = {}) =>
  ({
    component: 'ToolUse',
    requestId: `toolu_${n++}`,
    props: { tool_use_id: 'toolu_1', tool, input, isRunning: false, isErrored: false, isInterrupted: false, ...o },
  }) as const

const noUndefined = (v: unknown): boolean =>
  v !== undefined && (typeof v !== 'object' || v === null || Object.values(v).every(noUndefined))

for (const surface of ['terminal', 'desktop'] as const) {
  // The stub beneath the mod records the props the engine would draw its own row from.
  const setup = ($: Parameters<Parameters<typeof test>[1]>[0], on: Parameters<Parameters<typeof test>[1]>[1]) => {
    const seen: Record<string, unknown>[] = []
    on('ui.render', { component: 'ToolUse' }, ($, e) => {
      seen.push(e.props as Record<string, unknown>)
      const { Text } = $.ui.resolve(e)
      return <Text>engine row</Text>
    })
    return async (r: ReturnType<typeof row>) => {
      const ui = await $.ui.mount({ plugin: 'manage-pane', surface, ...r })
      await ui.unmount()
      return seen[seen.length - 1]
    }
  }

  test(`${surface}: card create, update and close hand the engine no input fields at all`, async ($, on) => {
    const draw = setup($, on)
    const BODY = 'LONG-BODY-TEXT '.repeat(40)

    const create = await draw(row(CARD, { title: '시험 카드', next: 'card 행 표시 확인용', body: BODY, summary: 'S' }))
    const update = await draw(row(CARD, { slug: 'port-band', next: 'x', status: 'hold', body: BODY, doc: 3 }))
    const done = await draw(row(CARD, { slug: '2026-10-18-card', status: 'done' }))
    const odd = await draw(row(CARD, 'not an object'))

    for (const p of [create, update, done, odd]) {
      expect(p?.input).toEqual({})
      expect(noUndefined(p?.input)).toBe(true)
    }
    expect(JSON.stringify(update)).not.toContain('LONG-BODY')
  })

  test(`${surface}: another tool is untouched; errored, interrupted and running card rows keep their flags`, async ($, on) => {
    const draw = setup($, on)
    const bash = row('Bash', { command: 'ls' })
    expect(await draw(bash)).toEqual(bash.props)
    for (const o of [{ isErrored: true }, { isInterrupted: true }, { isRunning: true }]) {
      const props = await draw(row(CARD, { slug: 'a', status: 'done' }, o))
      expect(props?.input).toEqual({})
      expect(props).toMatchObject(o)
    }
  })
}

test('card and list results read one card per line, mark first, as the call left them; the model keeps its text', async ($, on) => {
  stub(on, { files: { [`${CARDS}/2026-10-10-a.md`]: card({ title: 'Fresh' }) } })
  const seen: unknown[] = []
  on('ui.render', { component: 'ToolResult' }, ($, e) => {
    seen.push(e.props.output)
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  await $.session.start({ cwd: MAIN, surface: 'terminal', isInteractive: true })
  const result = async (tool: string, id: string, output: unknown, isErrored = false) => {
    const props = { tool_use_id: id, tool, output, isErrored }
    const ui = await $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'ToolResult', requestId: id, props } as never)
    await ui.unmount()
    return seen[seen.length - 1]
  }
  const made = await $.tool.call({ tool: WRITE, tool_use_id: 'w1', title: '새 카드', next: '다음 단계', status: 'hold' } as never)
  expect(said(made)).toBe('Created /home/u/repo/handoff/2026-10-11-handoff.md\nslug: handoff')
  expect(await result(WRITE, 'w1', 'Created …')).toBe('◌ 새 카드 (new)\n→ 다음 단계')
  // The shape the output came in is kept.
  expect(await result(WRITE, 'w1', [{ type: 'text', text: 'x' }])).toEqual([{ type: 'text', text: '◌ 새 카드 (new)\n→ 다음 단계' }])
  await $.tool.call({ tool: WRITE, tool_use_id: 'w2', slug: 'a', next: 'Go on', status: 'open' } as never)
  expect(await result(WRITE, 'w2', 'Updated …')).toBe('● Fresh (updated)\n→ Go on')
  await $.tool.call({ tool: LIST, tool_use_id: 'l1' } as never)
  expect(await result(LIST, 'l1', '[open] …')).toBe('● Fresh\n◌ 새 카드')
  await $.tool.call({ tool: WRITE, tool_use_id: 'w3', slug: 'a', status: 'done' } as never)
  expect(await result(WRITE, 'w3', 'Closed …')).toBe('✓ Fresh (closed)')
  // A later edit does not change what an earlier call showed.
  expect(await result(WRITE, 'w2', 'Updated …')).toBe('● Fresh (updated)\n→ Go on')
  // Errored, another tool, or a call with no lines kept: drawn as it came.
  expect(await result(WRITE, 'w1', 'boom', true)).toBe('boom')
  expect(await result('Bash', 'w1', 'ls')).toBe('ls')
  expect(await result(WRITE, 'unknown', 'as is')).toBe('as is')
  // A call, and its result row, that carry no tool_use_id keep nothing and draw the engine's text.
  await $.tool.call({ tool: WRITE, title: 'No id', next: 'n' })
  const props = { tool: WRITE, output: 'engine text', isErrored: false }
  const ui = await $.ui.mount({ plugin: 'manage-pane', surface: 'terminal', component: 'ToolResult', requestId: 'no-id', props } as never)
  await ui.unmount()
  expect(seen[seen.length - 1]).toBe('engine text')
})
