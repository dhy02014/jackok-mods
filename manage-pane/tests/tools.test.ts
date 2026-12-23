import { expect, test } from 'claude-code/testing'
import { START, stub } from './helpers'

test('task_create’s description says Agent dispatches track themselves and tells of the `#N` claim; task_update’s of reassigning', async ($, on) => {
  const { specText } = stub(on)
  await $.session.start(START)
  expect(specText[0]).toMatch(/^Agent dispatches are tracked automatically; use these only for an optional up-front list/)
  expect(specText[0]).toContain('An Agent description starting `#3 ` claims task 3.')
  expect(specText[1]).toContain('`owner` reassigns ("" clears).')
  // A long plan is offered as a card, never written unasked.
  expect(specText[0]).toContain('offer the user a `card` of `- [ ]` steps; write it only if they accept.')
  // The auto-tracking sentence costs ~90 characters once and saves a task call per dispatch;
  // the card offer costs ~110 and keeps a plan too long for one session in a file the person agreed to.
  expect(specText.slice(0, 3).join('').length).toBeLessThan(1280)
})

test('with a language set, task_create and task_update ask for subject and activeForm in it; task_list does not',async ($, on) => {
  const { specText } = stub(on, { language: 'Korean' })
  await $.session.start(START)
  const asked = ' Write subject and activeForm in Korean.'
  expect([specText[0]!.includes(asked), specText[1]!.includes(asked), specText[2]!.includes(asked)]).toEqual([true, true, false])
  expect(specText.slice(0, 3).join('').length).toBeLessThan(1380)
})

test('with no language set, no tool spec names a language', async ($, on) => {
  const { specText } = stub(on)
  await $.session.start(START)
  expect(specText.join('')).not.toContain('Write subject and activeForm')
})

test('built-in tool descriptions stay as they are; task_create teaches the `#N` claim and replaces the built-in task tools', async ($, on) => {
  const { specText } = stub(on)
  on('tool.describe', ($, e) => ({ description: e.description }))
  await $.session.start(START)
  expect((await $.tool.describe({ tool: 'Agent', description: 'Launch an agent.' })).description).toBe('Launch an agent.')
  expect((await $.tool.describe({ tool: 'Bash', description: 'Run a command.' })).description).toBe('Run a command.')
  expect(specText[0]).toContain('An Agent description starting `#3 ` claims task 3.')
  expect(specText[0]).toContain('not TaskCreate/TaskUpdate/TodoWrite')
})

test('the three task tools are registered in front with the built-ins’ required fields, kept small; the card tools follow', async ($, on) => {
  const all = stub(on)
  await $.session.start(START)
  // The card tools' own specs and budget are pinned in cardSpec.test.ts.
  expect(all.registered.map(r => r.name)).toEqual(['task_create', 'task_update', 'task_list', 'card', 'card_list'])
  const registered = all.registered.slice(0, 3)
  const specText = all.specText.slice(0, 3)
  expect(registered.map(({ traits: _, ...r }) => r)).toEqual([
    // subject is required per entry: at the top level or in each of `tasks`.
    { name: 'task_create', isDeferred: false, required: undefined },
    // taskId is required per entry: a call carries it at the top level or in each of `updates`.
    { name: 'task_update', isDeferred: false, required: undefined },
    // Deferred: the person already sees the list; the model needs it only after a compaction.
    { name: 'task_list', isDeferred: true, required: undefined },
  ])
  // Only task_list changes nothing, so it alone may run beside other calls and in plan mode.
  expect(registered.map(r => [r.traits.isReadOnly, r.traits.isConcurrencySafe])).toEqual([
    [undefined, undefined],
    [undefined, undefined],
    [true, true],
  ])
  // The engine keeps a title of 64 characters at most and a whenToUse of 400.
  expect(registered.map(r => r.traits.title)).toEqual(['Create tasks', 'Update tasks', 'List tasks'])
  for (const r of registered) expect(String(r.traits.whenToUse).length).toBeLessThan(400)
  expect(String(registered[2]!.traits.whenToUse)).toContain('compaction')
  // Descriptions plus schemas stay small: `updates` and `tasks` cost ~100 characters each
  // once and save a whole tool call per batched update or create; the result's JSON shape ~45;
  // the line that Agent dispatches are tracked automatically ~90.
  expect(specText.join('').length).toBeLessThan(1280)
  // The spec teaches the `#N` claim.
  expect(specText.join('')).toContain('starting `#3 ` claims task 3')
})
