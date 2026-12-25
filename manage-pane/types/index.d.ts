export type PaneTaskStatus = 'pending' | 'in_progress' | 'completed'

/** One task of the session's list, as the task tools and the subagent hooks left it. */
export type PaneTask = {
  /** A decimal string, minted per session from 1 and never reused. */
  id: string
  subject: string
  description: string
  status: PaneTaskStatus
  /** The spinner text; shown while `in_progress`. */
  activeForm?: string
  /** The agent working it: the one its spawn made the task for or whose `#N` claimed it, or one task_update assigned. */
  owner?: string
  /** The owner's run as it stood when the task was completed; drawn in place of the live record. */
  ownerRun?: PaneOwnerRun
  /** Ids this task blocks; the mirror of the other tasks' `blockedBy`. */
  blocks: string[]
  blockedBy: string[]
  /** The card checklist item it was unfolded from; absent on a task no card holds. Completing it checks that item's box. */
  card?: PaneTaskCard
}

/** A task's place in a handoff card: the card file (absolute), its slug, the item's id in the file, and the item's text when the task was made (absent on a task stored before it was kept). */
export type PaneTaskCard = { path: string; slug: string; item: string; text?: string }

/** An owner's run frozen on a completed task: its agent type and how long it ran. */
export type PaneOwnerRun = { type: string; ms: number; model?: string; effort?: string }

/** The task list of one session id, and the highest id it has minted. */
export type PaneBoard = {
  /** The session the list belongs to; null after a /clear until the next call. */
  sessionId: string | null
  /** High-water mark: the next id is one past this (and past what `$.store` holds for the session). */
  lastId: number
  /** The tasks in creation order; a deleted one is dropped. */
  tasks: PaneTask[]
}

/** One tool call of a subagent, as its pane line shows it. */
export type PaneCall = {
  /** The call's place in the agent's sequence (1, 2, ...): side-by-side calls are told apart by it. */
  seq: number
  tool: string
  /** What the call acts on, shortened: a file's name, a command's first line, a pattern. */
  target: string
  /** The whole path of the file it acts on, as the call gave it; absent for a call on no file. */
  path?: string
  /** True while the call is in flight. */
  isCalling: boolean
  /** When it was made; the agents' clocks count from it. */
  startedAt?: number
}

/** One subagent this session spawned, keyed by agent id. */
export type PaneAgent = {
  type: string
  model: string
  effort?: string
  /** The agent's working directory, absolute; absent while unknown (an isolated agent's worktree). */
  dir?: string
  /** Set when it runs in a worktree of its own, whose path no event gives while it runs. */
  isWorktree?: true
  /** Set for a workflow's `agent()`, whose end no event may tell. */
  isWorkflow?: true
  description: string
  /** The task made for it at spawn, or the open task its `#N` named, claimed or not: drawn under it beside the task's owner. */
  taskId?: string
  isRunning: boolean
  /** How its current run ended, as its `agent.report` said; absent while it runs or when no report came. */
  outcome?: 'completed' | 'failed' | 'stopped'
  startedAt: number
  /** When its turn completed; absent while it runs. */
  endedAt?: number
  /** Calls made so far. */
  calls: number
  /** The calls still out, newest first, or the last one that returned. */
  recent: PaneCall[]
}

/** One instruction file the context carried this conversation, keyed by its absolute path. */
export type PaneInstruction = {
  /** Where its copy rides: `context` at a message's top level (the first message's instructions), `nested` inside a tool result (a nested CLAUDE.md or a path-scoped rule a read pulled in). */
  kind: string
  /** How many copies of it the model has been sent: the live window's, plus those earlier windows held before each compaction. */
  count: number
  /** The order it was first loaded in, so the pane lists them as they arrived. */
  order: number
  /** Its body's size in UTF-8 bytes as the newest copy carried it, from its framing line to the next framing or the reminder's close. Absent on an entry kept before sizes were measured. */
  bytes?: number
  /** Its body's line count, from the same copy as `bytes`. Absent on an entry kept before lines were counted. */
  lines?: number
  /** The loaded file whose `@path` import brought it in, read off that file's text on disk. Absent on a file nothing listed imported. */
  from?: string
}

/** `active`: a session's `open: true` is working the card; only that call sets it. */
export type HandoffStatus = 'open' | 'hold' | 'active'

/** One card of a workspace's handoff/, as its frontmatter reads. */
export type HandoffCard = {
  /** The file's name in the card folder: `YYYY-MM-DD-<slug>.md`. */
  file: string
  title: string
  status: HandoffStatus
  /** The id of the session that made the card `active`; absent on any other status. */
  session?: string
  next: string
  /** One line of the key points; `card_list` leaves it out. */
  summary?: string
  /** A `~`-prefixed path to the detailed doc. */
  doc?: string
  body: string
  /** The file's mtime as the listing gave it, never written to the file: what a card's age counts from. */
  mtimeMs?: number
}

/** One open card as the pane's Handoff section and the task groups draw it. */
export type PaneCard = {
  /** The card file, absolute: what a task's `card.path` names. */
  path: string
  file: string
  /** The name of the repo the session started in, on a card of it while the session works in another one. */
  repo?: string
  title: string
  status: HandoffStatus
  mtimeMs?: number
  /** The next thing to do, as the card says it; empty when it says none. */
  next: string
  /** The session that holds an `active` card; absent on any other status. */
  session?: string
  /** Its checklist: boxes checked, and boxes in all. */
  checked: number
  total: number
  /** The items not checked yet, in file order; `isLive` for a `[~]` one. */
  steps: { text: string; isLive: boolean }[]
}

declare module 'claude-code' {
  interface PluginState {
    'manage-pane': {
      // Shaped (the module's own type, in scope here): a reload whose code changed it reads an old value as absent.
      board: Shaped<PaneBoard>
      /** The in-progress mark's blink phase: true lit, false dim; false while no task is in progress and no subagent runs. */
      blink: boolean
      agents: Shaped<Record<string, PaneAgent>>
      /** The count row's [open] filter hides the completed tasks from the pane; [all] (the default) shows them. */
      isDoneHidden: boolean
      instructions: Shaped<Record<string, PaneInstruction>>
      /** The copies a compaction or a rewind took out of the window, banked when a scan finds the conversation shorter; the pane adds the live window's to them. */
      instructionsBase: Shaped<Record<string, PaneInstruction>>
      /** The last scan: how many messages the conversation held and each file's copies in it. */
      instructionsLast: Shaped<{ messages: number; live: Record<string, { kind: string; count: number; bytes?: number; lines?: number; from?: string }> }>
      /** The result lines of each task call, by tool_use_id (the newest 200), drawn under its transcript row. */
      toolRows: Shaped<Record<string, string[]>>
      /** Where each pane section's window starts on the terminal: the Handoff section under the pinned header, the Task and Prompt sections under their rules. */
      scrollTop: Shaped<{ handoff: number; task: number; prompt: number }>
      /** `/pane tasks` hid the Task section of the terminal's pane; false in every new session. */
      isTasksHidden: boolean
      /** `/pane agents` gave the subagent rows under the terminal's prompt back to Claude Code; false in every new session. */
      isAgentRowNative: boolean
      /** This transcript's first prompt already carried the handoff cards' pointer line; kept with the transcript, so a /clear starts without it. */
      isCardAnnounced: boolean
      /** This transcript wrote or closed a handoff card: its loads (/clear, /resume, /branch) and /exit are not held. */
      isCardTouched: boolean
      /** This transcript already had a load or /exit held once. */
      isLeaveWarned: boolean
      /** The result lines of each card and card_list call, by tool_use_id (the newest 200), drawn under its transcript row. */
      cardRows: Shaped<Record<string, string[]>>
      /** The open cards as last read, for the pane, and the roots they were read from (the workspace's, then the one the session started in when that is another); empty until the first read ends. */
      cardView: Shaped<{ roots: string[]; cards: PaneCard[] }>
      /** The directory the session started in, whose cards stay shown; empty until its start. */
      cardStart: string
    }
  }
}
