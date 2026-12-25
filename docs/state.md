# state

The full behaviour of the `state` band. Install, usage and options are in the [README](../README.md#state).

A band above the prompt showing the session's state; `/state` hides or shows it.

The branch and status follow the main session's directory, even while a subagent works in a worktree. `git status` has a 10-second timeout and never holds up a turn end or a tool call.

## Top line

The band's top line reads, left to right: context, model and effort, cwd, then the branch name with `↑N` or `↓N` when the branch is ahead or behind. A detached HEAD reads `(detached a1b2c3d)`, with the 7-character commit.
What changed under the branch sits at the right end of that same line: `N files` (`1 file`), then the breakdown in words, `staged 2 · modified 4 · new 1` (staged changes, unstaged changes in tracked files, untracked). A kind with a count of 0 is left out (`1 file  modified 1`). A clean tree reads `clean`.
`N files` counts each changed file once. A file with both staged and unstaged changes counts under both staged and modified, so the parts can exceed N. Unmerged (conflict) files count under modified. An untracked directory counts as one, whatever it holds.
When the line is too narrow, in order: the breakdown is abbreviated to `S2 M4 ?1`, then dropped; then the cwd is cut from the left with `…`; then the branch name is cut at its end with `…`, keeping its `↑`/`↓` marks while the name has room; the model is cut between cwd and branch. The `N files` or `clean` count always stays. A part cut below 4 cells is dropped with its separator.
Without git, or outside a repository, the top line has no branch and no status.
The branch and status refresh at session start, after the main session's Bash, Edit, Write, NotebookEdit, EnterWorktree and ExitWorktree calls, and at the end of each turn, a subagent's included. Changes made outside the session show at the next such event.

A non-interactive session (`claude -p`) starts no timer: no minute refresh, no retry, no blink. It runs no git, makes no usage fetch even with `per_model_limits` on, and draws no band. `/state` is still registered.

## Usage row and running calls

The session id ends the usage row (limits and cost), at its right end; with no usage row it ends the top line. Below 100 band columns it shows only its first 8 characters; pressing it still copies the full id.

While a tool or advisor call runs, a row under the tallies names the newest call (`◐ Bash: <target>`, or `◐ Bash +N: <target>` while N others are in flight). With no call running that row stays as a blank line, so the band keeps its height as calls start and finish.

## What it touches

With `per_model_limits` off, no network request is made and only the limits Claude Code reports are shown. With it on, the endpoint is undocumented and may change or stop working without notice. It makes no request when `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` is set. The cached per-model figures are kept separately for each `CLAUDE_CONFIG_DIR`, so sessions with different config directories never share them; a logout deletes that config directory's cached figures. `state` writes no files of its own; the cached figures live in the plugin store Claude Code keeps for it.
