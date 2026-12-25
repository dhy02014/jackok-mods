# jackok-mods

Two [mods](https://code.claude.com/docs/en/plugins/mods/overview) for Claude Code: plugins that change its own interface.

- **`state`** shows the session at a glance above the prompt: context, model, branch, rate limits, cost and tool calls.
- **`manage-pane`** keeps the session's tasks, running subagents and unfinished work in view, and saves work for a later session as handoff cards.

![The manage-pane mod: a side pane lists two handoff cards, three tasks and the loaded CLAUDE.md, and under the prompt two running subagents each show their folder, model, context share, calls, cost, time and current call](docs/media/manage-pane.png)

## Install

```bash
claude plugin marketplace add dhy02014/jackok-mods
claude plugin install state@jackok-mods
claude plugin install manage-pane@jackok-mods
```

Install only the ones you want, then run `/reload-plugins` in an open session or start a new one.

You need Claude Code v2.1.299 or later, and v2.1.326 or later for the subagent rows (`claude --version`). git is optional: without it, `state` shows no branch and `manage-pane` keeps cards in the session's directory.

## state

![The state band above the prompt: context use, model and effort, directory, branch and changed files on the first line, rate limits and cost on the second, tool calls on the third](docs/media/state.png)

- **Top line**: context used and how much the last turn added, model and effort, directory, branch, and what changed under it.
- **Usage line**: the 5-hour and 7-day limits with the time to their reset, the cost, and the session id (press it to copy).
- **Tallies**: tools, subagents and advisor calls, with the call that is running now.
- A toast warns you when a limit or the context crosses a threshold.

`/state` hides or shows the band.

| Option | Default | Effect |
| :-- | :-- | :-- |
| `per_model_limits` | off | Also shows per-model weekly limits, read every few minutes from the `https://api.anthropic.com/api/oauth/usage` endpoint with your Claude Code login. claude.ai subscriptions only. |

That endpoint is undocumented and may stop working without notice. With the option off, `state` makes no network request.

Details: [docs/state.md](docs/state.md).

## manage-pane

### Tasks and subagents

Claude writes its plan with the mod's task tools, and the pane shows it live. A subagent gets a task of its own, or takes an existing one when its description starts with `#3 `, and the task completes when the subagent reports back.

Each running subagent has a row under the prompt with its task, folder (`repo:worktree` in a worktree), model and effort, context share, calls, cost, time and current call. A narrow terminal leaves out the cost first, then the calls.

### Handoff cards

A handoff card is a markdown file in your repo's `handoff/` folder that holds work for a later session. Ask for one in your own words:

- "Save the rest of this as a handoff card."
- "Open the order totals card." Its unchecked `- [ ]` steps become tasks, and finishing a task checks its box in the file.
- "Close that card." It moves to `handoff/closed/`; nothing is deleted.

A new session is told which cards exist, and the pane lists them. From a git worktree you see the main checkout's cards, and in another repo's worktree also those of the repo you started in. To keep cards out of `git status`, add `/handoff/` to `.gitignore`.

### Commands and options

| Command | Effect |
| :-- | :-- |
| `/pane` | Opens or closes the pane. |
| Ctrl+Q | Opens the pane or moves the keyboard into it; pressed inside the pane, closes it. |
| `/pane tasks` | Hides or shows the tasks in the terminal's pane. |
| `/pane agents` | Switches the subagent rows between this mod's and Claude Code's own. |

| Option | Default | Effect |
| :-- | :-- | :-- |
| `open_on_start` | on | Opens the pane when an interactive session starts. |
| `hold_on_exit` | off | With uncommitted changes and no card written or closed in the conversation, holds the first `/clear`, `/resume`, `/branch` or `/exit` with a reminder. Entering it again goes through. |

### Good to know

- Card writes do not ask for permission, in plan mode too, because a mod's tool cannot open a permission dialog. To block them, add a deny rule for `mcp__manage-pane__card`.
- Models that still ship the built-in task tools see two sets of them; [docs/manage-pane.md](docs/manage-pane.md#what-it-touches) says how to avoid that.
- The `handoff` plugin is now part of `manage-pane`. If you still have it, uninstall it.

Details: [docs/manage-pane.md](docs/manage-pane.md).

## Options and updates

Set a plugin's options in `/plugin`. To update:

```bash
claude plugin marketplace update jackok-mods
claude plugin update state@jackok-mods
claude plugin update manage-pane@jackok-mods
```

What changed in each version is in the [CHANGELOG](CHANGELOG.md).

The default install follows `main`, which may need a newer Claude Code than yours. To stay on a version checked with your Claude Code, pin the marketplace to the newest `cc-v<version>` tag that is not above it:

```bash
claude plugin marketplace add dhy02014/jackok-mods#cc-v2.1.358
```

The tag's message lists the plugin versions in it. The `stable` branch follows the latest checked release, and each plugin version has its own tag, such as `manage-pane--v3.4.0`.

## Limits

- The mods' own text is always English. Task subjects and card text follow Claude Code's `language` setting.
- In a non-interactive session (`claude -p`) nothing is drawn; the task and card tools still work.
- Where an organization manages Claude Code, some hooks do not run in a plugin you install yourself: `state` loses its compaction and model-switch toasts, and the pane's Handoff section does not refresh when the directory changes.

## Development

```bash
claude plugin validate <plugin>
bash scripts/test-summary.sh <plugin>
```

`bash docs/demo/record.sh` retakes the screenshots; it needs [vhs](https://github.com/charmbracelet/vhs), ffmpeg, uv and a logged-in `claude`, and uses some of your plan. Bump `version` in a plugin's `plugin.json` on every release: with an unchanged version, users stay on the old copy.

## License

MIT. See [LICENSE](LICENSE).
