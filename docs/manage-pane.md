# manage-pane

The full behaviour of `manage-pane`. Install, everyday use and options are in the [README](../README.md#manage-pane).

Adds the tools `task_create`, `task_update` and `task_list` (Claude sees them as `mcp__manage-pane__task_*`), the handoff card tools described under Handoff cards below, and a pane.

## Tasks in the terminal's pane

On the terminal the pane opens with Handoff, and the open tasks stand under it in a Task section, one row each: those in progress first, then the pending ones. The completed are only in the rule's done/total count, and with nothing open the section goes.

```
── Task 4/7 ────────────────────────────────
◐ #5 Keep the pane in step with the task li…
▶ #6 Survey the pane tests
○ #7 Fix the docs
```

- Pressing the row of a task a running subagent works shows that agent's conversation, as its own row under the prompt does; `▶` marks the task whose agent is on screen, and pressing it goes back. With several agents on a task each press goes on to the next, then back to the main conversation. A click needs Claude Code's fullscreen rendering.
- A running agent whose task is completed, or that has none, comes last by its description. A workflow's agent opens from no row: Claude Code may never say that a stopped one ended.
- The section scrolls when it holds more than its share: a quarter of the pane, or the rows Handoff leaves free beside Prompt's share, whichever is more.
- `/pane tasks` hides the section or shows it again; a new session starts with it shown. With the pane closed the terminal shows no tasks.

## Subagent rows

This mod draws each running subagent's row under the terminal's prompt (Claude Code v2.1.326 or later): `reviewer  #3 Review the parser · app:fix-x · Opus 5.6:high · ctx 23% (46.0k) · 32 calls · $0.41 · 2m 14s · ▸ Read hooks/pane.tsx 8s`. The pointer, the bullet and the keys stay Claude Code's.

- After the agent's name it says the task's number and what the agent is doing, the folder it works in (the last name of its directory, or `repo:worktree` in a worktree under `<repo>/.claude/worktrees/`), the model and effort, the share of the context window used with the tokens that is (the tokens alone where the window is unknown), the tool calls made, the estimated cost (as `/cost` counts it: not what a subscription bills), how long it has run and, last, the call it is on and for how long (`✓` for the last call once it returned; of calls side by side, one still out). A call on a file gives its path from the agent's directory, or its whole path when it is outside, with a home as `~`.
- Each part stands in a column of its own, the name's as wide as the longest among the rows, so the rows line up under each other. What is too long for its column is cut with `…`, a file's path from its start, and a figure not known yet leaves its column blank. A wide row first gives the call more room, then puts at most five cells between two parts and gives the rest to the description and the call. A narrow row leaves out the cost, the calls, the folder, the model and the context share, in that order; one too narrow for the call stays Claude Code's, with the task's number before its words.
- The name takes the `color` of the agent's definition file; a type with none always gets the same colour. Only a `<type>.md` directly in the project's or your own agents folder is read; a plugin's, nested, `--agents` or managed definition gets the colour of its type. The folder is orange, the model cyan, the context share green (yellow from 80%, red from 90%) with `ctx` and the tokens dim, the calls blue, the cost magenta, and the call yellow while it is out, green once it returned.
- Claude Code reads the tokens, the context share and the cost about every five seconds. The clocks stand still while the session waits on you, and for a workflow's agent running alone.
- An agent that waits keeps Claude Code's row, with the task's number before its words. One that failed or was stopped, the `main` row, a workflow's own row, a row your settings already draw or hide, and every other surface are left as they are.
- `/pane agents` goes back to Claude Code's own rows, or to these again; a new session starts with these.

## The pane on other surfaces, and the Prompt section

On desktop, VS Code and mobile the pane starts with a fuller Task section. Its header row shows the Task title with the done/total count (e.g. "Task 2/5") and the `[all]` `[open]` filter, and under it the tasks with the subagents working them; agents tied to no task are listed under Other. A running subagent shows its type, model, effort and directory, then, dim, its description, how long it has run and the tokens it has used with their share of the model's context window ("Fix the parser · 1m12s · 45.2K 23%"; no description when the task line above shows it whole, no tokens before the engine's first count), then the call it is on. What does not fit the pane's width goes on to the next row, two cells in; only the call's row is cut.

A Prompt section at the pane's foot, under its own rule ("── Prompt 6 (12.3K, 840 lines) ──"), lists the instruction files loaded: the rule shows the count of files and, in parentheses, the total size of their bodies and their total line count ("1 line" for a single line), and each file shows, dim at the left of its name, the line count of its own body right-aligned to the widest count shown ("103L", " 23L", "  1L", so the "L"s line up) with one space either side and, dim at the right, its size right-aligned in a column that always holds "11.1K". A skill's own file (`skills/<name>/SKILL.md`) and a rule (a file under the `rules` directory of the config directory or of any `.claude` directory) show "skill" or "rule" dim before the size, right-aligned in a column drawn only while some listed file is one; the kind is read from the path alone, and the name gives way to it. A file that another listed file brings in with an `@path` import is drawn right under that file instead of in its own load-order place, its name behind a dim "└─", two cells further in for each import above the first (three steps at most); one that lives outside the group's directory is written by its path from `~` or `/`, only its last three segments behind "…/" when it is longer. Which file imported which is read from the files' text on disk, so an import inside a code span or a fenced block counts for nothing, as in Claude Code.

On the terminal the Prompt section takes as many rows as it holds, at most a quarter of the pane's height or the rows Handoff and Task leave free, whichever is more (never fewer than its rule and one row; a pane too short for that leaves the Prompt section out); Handoff takes the rest. With nothing loaded it shows its rule and "None loaded yet.". `/pane` opens or closes the pane.

## Keyboard and scrolling

Ctrl+Q at the prompt opens the pane, or moves the keyboard into it when it is already open; Ctrl+Q inside the focused pane closes it. `/pane` still opens or closes the pane, and an open from `/pane` takes the keyboard. The pane that opens by itself (`open_on_start`, or the first task of a list where the pane draws the whole task list) never takes the keyboard. Claude Code grants the keyboard only while the prompt is empty. Esc in the pane hands the keyboard back to the prompt; typing a message also goes to the prompt.

On the terminal each section of the pane scrolls on its own: when a section holds more than fits, its rule shows "N more below" (or above), and the wheel over a section scrolls only that section. PageUp/PageDown and Home/End scroll the Handoff section. Desktop, VS Code and mobile draw the whole pane and scroll it themselves.

## Tasks and subagents

Tasks persist in the plugin's own store, which keeps the newest 50 sessions. A resumed session whose list was dropped starts again at #1. `/resume` and `/branch` empty the task list at once. After `/resume`, the list comes back from the store on the next main-loop turn or task tool call. `/branch` starts with an empty list; the parent's list is not copied.

These behaviours are always on (where a line says how the pane draws a task or an agent, it is the Task section of a surface other than the terminal, not the terminal's):

- An Agent whose description starts with `#N ` takes the pre-made task N as its owner and sets it in progress. The built-in Agent tool's description is left untouched; the model learns the claim from the description of `task_create`: "An Agent description starting `#3 ` claims task 3." The claim is skipped when another running agent already owns task N; the agent is then drawn under task N without claiming it. A claimed task completes at a completed report from its owner or from another agent working it, once no other agent on it is still running and its owner, if someone else, did not end failed or stopped. A workflow's `agent()` or a teammate never claims: its `#N` only draws it under the open task N.
- A subagent dispatch whose Agent description has no `#N ` mark creates its own task, in progress and owned by that agent. The agent's successful report (`agent.report` status completed) completes that task. A failed or stopped run leaves it open. A resume of that agent reopens its newest completed task. A workflow script's `agent()` and a teammate get no task of their own: neither raises `agent.report`, so the task would never close.
- An Agent call is never refused for its description.
- Agents that neither claim a task nor are drawn under one (an Agent whose `#N` names a missing or completed task; a workflow `agent()` or teammate with no `#N`, or whose `#N` names no open task; an agent whose task was deleted; a still-running agent whose only task is completed with its run frozen) are drawn in an "Other" section below the task list: running ones in full, finished ones as one dim line each, the newest 3. The section is absent when every agent is claimed or drawn under a task. A `/resume`, `/branch` or `/clear` empties it; agents from the previous session are not carried over.
- The mod appends no "Open tasks" reminders and no hand-back notes to tool results. The task tools are only for an optional up-front list of the model's own (non-delegated) work.
- `task_create` returns JSON text, `{"created":[{"id":"N","subject":"…"}]}`, with the tasks in input order; its description says so. The transcript still shows one `#N subject` line per task, also after a resume. `task_update` accepts a numeric `taskId` and numeric `addBlockedBy` items (3 is read as "3").
- Task calls fired at the same time (for example with `Promise.all` in a code-mode script) all take effect; none is lost.
- A `task_create`, `task_update` or `task_list` call that the engine timed out while it waited behind earlier task calls, or a queued call with 1 s or less of its time left when its turn comes, does nothing and returns "manage-pane: earlier task calls took too long, so this one did not run; the list is unchanged. Call it again."
- One stuck task call holds later task calls and `#N` claims for at most that call's hook time limit in an interactive session (40 s on Claude Code v2.1.339 or later, 10 s on earlier versions, and 10 s when the engine gives none). In a non-interactive session (`claude -p`) there is no bound: later calls and claims wait on the stuck one.
- A non-interactive session starts no timer: no queue time limit, no blink, no scroll, no instruction-scan timer. Stored lists from old sessions are pruned without one.
- The Prompt section's instruction-file list is recounted once after a burst of calls (a REPL call and its script's calls included), not once per call.
- In the pane, a subagent's REPL script shows no row of its own; the calls it makes do.
- Pressing a running agent's first row in the Task section shows its conversation in the main view (Claude Code v2.1.300 or later). The agent on screen is marked `▶` with a `back` button that returns to the main conversation. An agent Claude Code does not list (a workflow's) shows no tokens and cannot be opened; a switch Claude Code refuses says why in a toast.

The description of `task_create` tells the model to use these tools instead of the built-in TaskCreate, TaskUpdate and TodoWrite, because only these show in the task list. For a plan that will outlast the session, it tells the model to offer the user a handoff card holding the steps as `- [ ]` items and to write it only if they accept; the model never writes a card unasked.

To turn manage-pane off, disable the plugin.

## Options

| Option | Default | Effect |
| :-- | :-- | :-- |
| `open_on_start` | on | Opens the pane when an interactive session starts. Off: the pane opens with `/pane`, or with the first task of a list when the session is also open on a surface whose pane draws the whole task list (any but the terminal). A non-interactive session never opens it by itself, at start or at the first task; only `/pane` does. |
| `hold_on_exit` | off | When the repo has uncommitted changes and no card was written or closed in this conversation, the first `/clear`, `/resume`, `/branch` or `/exit` is held with a reminder; entering it again goes through. `/rewind` stays in the same session and is never held. Every change under the repo's top-level `handoff/` folder is ignored, not just card files. |

## What it touches

The plugin's own task store; it never reads or writes the CLI tasks directory. The only processes it runs are the git runs listed under Handoff cards. It reads user agent definitions (for `isolation: worktree` and `color`) from `$CLAUDE_CONFIG_DIR/agents` when set, else `~/.claude/agents`, after the project's `<cwd>/.claude/agents`. It reads back, to size them and to find which imported which, the instruction files (CLAUDE.md, AGENTS.md, rules) the conversation loaded.

Models that still ship the built-in task tools (Opus 4.7, Sonnet 4.6, Haiku 4.5 and earlier, per the [tools reference](https://code.claude.com/docs/en/tools-reference)) would see two task tool sets. To avoid that, leave the built-in task tools out of the list you pass to `--tools`.

## Handoff cards

Cards are markdown files in `<repo>/handoff/`, and closed cards are in `<repo>/handoff/closed/`. Inside a git worktree, the repo is the main checkout; without git, it is the session directory. A session that moves into another repo, such as a worktree of it, works with that repo's cards and keeps those of the repo it started in: they stay in the pane under that repo's name and in `card_list` after the current repo's, and `card` updates, opens or closes them where they are. A slug both repos hold means the current repo's card, and a new card is written to the current repo. Outside git, `card` refuses to create a card when the session's folder is the home folder or a filesystem root.

Cards are local notes and are not committed by default. The mod never edits `.gitignore` or anything under `.git`. To keep cards out of `git status`, add these lines to `.gitignore` or `.git/info/exclude`: `/handoff/*.md` and `/handoff/closed/` (or simply `/handoff/`). Creating the first card in a repo's card folder runs `git check-ignore`; if the folder is not ignored, the tool result tells Claude to mention to the user that `/handoff/` can be added to `.gitignore` or `.git/info/exclude`, and not to edit either file unless asked. The note appears once per repo and never in a repo whose card folder already holds files.

Two tools, which Claude sees as `mcp__manage-pane__card` and `mcp__manage-pane__card_list`: `card` creates, updates or closes a handoff card in the workspace's `handoff/` folder, and `card_list` returns one line per card: status, title, absolute path.

The `card` tool creates or updates a card, and `status: done` closes it. Its description tells Claude to call it only when the user asks for a handoff or to save work for a later session. Creating or updating a card returns the card's absolute path, then a line `slug: <slug>` (when two open cards share a slug, as with cards written by hand or by other sessions, this line gives the file name without `.md`, `<date>-<slug>`, which names only the card just written), then the not-git-ignored note when it applies. Closing returns both absolute paths, the one it was moved from and the one in `handoff/closed/`; the doc line after it still uses `~` paths. The `slug` field is an existing card's slug, which updates or closes that card, or a new slug (a-z, 0-9, `-`), which names the card being created. Card calls made at the same time run one after another. One stuck card call (a file write that never settles) holds later card calls for at most that call's hook time limit in an interactive session (40 s on Claude Code v2.1.339 or later, 10 s on earlier versions or when the engine gives none); in a non-interactive session no timer starts and later calls wait on the stuck one. If Claude Code times out a card call while it waits behind earlier card calls, the model gets "card: earlier card calls took too long, so this one did not run; no card changed. Call it again." A call whose work had already begun when it timed out still gets "manage-pane: the card tool failed; no card changed." Titles that slug alike (every Hangul title becomes `handoff`) get separate files (`-handoff.md`, `-handoff-2.md`). On a session's first prompt, the model gets pointers to the cards.

`card` refuses a new `title` wider than 40 terminal cells or a `next` wider than 60, where a Hangul or CJK character counts 2.

### Opening a card

- `card {slug, open: true}` turns each unchecked checkbox item (`- [ ]`, `* [ ]`, `1. [ ]`) in the card body into a task. When no task of the session is in progress, the first task it makes starts in progress, its box reading `~`. With `title`, `next`, `body` or another field to write in the same call, the card is created or updated first and then opened, so a list of steps becomes a card and its tasks in one call; a card written that way with no checkbox item stays written and the answer says it was not opened. `open: true` with `status: done` is refused.
- Opening also sets the card's `status: active` and adds a `session: <id>` line naming the session that opened it, so other sessions see in `card_list`, the first-prompt pointers and the Handoff section that someone is working it. Claude cannot set `active` itself: the tool takes only `open`, `hold` and `done`. Opening a `hold` card makes its tasks and leaves it `hold`, with no `session` line. When that session ends (exit, `/clear`, `/resume`, `/branch`), an `active` card that still names it goes back to `status: open` and loses the `session` line, whether or not every box is checked; a card whose write is stuck at that moment stays `active` until another open takes it over. A later `card` call giving `status: open` or `hold` also ends `active`. Another session's `open: true` takes an active card over by writing its own id; nothing checks whether the first session is still running, so a card left `active` by a crashed session is taken over the same way.
- Items are found by structure only; frontmatter, fenced code, plain bullets and empty boxes are not items. A fenced code block closes only on the same fence character with a run at least as long, so checklist lines inside a fence (a longer fence holding a shorter one included) get no id.
- Open appends ` <!-- tN -->` to each item lacking an id; existing ids are kept and an id is never reused for a card file, across sessions (the highest id handed out is remembered in the mod's store), so reordering or inserting lines by hand keeps each task paired with its item.
- Opening again adds nothing; items added since get tasks. The answer reads `Opened <abs path>: N tasks created (#…), K already in the list, M already checked.`, followed by `Started task #N automatically.` when the open started one. Open also checks the box of every completed card task of that card whose item still reads unchecked; this repairs a box write that was refused or gave up, and also re-checks a box unchecked by hand while its task stays completed. When that re-checks R boxes, the answer ends with `, R boxes re-checked` (`1 box re-checked` for one); nothing is appended when none was.
- A card with no checkbox item is refused and left unchanged: ``card: <path> has no checklist items; nothing opened. Write its steps as `- [ ]` items in the body to make it openable.`` The mod never converts free text itself.

### Card tasks and the file

- A card task's state is written in its box: `~` while in progress (`- [~]`), `x` when completed, a space when it goes back to pending. This covers a task an agent claims with `#N` (in progress at its spawn, completed at its report) with no task call from the model. Deleting an in-progress task clears its box; deleting any other leaves the box as it reads. A `[~]` item counts as unchecked: the next open makes a task of it, and the header count and the open answer count it as not checked. A `~` or a space never replaces an `x` this session did not write; a completion writes `x` whatever the box reads. A session that ends with a task in progress leaves its `~` in the file. Agent ownership is drawn in the pane only.
- A `task_update` that completes a card task, when no other task of that card is in progress, starts the card's next pending task that waits on no open task (in the order the pane draws them) in the same write, its box reading `~`; the answer and the transcript row gain `Started task #N automatically.`. A task the same call set a status on, a task no card holds, and a completion of the card's last task start nothing. So a card's steps take one `task_update` each.
- Only that one character changes; a version conflict (a hand edit or a second session) is re-read and re-applied up to 3 times. In a non-interactive session a task completion is answered at once and the session's exit waits for the checkbox write, up to the engine's cap; in an interactive session a task call waits on its checkbox write for at most 2 s.
- A `card` update that passes a new `body` keeps the `<!-- tN -->` id of every item it repeats verbatim (whitespace-insensitive); a reworded item gets a new id and a new task on the next open.
- A card task keeps its item's text as it was when the task was made. When an edit made outside the `card` tool dropped an item's `<!-- tN -->` comment, the next box write for that task finds the item whose text reads exactly so and has no id, puts the comment back and writes the box. No such item, or more than one: nothing is written.
- A missing item id with no item to re-link, or a closed or moved card file: the task still completes and the file is left alone.
- The file is never read back into task state: a second session checking a box does not complete the first session's task; only the group header count follows the file.

### Cards in the pane

In the Task section, card tasks draw first, grouped under `▾ <title>  checked/total` (count from the card file), indented two cells; tasks without a card follow. The header row does not fold. The terminal's section keeps that order within each status, without the headers. Pressing the title on a header copies the card file's absolute path. Under `[open]` a group with no visible task draws no header. A card closed while its tasks remain shows its slug and the session's own count.

The Handoff section comes before Task and Prompt, first on the terminal (its title on the header row) and under the tasks elsewhere (rule `── Handoff N ──`): each open, hold or active card, most recently changed first, then those of the repo the session started in, under its name, when the session works in another. A card's title row has `●` when this session opened it, then the title, the age and the status. The age is in hours for the first day (`<1h`, `3h`), then in days, yellow past 14 days; the hours move on only when the pane is drawn again. A card another session holds `active` reads `in use`; one a crashed session left `active` reads so too. Under the title a row shows the boxes checked and the card's `next` (`0/4 · Draft the 3.4.0 section`), each only where the card has it. The Task section lists the steps of a card this session opened. With the terminal's hidden (`/pane tasks`) the card lists its unchecked steps there instead, the one in progress (`[~]`) first, at most 8 and `+N` for the rest (a single one left over is drawn, since `+1` would take the same row). When the terminal's pane is too short for all of it (Task and Prompt each keep up to a quarter of the pane), the steps are cut to 2 and `+N`, then only opened cards keep the rows under their title, then none does; titles scroll only after that. Pressing a card's title copies its file's absolute path to the clipboard and says so in a toast. With no open card it shows `Handoff 0` and `No open cards.`

The section refreshes at session start, on a cwd change, when the session turns idle or waiting, and after this session's card write, close, open or box check. The refresh after a state change runs in the background and never holds a turn. Session start and a cwd change do not wait on the section's git probe; the section fills in when the probe lands. When that probe times out, the section re-reads the last known workspaces.

An example 44-column pane on the terminal:

```
Handoff 3
────────────────────────────────────────────
● Merge the handoff cards into t…  3h active
  3/5 · Wire the count into the row
  Release notes for the next tag     2d open
  0/4 · Draft the 3.4.0 section
  Windows path check                16d hold
  Run the suite on Windows

── Task 3/5 ────────────────────────────────
◐ #4 Wire the count into the row
○ #5 Update the README
── Prompt 0 ────────────────────────────────
None loaded yet.
```

- An interactive session runs one `git rev-parse` at start (5 s cap) for the section; the start is not held by it. A non-interactive session reads no cards for the pane and runs no git or timer for it. The `card` and `card_list` tools still find the workspace root (running git) when they are called, and the first prompt runs git once to point the model at the cards.

### Permissions

A deny permission rule (or a policy that denies the tool) for `mcp__manage-pane__card` is honoured, and no card is created, updated or closed; it refuses an open too. A `tool.check` hook for it refuses the same way, with no card written. If Claude Code cannot answer the permission check, nothing is refused. Card writes are not prompted, because a mod tool cannot open a permission dialog on this Claude Code version; a rule that would ask lets the write through. Plan mode does not refuse card writes either: the permission check answers `ask` for `card` there, and an `ask` lets the write through. A `PreToolUse` hook from a user or project settings file, or from a plugin's `hooks.json`, does not run for `card` or `card_list`, because the mod answers its own tools; use a deny rule instead.

### What cards touch

Closing moves the card into `handoff/closed/`, and moves its linked doc too, only when that doc is a git-tracked file in the repo that no open card still names. The closed card's `doc:` line is updated. If `handoff/closed/` is git-ignored, a moved doc shows as deleted in `git status` and its new copy is ignored, so the next commit removes it from the repo; the file itself stays on disk. Nothing is deleted or overwritten: name clashes get `-2`, `-3` and so on, and a failed move leaves the file in place. It runs only git (`rev-parse`, `ls-files`, `status`, `check-ignore`), and every git run uses `--no-optional-locks`; moving and creating files goes through Claude Code's own file API, not `mkdir` or `mv` processes. Each git run the tool makes (finding the workspace root, checking whether a doc is tracked) is capped at 5 s. If git fails only after that limit, card create, update and close are refused with "card: git did not answer within 5 s; no card written. Call it again." and nothing is written in the session's directory; `card_list` refuses with a slow-git message ("card_list: git did not answer…") instead of falling back. The home-folder refusal compares the path as given; a symlinked home is not resolved.
