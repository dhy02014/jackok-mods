import { expect, test } from 'claude-code/testing'
import { createItems, flag, idOf, isToggleKey, patchOf, resolveOwners, stopTarget, updatePatches } from '../hooks/input'

test('Ctrl+Q alone toggles the pane, in either spelling; a bound, shifted or plain q does not', () => {
  expect([isToggleKey({ key: 'q', ctrl: true }), isToggleKey({ key: 'ctrl+q' }), isToggleKey({ key: 'Q', ctrl: true })]).toEqual([true, true, true])
  expect([
    isToggleKey({ key: 'q' }),
    isToggleKey({ key: 'q', ctrl: true, shift: true }),
    isToggleKey({ key: 'q', ctrl: true, meta: true }),
    isToggleKey({ key: 'q', ctrl: true, action: 'select:cancel' }),
    isToggleKey({ key: 'ctrl+x q' }),
  ]).toEqual([false, false, false, false, false])
})

// The test host refuses a non-boolean option before the mod loads, so the string form is pinned here.
test('an option given as a boolean or its string counts; anything else is the default', () => {
  expect([flag(true, false), flag('true', false), flag(false, true), flag('false', true)]).toEqual([true, true, false, false])
  expect([flag(undefined, true), flag('yes', false), flag(1, false)]).toEqual([true, false, false])
})

test('a task id sent as an integer is its decimal string; any other non-string is no id', () => {
  expect([idOf(3), idOf('3'), idOf(0), idOf(1.5), idOf(Number.NaN), idOf(Infinity), idOf(''), idOf(null)]).toEqual(['3', '3', '0', undefined, undefined, undefined, undefined, undefined])
  expect(patchOf('1', { addBlockedBy: [2, '3', 4.5, '', null] }).addBlockedBy).toEqual(['2', '3'])
})

test('createItems: one task by the top-level fields or several as tasks; an empty list, no subject or a bad status denies', () => {
  expect(createItems({ subject: 'A', status: 'in_progress' })).toEqual([{ subject: 'A', fields: { subject: 'A', status: 'in_progress' } }])
  expect(createItems({ tasks: [{ subject: 'A' }, { subject: 'B' }] })).toMatchObject([{ subject: 'A' }, { subject: 'B' }])
  expect(createItems({ tasks: [] })).toHaveProperty('deny')
  expect(createItems({ tasks: [{ subject: 'A' }, {}] })).toHaveProperty('deny')
  expect(createItems({ subject: 'A', status: 'completed' })).toHaveProperty('deny')
})

test('updatePatches: one patch by the top-level fields or several as updates; an empty list, no taskId or a bad status denies', () => {
  expect(updatePatches({ taskId: 1, status: 'completed' })).toMatchObject([{ id: '1', status: 'completed' }])
  expect(updatePatches({ updates: [{ taskId: '1', status: 'deleted' }, { taskId: 2 }] })).toMatchObject([{ id: '1', status: 'deleted' }, { id: '2' }])
  expect(updatePatches({ updates: [] })).toHaveProperty('deny')
  expect(updatePatches({ updates: [{ taskId: '1' }, { status: 'completed' }] })).toHaveProperty('deny')
  expect(updatePatches({ taskId: '1', status: 'bogus' })).toHaveProperty('deny')
})

test('resolveOwners: a unique prefix of 4 or more characters is that agent; two matches deny; the input is not changed', () => {
  const team = { abcd1111: {}, abef2222: {}, abcd3333: {} }
  const patch = (owner?: string) => ({ id: '1', owner, addBlockedBy: [] })
  const input = [patch('abef'), patch('abcd1111'), patch('ab'), patch('zzzz'), patch()]
  const before = structuredClone(input)
  expect(resolveOwners(input, team)).toMatchObject([{ owner: 'abef2222' }, { owner: 'abcd1111' }, { owner: 'ab' }, { owner: 'zzzz' }, { owner: undefined }])
  expect(input).toEqual(before)
  const denied = resolveOwners([patch('abcd')], team)
  expect(denied).toHaveProperty('deny')
  expect((denied as { deny: string }).deny).toContain('matches 2 agents')
})

test('stopTarget: task_id wins over shell_id; a non-string of both is undefined', () => {
  expect(stopTarget({ task_id: 'a', shell_id: 'b' })).toBe('a')
  expect(stopTarget({ shell_id: 'b' })).toBe('b')
  expect(stopTarget({ task_id: 1, shell_id: 'b' })).toBe('b')
  expect(stopTarget({ task_id: 1 })).toBeUndefined()
})
