import type { PaneTask, PaneTaskCard, PaneTaskStatus } from '../types'
import { startedLine } from './tasks'

// A card's checklist, pure: the markdown checkbox list items of its body (`- [ ] text`, `- [x] text`,
// and `- [~] text` for one in progress, which counts as unchecked),
// found by their structure alone, never by a heading or a language. An item is paired with its
// task by the id in a trailing HTML comment (`<!-- t3 -->`), so a line a person moves keeps its task.
// Every edit here changes only what it names: the rest of the text is returned byte for byte.

export type ChecklistItem = { id?: string; text: string; isChecked: boolean }

type Found = ChecklistItem & {
  /** Offset of the character between the brackets. */
  mark: number
  /** Offset where the line's content ends (before a `\r`), and where its id comment starts when it has one. */
  end: number
  idAt?: number
}

const ITEM = /^([ \t]*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX~])\][ \t]+(.*)$/
const ID = /[ \t]*<!--[ \t]*(t\d+)[ \t]*-->[ \t]*$/
const FENCE = /^[ \t]*(`{3,}|~{3,})(.*)$/

// Where a card file's body starts: past its frontmatter, when the file opens with one.
const bodyStart = (text: string) => {
  const m = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  return m === null ? 0 : m[0].length
}

// A line inside a fenced code block is no item. A fence closes only on a run of its own
// character at least as long as the one that opened it, with nothing after it, so a longer
// fence holds a shorter one as text. A backtick run with a backtick after it opens none
// (CommonMark: a backtick fence's info string holds no backtick): it is an inline code span.
const find = (text: string, isFile: boolean): Found[] => {
  const out: Found[] = []
  let at = isFile ? bodyStart(text) : 0
  let fence: { ch: string; length: number } | undefined
  while (at <= text.length) {
    const nl = text.indexOf('\n', at)
    const stop = nl === -1 ? text.length : nl
    const end = stop > at && text[stop - 1] === '\r' ? stop - 1 : stop
    const line = text.slice(at, end)
    const f = FENCE.exec(line)
    if (fence !== undefined) {
      if (f !== null && f[1]![0] === fence.ch && f[1]!.length >= fence.length && f[2]!.trim() === '') fence = undefined
    } else if (f !== null && (f[1]![0] === '~' || !f[2]!.includes('`'))) fence = { ch: f[1]![0]!, length: f[1]!.length }
    else {
      const m = ITEM.exec(line)
      if (m !== null) {
        const id = ID.exec(m[3]!)
        const label = (id === null ? m[3]! : m[3]!.slice(0, id.index)).trim()
        if (label !== '') {
          out.push({
            text: label,
            isChecked: m[2] === 'x' || m[2] === 'X',
            mark: at + m[1]!.length,
            end,
            ...(id === null ? {} : { id: id[1]!, idAt: end - id[0].length }),
          })
        }
      }
    }
    if (nl === -1) break
    at = nl + 1
  }
  return out
}

const plain = ({ id, text, isChecked }: Found): ChecklistItem => ({ ...(id !== undefined ? { id } : {}), text, isChecked })

// The items of a card file's text (`isFile`, its frontmatter skipped) or of a body alone.
export const checklist = (text: string, isFile = true): ChecklistItem[] => find(text, isFile).map(plain)

export const checkCounts = (body: string) => {
  const items = find(body, false)
  return { checked: items.filter(x => x.isChecked).length, total: items.length }
}

// The items of a card body still to do, in file order; `[~]` reads as the one being worked.
export const openSteps = (body: string) =>
  find(body, false).flatMap(x => (x.isChecked ? [] : [{ text: x.text, isLive: body[x.mark] === '~' }]))

// The highest number among item ids (`t3`); a text that is no id, or a number too large to count on from, is passed over.
export const lastIdOf = (ids: readonly string[]) =>
  Math.max(0, ...ids.flatMap(x => (/^t\d+$/.test(x) && Number.isSafeInteger(Number(x.slice(1))) ? [Number(x.slice(1))] : [])))

// The file text with an id on every item: one that has none gains a trailing comment, and a
// second line carrying an id already seen gets a new one (the first keeps it). New ids count on
// from the highest in the text and in `taken` (ids this session's tasks hold, whose line may be
// gone), so none is handed out twice. The same text back when every item already has its own.
export const withIds = (text: string, taken: readonly string[] = []) => {
  const items = find(text, true)
  let last = lastIdOf([...items.flatMap(x => (x.id === undefined ? [] : [x.id])), ...taken])
  const seen = new Set<string>()
  const edits: { from: number; to: number; id: string }[] = []
  for (const x of items) {
    if (x.id !== undefined && !seen.has(x.id)) {
      seen.add(x.id)
      continue
    }
    x.id = `t${++last}`
    seen.add(x.id)
    edits.push({ from: x.idAt ?? x.end, to: x.end, id: x.id })
  }
  let out = text
  for (const e of edits.reverse()) out = `${out.slice(0, e.from)} <!-- ${e.id} -->${out.slice(e.to)}`
  return { text: out, items: items.map(plain) }
}

// A card body rewritten without its id comments, with the ids of `prev` put back: each item of
// `next` lacking one takes the id of the first item of `prev` not yet taken whose text reads the
// same (runs of whitespace alike). A reworded item gets none, so the next open gives it a new one.
export const carryIds = (prev: string, next: string) => {
  const flat = (s: string) => s.replace(/\s+/g, ' ')
  const items = find(next, false)
  const used = new Set(items.flatMap(x => (x.id === undefined ? [] : [x.id])))
  const old = find(prev, false)
  const edits: { at: number; id: string }[] = []
  for (const x of items) {
    if (x.id !== undefined) continue
    const from = old.find(y => y.id !== undefined && !used.has(y.id) && flat(y.text) === flat(x.text))
    if (from?.id === undefined) continue
    used.add(from.id)
    edits.push({ at: x.end, id: from.id })
  }
  let out = next
  for (const e of edits.reverse()) out = `${out.slice(0, e.at)} <!-- ${e.id} -->${out.slice(e.at)}`
  return out
}

// What a box reads: unchecked, in progress, checked.
export type BoxMark = ' ' | '~' | 'x'

// The file text with id `id` put back on the one item whose text reads `text` exactly (an edit
// of the file that went around the card tool dropped its comment); undefined when an item still
// carries the id, or when no item without an id, or more than one, reads so: a match is never guessed.
export const relink = (body: string, id: string, text: string): string | undefined => {
  const items = find(body, true)
  if (items.some(y => y.id === id)) return undefined
  const hits = items.filter(y => y.id === undefined && y.text === text)
  if (hits.length !== 1) return undefined
  const at = hits[0]!.end
  return `${body.slice(0, at)} <!-- ${id} -->${body.slice(at)}`
}

// The file text with item `id`'s box set to `box`: that one character and nothing else.
// The same text when the box already reads so, or when the box reads `x` and `from` says this
// session expected something else (a person or another session checked it since); undefined when
// no item carries the id and `itemText` (the item's text when its task was made) re-links none
// (`relink`). A `~` or a space found there is written over whatever `from` says: a box write of
// this session's own may have been lost.
export const setBox = (text: string, id: string, box: BoxMark, from?: BoxMark, itemText?: string): string | undefined => {
  const x = find(text, true).find(y => y.id === id)
  if (x === undefined) {
    const linked = itemText === undefined ? undefined : relink(text, id, itemText)
    return linked === undefined ? undefined : setBox(linked, id, box, from)
  }
  const now = text[x.mark]!.toLowerCase()
  if (now === box || (from !== undefined && from !== 'x' && now === 'x')) return text
  return `${text.slice(0, x.mark)}${box}${text.slice(x.mark + 1)}`
}

// One box to write: the card file, the item, and what it should read. `from`: what this session
// last meant the box to read; an `x` it did not expect is left (`setBox`). `text`: the item's
// text when its task was made, which finds the item again when its id comment is gone.
export type CheckMark = { path: string; item: string; box: BoxMark; from?: BoxMark; text?: string }

const textOf = (card: PaneTaskCard) => (card.text !== undefined ? { text: card.text } : {})

const boxOf = (status: PaneTaskStatus | undefined): BoxMark => (status === 'completed' ? 'x' : status === 'in_progress' ? '~' : ' ')

// The boxes a task write changes: a card task whose status moved between pending (a space), in
// progress (`~`) and completed (`x`). `before` holds each task's status ahead of the write; a task
// it does not know was pending. A task deleted (`removed`, as it was) while in progress gets its
// box cleared; a deleted completed one keeps its `x`. Only a completion writes whatever the box
// reads: a `~` or a space never replaces an `x` this session did not write.
export const checkMarks = (before: ReadonlyMap<string, PaneTaskStatus>, changed: readonly PaneTask[], removed: readonly PaneTask[] = []): CheckMark[] => [
  ...changed.flatMap(x => (x.card === undefined || boxOf(before.get(x.id)) === boxOf(x.status) ? [] : [{ path: x.card.path, item: x.card.item, box: boxOf(x.status), ...(x.status === 'completed' ? {} : { from: boxOf(before.get(x.id)) }), ...textOf(x.card) }])),
  ...removed.flatMap(x => (x.card === undefined || x.status !== 'in_progress' ? [] : [{ path: x.card.path, item: x.card.item, box: ' ' as const, from: '~' as const, ...textOf(x.card) }])),
]

// An opened card as the task list takes it.
export type OpenedCard = { path: string; slug: string; title: string; items: ChecklistItem[] }

// What opening adds to the session's list: one task per unchecked item that has none yet
// (a task of any status, so a second open adds nothing). `kept` counts the unchecked items
// that already had one, `checked` the items done. When no task of the list is in progress, the
// first task added starts in progress. Each task records its item's text (`relink`).
export const unfoldPlan = (tasks: readonly PaneTask[], card: OpenedCard) => {
  const has = new Set(tasks.flatMap(x => (x.card?.path === card.path ? [x.card.item] : [])))
  const open = card.items.filter((x): x is ChecklistItem & { id: string } => !x.isChecked && x.id !== undefined)
  const isIdle = !tasks.some(x => x.status === 'in_progress')
  const add = open
    .filter(x => !has.has(x.id))
    .map((x, i) => ({
      subject: x.text.replace(/\s+/g, ' '),
      fields: i === 0 && isIdle ? { status: 'in_progress' } : {},
      card: { path: card.path, slug: card.slug, item: x.id, text: x.text } satisfies PaneTaskCard,
    }))
  return { add, kept: open.length - add.length, checked: card.items.filter(x => x.isChecked).length }
}

// What the model reads after an open.
// `rechecked`: the boxes the open found unchecked under a completed task and checked again.
// A task the open made in progress is named last.
export const openedText = (card: OpenedCard, made: readonly { id: string; status?: PaneTaskStatus }[], plan: { kept: number; checked: number }, rechecked = 0) => {
  const parts = [
    made.length === 0 ? 'no new tasks' : `${made.length} ${made.length === 1 ? 'task' : 'tasks'} created (#${made.map(x => x.id).join(', #')})`,
    ...(plan.kept > 0 ? [`${plan.kept} already in the list`] : []),
    ...(plan.checked > 0 ? [`${plan.checked} already checked`] : []),
    ...(rechecked > 0 ? [`${rechecked} ${rechecked === 1 ? 'box' : 'boxes'} re-checked`] : []),
  ]
  const started = made.find(x => x.status === 'in_progress')
  return `Opened ${card.path}: ${parts.join(', ')}.${started === undefined ? '' : ` ${startedLine(started.id)}`}`
}

// The item ids this session's tasks hold for the card at `path`.
export const itemIdsOf = (tasks: readonly PaneTask[], path: string) => tasks.flatMap(x => (x.card?.path === path ? [x.card.item] : []))
