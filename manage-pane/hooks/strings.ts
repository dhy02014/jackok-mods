// Every string the person reads (the /pane command, the pane itself, the card rows and the leave hold). English whatever
// Claude Code's `language` setting is: only text a person or the model wrote, such as a task
// subject, reaches the pane in another script, which is why widths below are counted in cells.

export const EN = {
  commandDescription: 'Open or close the pane; /pane tasks hides or shows the tasks under the prompt, /pane agents the details on the subagent rows',
  paneClosed: 'Pane closed.',
  paneOpened: 'Pane opened.',
  stripHidden: 'Tasks under the prompt hidden.',
  stripShown: 'Tasks under the prompt shown.',
  agentRowsNative: 'Subagent rows back to Claude Code’s own.',
  agentRowsShown: 'Subagent details shown under the prompt.',
  // What a subagent's row says in place of a call, and its count of calls.
  agentStates: { starting: 'starting', waiting: 'waiting', idle: 'idle', done: 'done', failed: 'failed', stopped: 'stopped' },
  agentCalls: (n: number) => `${n} ${n === 1 ? 'call' : 'calls'}`,
  paneWaits: (reason: string) => `Pane waits: ${reason}`,
  title: 'Manage',
  sections: { task: 'Task', handoff: 'Handoff', prompt: 'Prompt' },
  filterAll: '[all]',
  filterOpen: '[open]',
  noTasks: 'No tasks yet.',
  otherAgents: 'Other',
  blockedBy: (ids: readonly string[]) => ` (blocked by #${ids.join(', #')})`,
  noInstructions: 'None loaded yet.',
  // What a Prompt row's file is, dim before its size.
  loadTags: { skill: 'skill', rule: 'rule' },
  noOpenCards: 'No open cards.',
  // The status of a card another session holds active.
  cardInUse: 'in use',
  worktree: 'worktree',
  // Drawn behind its hotkey, `b: back`.
  viewBack: 'back',
  viewFailed: (reason: string) => `Could not show that conversation (${reason})`,
  storePruned: "Task store full: older sessions' lists dropped",
  storeFull: 'Task store full: this list was not saved',
  askTask: (id: string, subject: string) => `For task #${id} ${subject.replace(/\s+/g, ' ')}`,
  // The hold on /exit, and on a load (/clear, /resume, /branch), which names no command;
  // the engine puts `Not cleared ·` (resumed, branched) before the latter.
  leftover: (dirty: number, command: string) =>
    `${dirty} uncommitted ${dirty === 1 ? 'change is' : 'changes are'} left. If the work goes on later, ask Claude to write a handoff card. To go ahead anyway, enter ${command} again.`,
  leftoverLoad: (dirty: number) =>
    `${dirty} uncommitted ${dirty === 1 ? 'change is' : 'changes are'} left. If the work goes on later, ask Claude to write a handoff card. To go ahead anyway, run the same command again.`,
  // What the card and card_list rows' result blocks say: an empty list, and after a card's title.
  noCards: 'No cards.',
  rowCreated: '(new)',
  rowUpdated: '(updated)',
  rowClosed: '(closed)',
  rowOpened: '(opened)',
  rowUnreadable: '(unreadable)',
  cardCopied: (path: string) => `Card path copied: ${path}`,
  cardCopyFailed: (reason: string) => `Could not copy the card path (${reason})`,
}

export type Strings = typeof EN

// Terminal cells, not UTF-16 units: Hangul, CJK and fullwidth forms take two, combining marks none.
const isWide = (c: number) =>
  (c >= 0x1100 && c <= 0x115f) ||
  (c >= 0x2e80 && c <= 0x303e) ||
  (c >= 0x3041 && c <= 0x33ff) ||
  (c >= 0x3400 && c <= 0x4dbf) ||
  (c >= 0x4e00 && c <= 0x9fff) ||
  (c >= 0xa000 && c <= 0xa4cf) ||
  (c >= 0xa960 && c <= 0xa97f) ||
  (c >= 0xac00 && c <= 0xd7a3) ||
  (c >= 0xf900 && c <= 0xfaff) ||
  (c >= 0xfe30 && c <= 0xfe4f) ||
  (c >= 0xff00 && c <= 0xff60) ||
  (c >= 0xffe0 && c <= 0xffe6) ||
  (c >= 0x1f300 && c <= 0x1f64f) ||
  (c >= 0x1f680 && c <= 0x1f6ff) ||
  c === 0x2705 || c === 0x274c || c === 0x2728 || c === 0x26a1 || c === 0x2b50 ||
  (c >= 0x1f900 && c <= 0x1f9ff) ||
  (c >= 0x20000 && c <= 0x3fffd)

const cellsOf = (ch: string) => (/^\p{M}$/u.test(ch) ? 0 : isWide(ch.codePointAt(0) ?? 0) ? 2 : 1)

export const cells = (s: string) => {
  let n = 0
  for (const ch of s) n += cellsOf(ch)
  return n
}

// The start of `s` that fits in `room` cells, `…` standing for what was cut from its end.
export const headFit = (s: string, room: number) => {
  if (cells(s) <= room) return s
  let kept = ''
  let used = 1
  for (const ch of s) {
    const w = cellsOf(ch)
    if (used + w > room) break
    kept += ch
    used += w
  }
  return room < 1 ? '' : `${kept}…`
}

// The end of `s` that fits in `room` cells, `…` standing for what was cut from its start.
export const tailFit = (s: string, room: number) => {
  if (cells(s) <= room) return s
  const chars = [...s]
  let kept = ''
  let used = 1
  for (let i = chars.length - 1; i >= 0; i--) {
    const w = cellsOf(chars[i]!)
    if (used + w > room) break
    kept = chars[i] + kept
    used += w
  }
  return `…${kept}`
}

// `text` cut into lines of at most `width` cells, at spaces where it can, inside a word too long for a line.
export const wrapCells = (text: string, width: number) => {
  const room = Math.max(1, width)
  const lines: string[] = []
  let line = ''
  const push = () => {
    if (line !== '') lines.push(line)
    line = ''
  }
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    if (word === '') continue
    const joined = line === '' ? word : `${line} ${word}`
    if (cells(joined) <= room) {
      line = joined
      continue
    }
    push()
    for (const ch of word) {
      if (cells(line + ch) > room) push()
      line += ch
    }
  }
  push()
  return lines
}
