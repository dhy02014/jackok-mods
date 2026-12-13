import { expect, mock, test } from 'claude-code/testing'
import { START, CREATE, UPDATE, LIST, stub, said, created } from './helpers'
import type { StoredBoard } from './helpers'

test('a store entry past the newest 50 sessions is dropped after start; the rest stay', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const old: Record<string, unknown> = {}
  for (let i = 0; i < 52; i++) old[`board:s${i}`] = { at: 1000 + i, lastId: 0, tasks: [] }
  const { store } = stub(on, { store: { ...old, weekly: 1 } })
  await $.session.start(START)
  // Off the start's path: nothing is dropped until the clock moves.
  expect(store.has('board:s0')).toBe(true)
  await clock.advance(1)
  expect(store.has('board:s0')).toBe(false)
  expect(store.has('board:s1')).toBe(false)
  expect(store.has('board:s2')).toBe(true)
  expect(store.has('board:s51')).toBe(true)
  expect(store.has('weekly')).toBe(true)
})

test('pruning never drops the current session’s list, even the oldest', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const old: Record<string, unknown> = {
    'board:sid-1': { at: 1, lastId: 1, tasks: [{ id: '1', subject: 'Mine', description: '', status: 'pending', blocks: [], blockedBy: [] }] },
  }
  for (let i = 0; i < 51; i++) old[`board:s${i}`] = { at: 1000 + i, lastId: 0, tasks: [] }
  const { store, boards } = stub(on, { store: old })
  await $.session.start(START)
  await clock.advance(1)
  expect(store.has('board:sid-1')).toBe(true)
  // 52 lists keep 50: the two oldest others go in its place.
  expect(store.has('board:s0')).toBe(false)
  expect(store.has('board:s1')).toBe(false)
  expect(store.has('board:s2')).toBe(true)
  expect(boards()).toHaveLength(50)
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [pending] Mine')
})

test('a store that refuses a write is pruned to 25 lists and written once more', async ($, on) => {
  const old: Record<string, unknown> = {}
  for (let i = 0; i < 40; i++) old[`board:s${i}`] = { at: 1000 + i, lastId: 0, tasks: [] }
  const { store, boards, json, toasts } = stub(on, { store: old, boardCap: 30 })
  await $.session.start(START)
  expect(said(await $.tool.call({ tool: CREATE, subject: 'Saved', description: '' }))).toBe(created(['1', 'Saved']))
  expect(json('sid-1', '1')).toMatchObject({ subject: 'Saved' })
  expect(boards()).toHaveLength(26)
  expect(store.has('board:s14')).toBe(false)
  expect(store.has('board:s15')).toBe(true)
  // The person hears of the dropped lists on one keyed bar line.
  expect(toasts).toEqual([{ text: "Task store full: older sessions' lists dropped", key: 'store-full', place: 'bar' }])
})

test('a store that still refuses after pruning says the list was not saved; a -p run says nothing', async ($, on) => {
  const { toasts } = stub(on, { boardCap: -1 })
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'Lost', description: '' })
  expect(toasts.map(x => x.text)).toEqual(['Task store full: this list was not saved'])
  await $.session.start({ ...START, isInteractive: false })
  await $.tool.call({ tool: CREATE, subject: 'Lost too', description: '' })
  expect(toasts).toHaveLength(1)
})

test('a write another process lands between this one’s read and write is merged in, not written over', async ($, on) => {
  const { store, landAfterRead } = stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, subject: 'One', description: '' })
  const theirs = { at: 2, lastId: 1, tasks: [{ id: '1', subject: 'One renamed', description: '', status: 'pending', blocks: [], blockedBy: [] }] }
  // The create reads the store twice: the ids minted so far, then the copy it merges into.
  landAfterRead('board:sid-1', 2, theirs)
  expect(said(await $.tool.call({ tool: CREATE, subject: 'Two', description: '' }))).toBe(created(['2', 'Two']))
  expect((store.get('board:sid-1') as StoredBoard).tasks.map(x => x.subject)).toEqual(['One renamed', 'Two'])
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [pending] One renamed\n#2 [pending] Two')
})

test('a write keeps the tasks another process of the session stored, and drops what it deleted', async ($, on) => {
  const { store } = stub(on)
  await $.session.start(START)
  await $.tool.call({ tool: CREATE, tasks: [{ subject: 'One' }, { subject: 'Two' }] })
  // The other process created #3, renamed #2 and deleted #1 since this one last wrote.
  store.set('board:sid-1', {
    at: 2,
    lastId: 3,
    deleted: ['1'],
    tasks: [
      { id: '2', subject: 'Two renamed', description: '', status: 'pending', blocks: [], blockedBy: [] },
      { id: '3', subject: 'Theirs', description: '', status: 'pending', blocks: [], blockedBy: [] },
    ],
  })
  expect(said(await $.tool.call({ tool: CREATE, subject: 'Mine', description: '' }))).toBe(created(['4', 'Mine']))
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#2 [pending] Two renamed\n#3 [pending] Theirs\n#4 [pending] Mine')
  // A task this process changes is its own version.
  await $.tool.call({ tool: UPDATE, taskId: '3', status: 'completed' })
  expect((store.get('board:sid-1') as StoredBoard).tasks.find(x => x.id === '3')).toMatchObject({ status: 'completed' })
})

test('a stored task whose id is not decimal is not read back', async ($, on) => {
  stub(on, {
    store: {
      'board:sid-1': {
        at: 1,
        lastId: 0,
        tasks: [
          { id: 'abc', subject: 'Bad', description: '', status: 'pending', blocks: [], blockedBy: [] },
          { id: '2', subject: 'Good', description: '', status: 'pending', blocks: [], blockedBy: [] },
        ],
      },
    },
  })
  await $.session.start(START)
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#2 [pending] Good')
  expect(said(await $.tool.call({ tool: CREATE, subject: 'Next', description: '' }))).toBe(created(['3', 'Next']))
})

// ---- a task's card: the stored shape gained a field ----

const OLD_TASK = { id: '1', subject: 'Stored before cards', description: 'd', status: 'in_progress', activeForm: 'Doing', owner: 'a1', blocks: ['2'], blockedBy: [] }

test('a list stored before tasks had a card loads as it was and is written back with nothing added', async ($, on) => {
  const { json } = stub(on, { store: { 'board:sid-1': { at: 1, lastId: 2, tasks: [OLD_TASK, { id: '2', subject: 'Second', description: '', status: 'pending', blocks: [], blockedBy: ['1'] }] } } })
  await $.session.start(START)
  expect(said(await $.tool.call({ tool: LIST }))).toBe('#1 [in_progress] Stored before cards (owner: a1)\n#2 [pending] Second [blocked by #1]')
  await $.tool.call({ tool: UPDATE, taskId: '2', subject: 'Second, renamed' })
  expect(json('sid-1', '1')).toEqual(OLD_TASK)
  expect(json('sid-1', '2')).not.toHaveProperty('card')
})

test('a stored card field that is not one is dropped and its task kept; a whole one is kept; a corrupt list starts empty', async ($, on) => {
  const whole = { path: '/home/u/proj/handoff/2026-10-10-c.md', slug: 'c', item: 't3' }
  const { json, store } = stub(on, {
    store: {
      'board:sid-1': {
        at: 1,
        lastId: 3,
        tasks: [
          { ...OLD_TASK, id: '1', card: 'junk' },
          { ...OLD_TASK, id: '2', card: { path: 7, slug: 'c', item: 't1' } },
          { ...OLD_TASK, id: '3', card: whole },
        ],
      },
      'board:sid-9': 'not a list',
    },
  })
  await $.session.start(START)
  await $.tool.call({ tool: UPDATE, updates: [{ taskId: '1', subject: 'One' }, { taskId: '2', subject: 'Two' }, { taskId: '3', subject: 'Three' }] })
  expect(json('sid-1', '1')).not.toHaveProperty('card')
  expect(json('sid-1', '2')).not.toHaveProperty('card')
  expect(json('sid-1', '3')).toMatchObject({ subject: 'Three', card: whole })
  expect(store.get('board:sid-9')).toBe('not a list')
})
