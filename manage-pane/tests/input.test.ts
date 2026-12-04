import { expect, test } from 'claude-code/testing'
import { flag, idOf, isToggleKey, patchOf } from '../hooks/input'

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
