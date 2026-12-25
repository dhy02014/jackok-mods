# Changelog

What changed for users in each plugin version, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each version has a git tag, such as `manage-pane--v3.4.0`, unless noted.

## manage-pane 3.4.1 - 2026-12-25

### Fixed

- Entering another repo's worktree no longer hides the handoff cards of the repo the session started in. The pane and `card_list` show both, and `card` can update, open and close either.

## manage-pane 3.4.0 - 2026-12-25

### Added

- Each running subagent's row under the prompt is drawn in aligned columns: task, folder (`repo:worktree` in a worktree), model and effort, context share, calls, cost, time and current call with the file's path.
- `/pane agents` switches between these rows and Claude Code's own; `/pane tasks` hides or shows the terminal's tasks.
- Handoff cards in the pane show their progress, next step and age.

### Changed

- On the terminal, the pane shows open tasks one row each; pressing a task opens the conversation of the subagent working it.

### Removed

- Selecting a task with the keyboard in the focused pane.

## manage-pane 3.3.0 - 2026-12-23

### Added

- A running subagent shows its description, elapsed time, tokens and context share in the pane, and pressing it opens its conversation.
- Skill and rule files are labelled in the pane's Prompt section.

## manage-pane 3.2.0 - 2026-12-16

### Added

- The Prompt section shows each instruction file's line count, and draws an imported file under the file that imports it.
- Opening a card marks it `active`, so other sessions see that someone is working on it.

## manage-pane 3.1.0 - 2026-12-14

### Added

- Completing a card's task starts the card's next one, and `[~]` in the card marks the step in progress.
- One `card` call can write a card and open it.
- For a plan that will outlast the session, Claude offers to save it as a card.
- Pressing a card's title copies its path.

## manage-pane 3.0.0 - 2026-12-14

### Added

- Handoff cards, taken over from the `handoff` plugin: a Handoff section in the pane, and `card` with `open: true`, which turns a card's checklist into tasks.
- The pane lists the loaded instruction files in a Prompt section at its foot, with their sizes and line counts.

### Changed

- **Breaking:** the card tools are now `mcp__manage-pane__card` and `mcp__manage-pane__card_list`, and `hold_on_exit` is a `manage-pane` option. Uninstall `handoff` and update any permission rule that names its tools.

### Removed

- The band of cards above the prompt, the `/handoff` command and the pane's tabs.

## state 1.1.2 - 2026-12-13

### Fixed

- A non-interactive session starts no timer, git run or usage request.

## manage-pane 2.4.1, handoff 1.3.2 - 2026-12-13

### Fixed

- One stuck task or card call no longer holds later calls past the hook's time limit.
- `card_list` says so when git is too slow to answer, and lists nothing.

## state 1.1.0 and 1.1.1 - 2026-12-13

### Added

- The branch and changed-file counts on the band's top line, and the session id at the end of the usage row.

### Changed

- The tools and agents lines fold to one row each; `[+]` shows the rest.

## manage-pane 2.4.0 - 2026-12-04

### Added

- Ctrl+Q moves the keyboard into the pane, where a task can be selected.

## manage-pane 2.3.0, handoff 1.3.1 - 2026-12-04

### Added

- Ctrl+Q opens and closes the pane.
- A permission prompt for a subagent's call names the task it works on.
- `hold_on_exit` also holds `/clear`, `/resume` and `/branch`; `/rewind` is never held.

### Fixed

- Two sessions writing the same task list or card no longer overwrite each other.

## state 1.0.3 and 1.0.4 - 2026-11-26

### Fixed

- A long directory no longer wraps the top line.

## manage-pane 2.2.1 and 2.2.2 - 2026-11-25

### Fixed

- Page keys and the scroll position in the pane.
- A stopped or failed subagent ends in the pane, marked `✗`.

## manage-pane 2.2.0 - 2026-11-24

### Added

- The pane's header stays in place while the list scrolls, and says how many rows lie below.

## manage-pane 2.1.0 to 2.1.2, handoff 1.2.0 and 1.2.1, state 1.0.2 - 2026-11-21

### Changed

- Cards are written only when you ask for them, stay uncommitted by default, and respect deny permission rules.
- A subagent's model and effort are the ones its requests carry.

### Removed

- The copy of the task list in Claude Code's own task files.

### Fixed

- `CLAUDE_CONFIG_DIR` is honoured, and the `state` band fits narrow terminals.
- `manage-pane` opens no pane and starts no timer in a non-interactive session.

## manage-pane 2.0.2 - 2026-11-08

No plugin tag; it is in `cc-v2.1.319`.

### Removed

- The row with a subagent's description, which Claude Code's footer already shows.

## manage-pane 2.0.1 - 2026-10-22

### Fixed

- The `#N` mark in a subagent's description is explained to Claude as a format, not an option.

## state 1.0.1, manage-pane 2.0.0, handoff 1.1.6 - 2026-10-20

First public release.
