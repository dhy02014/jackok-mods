# jackok-mods code map

Symbol → file → owning doc section index for `manage-pane/hooks`, `state/hooks` and `handoff/hooks`.

## What this map does and does not do

**Search is what finds code** — `rg -n '<symbol>' <mod>/hooks`. This map does not replace it. Putting a central index ahead of search means a stale row points at the wrong line with no error.

**The map answers the one question search cannot: which document section owns this symbol.**

1. Search for the symbol.
2. Read only the range around the hit (`offset`/`limit`).
3. Grep this map for the owning doc section — the document your change must keep true.

A symbol missing here is not a reason to stop searching. Non-exported helpers, the `on()` hooks inside `register`, `types/` declarations and `tests/` are outside the map by design. A missing **exported** symbol means the map is stale: add its row in the same change. Enforcement is `scripts/check-code-map.sh`, run by whoever changes a `hooks/` file, once per mod, before committing (no CI runs it):

`bash scripts/check-code-map.sh --map docs/code-map.md --src <mod>/hooks --lang ts`

**This map carries no reasoning.** Why a thing is built this way lives in the file's own comments and in git history. An unresolved item gets one line here naming it, never the account itself.

**A row is one line of coordinates — symbol, file, owning doc.** Behaviour, flow, values and dates belong in the file. Read the named file before editing; the row says where, never what.

## Reading a row

- **The grep anchor is the symbol name.** The `path:line` in `file` is advisory and drifts. A name exported by more than one mod (`cells`, `slashed`, `Draw`, …) has one row per file: match the row's path to the mod you are in.
- The owning doc section is exactly one per row. `—` means no *document* covers this symbol — not that it is undocumented. Where the non-derivable facts sit in that file's own comments, they are already home; read the file. A `—` earns a document only when the fact spans files.

| symbol | file | owning doc section | role |
|---|---|---|---|
| `RECENT_KEPT` | manage-pane/hooks/agents.tsx:12 | — | agent history retention limit |
| `tilde` | manage-pane/hooks/agents.tsx:18 | — | home-directory path shortener |
| `targetOf` | manage-pane/hooks/agents.tsx:21 | — | agent target extraction |
| `runOf` | manage-pane/hooks/agents.tsx:73 | — | owner run record builder |
| `restart` | manage-pane/hooks/agents.tsx:92 | — | agent restart state transition |
| `frontmatterIn` | manage-pane/hooks/agents.tsx:98 | — | agent frontmatter key reader |
| `dirLabel` | manage-pane/hooks/agents.tsx:105 | — | directory label formatter |
| `keepLast` | manage-pane/hooks/agents.tsx:121 | — | agent map retention trimmer |
| `touch` | manage-pane/hooks/agents.tsx:123 | — | agent map single-entry updater |
| `agentBlock` | manage-pane/hooks/agents.tsx:130 | — | agent row render block |
| `ownerTree` | manage-pane/hooks/agents.tsx:165 | — | owner agent tree render |
| `liveOwners` | manage-pane/hooks/agents.tsx:191 | — | live task owner selector |
| `taskAgentsTree` | manage-pane/hooks/agents.tsx:199 | — | task-linked agents tree render |
| `otherAgentsTree` | manage-pane/hooks/agents.tsx:229 | README.md § manage-pane | unlinked agents tree render |
| `taskMarkOf` | manage-pane/hooks/agents.tsx:272 | README.md § manage-pane | task id marker parser |
| `busyOwner` | manage-pane/hooks/agents.tsx:278 | README.md § manage-pane | busy task owner lookup |
| `agentTask` | manage-pane/hooks/agents.tsx:282 | — | agent-to-task lookup |
| `isLiveRun` | manage-pane/hooks/agents.tsx:289 | — | agent run liveness check |
| `tasksDone` | manage-pane/hooks/agents.tsx:295 | — | agent completed-tasks check |
| `newAgent` | manage-pane/hooks/agents.tsx:308 | — | new agent record builder |
| `flag` | manage-pane/hooks/input.ts:9 | — | boolean input coercer |
| `idOf` | manage-pane/hooks/input.ts:13 | — | task id normaliser |
| `isToggleKey` | manage-pane/hooks/input.ts:17 | README.md § manage-pane | toggle key matcher |
| `newTask` | manage-pane/hooks/input.ts:23 | — | new task record builder |
| `patchOf` | manage-pane/hooks/input.ts:33 | — | task patch builder from input |
| `Loads` | manage-pane/hooks/instructions.tsx:17 | — | instruction load map type |
| `Scan` | manage-pane/hooks/instructions.tsx:18 | — | instruction load scan type |
| `LastScan` | manage-pane/hooks/instructions.tsx:19 | — | last instruction scan type |
| `bankIfShrunk` | manage-pane/hooks/instructions.tsx:23 | — | instruction load carry-over rule |
| `utf8Bytes` | manage-pane/hooks/instructions.tsx:32 | — | UTF-8 byte counter |
| `contentsIn` | manage-pane/hooks/instructions.tsx:46 | — | instruction file contents extractor |
| `diskBody` | manage-pane/hooks/instructions.tsx:60 | — | instruction file body normaliser |
| `scanLoads` | manage-pane/hooks/instructions.tsx:74 | README.md § manage-pane | instruction load scanner |
| `mergeLoads` | manage-pane/hooks/instructions.tsx:99 | — | instruction load merger |
| `LoadGroup` | manage-pane/hooks/instructions.tsx:112 | — | instruction load group type |
| `groupLoads` | manage-pane/hooks/instructions.tsx:127 | — | instruction load grouper |
| `shortRel` | manage-pane/hooks/instructions.tsx:142 | — | relative path shortener |
| `formatBytes` | manage-pane/hooks/instructions.tsx:148 | — | byte size formatter |
| `instructionsTree` | manage-pane/hooks/instructions.tsx:155 | README.md § manage-pane | instructions tree render |
| `TABS` | manage-pane/hooks/pane.tsx:6 | — | pane tab list |
| `PaneTab` | manage-pane/hooks/pane.tsx:8 | — | pane tab type |
| `tabHotkey` | manage-pane/hooks/pane.tsx:11 | — | tab hotkey mapper |
| `tabLabel` | manage-pane/hooks/pane.tsx:13 | — | tab label formatter |
| `paneTree` | manage-pane/hooks/pane.tsx:20 | — | pane tree render |
| `HEADER_ROWS` | manage-pane/hooks/pane.tsx:58 | — | pane header row count |
| `treeRows` | manage-pane/hooks/pane.tsx:77 | — | tree row counter |
| `sliceRows` | manage-pane/hooks/pane.tsx:96 | — | tree row window slicer |
| `rowOfKey` | manage-pane/hooks/pane.tsx:120 | — | row position lookup by key |
| `clampOffset` | manage-pane/hooks/pane.tsx:134 | — | scroll offset clamp |
| `revealOffset` | manage-pane/hooks/pane.tsx:138 | — | scroll offset reveal calculator |
| `windowed` | manage-pane/hooks/pane.tsx:143 | — | windowed view wrapper |
| `rowsBelow` | manage-pane/hooks/pane.tsx:154 | — | rows below viewport counter |
| `ruleLabel` | manage-pane/hooks/pane.tsx:160 | — | scroll rule label formatter |
| `ruleParts` | manage-pane/hooks/pane.tsx:163 | — | scroll rule parts builder |
| `HOOK_LIMIT_MS` | manage-pane/hooks/pane.tsx:191 | README.md § manage-pane | hook time limit constant |
| `QUEUE_MARGIN_MS` | manage-pane/hooks/pane.tsx:192 | — | queue time margin constant |
| `QUEUED_TOO_LONG` | manage-pane/hooks/pane.tsx:194 | README.md § manage-pane | queued call timeout message |
| `isOutOfTime` | manage-pane/hooks/pane.tsx:199 | README.md § manage-pane | time budget exhaustion check |
| `failureText` | manage-pane/hooks/pane.tsx:204 | — | tool failure text builder |
| `isWindowsPath` | manage-pane/hooks/platform.ts:6 | — | Windows path detector |
| `slashed` | manage-pane/hooks/platform.ts:10 | — | path separator normaliser |
| `register` | manage-pane/hooks/register.tsx:592 | README.md § manage-pane | hook registration entry point |
| `SelectMove` | manage-pane/hooks/select.tsx:9 | — | selection move type |
| `selectMoveOf` | manage-pane/hooks/select.tsx:15 | — | key to selection move mapper |
| `visibleIds` | manage-pane/hooks/select.tsx:25 | — | visible task id lister |
| `stepSelection` | manage-pane/hooks/select.tsx:30 | README.md § manage-pane | selection step calculator |
| `planKey` | manage-pane/hooks/select.tsx:39 | README.md § manage-pane | key press selection planner |
| `wrapCells` | manage-pane/hooks/select.tsx:48 | — | text wrapping helper |
| `INDENT` | manage-pane/hooks/select.tsx:73 | — | indent string constant |
| `selectedBlock` | manage-pane/hooks/select.tsx:77 | README.md § manage-pane | selected task block render |
| `EN` | manage-pane/hooks/strings.ts:5 | — | English string table |
| `Strings` | manage-pane/hooks/strings.ts:28 | — | string table type |
| `cells` | manage-pane/hooks/strings.ts:50 | — | display cell width helper |
| `tailFit` | manage-pane/hooks/strings.ts:57 | — | tail-fit text truncation helper |
| `EMPTY` | manage-pane/hooks/tasks.tsx:11 | — | empty task board constant |
| `MARK` | manage-pane/hooks/tasks.tsx:13 | — | task status marker map |
| `toolsFor` | manage-pane/hooks/tasks.tsx:37 | README.md § manage-pane | task tool list selector |
| `TOOLS` | manage-pane/hooks/tasks.tsx:50 | README.md § manage-pane | task tool definitions |
| `asStatus` | manage-pane/hooks/tasks.tsx:93 | — | task status parser |
| `str` | manage-pane/hooks/tasks.tsx:96 | — | non-empty string parser |
| `strings` | manage-pane/hooks/tasks.tsx:98 | — | string array parser |
| `own` | manage-pane/hooks/tasks.tsx:102 | — | session-owned board filter |
| `asTask` | manage-pane/hooks/tasks.tsx:118 | — | raw task record parser |
| `Patch` | manage-pane/hooks/tasks.tsx:138 | — | task patch type |
| `Applied` | manage-pane/hooks/tasks.tsx:150 | — | single patch result type |
| `applyPatch` | manage-pane/hooks/tasks.tsx:154 | — | single task patch applier |
| `AppliedMany` | manage-pane/hooks/tasks.tsx:206 | — | multi patch result type |
| `applyPatches` | manage-pane/hooks/tasks.tsx:211 | — | multi task patch applier |
| `listText` | manage-pane/hooks/tasks.tsx:229 | — | task list text formatter |
| `Draw` | manage-pane/hooks/tasks.tsx:245 | — | render primitives type |
| `taskKey` | manage-pane/hooks/tasks.tsx:248 | — | task render key builder |
| `doneFilter` | manage-pane/hooks/tasks.tsx:252 | — | completed task filter |
| `tasksTree` | manage-pane/hooks/tasks.tsx:269 | — | task list tree render |
| `summary` | manage-pane/hooks/toolrow.tsx:29 | — | tool call summary builder |
| `createLines` | manage-pane/hooks/toolrow.tsx:44 | README.md § manage-pane | created task lines formatter |
| `updateLines` | manage-pane/hooks/toolrow.tsx:48 | — | updated task lines formatter |
| `withText` | manage-pane/hooks/toolrow.tsx:57 | — | tool output text attacher |
| `createdLines` | manage-pane/hooks/toolrow.tsx:76 | — | created lines output parser |
| `Draw` | state/hooks/band.tsx:13 | — | render-surface subset type for the band |
| `kTokens` | state/hooks/band.tsx:31 | — | token count label |
| `short` | state/hooks/band.tsx:38 | — | string truncation with ellipsis |
| `formatReset` | state/hooks/band.tsx:53 | — | rate-limit reset time label |
| `BandInput` | state/hooks/band.tsx:79 | — | input shape for the band renderer |
| `bandTree` | state/hooks/band.tsx:120 | README.md § state | builds the band element tree |
| `t` | state/hooks/strings.ts:3 | — | UI string table |
| `BandLabels` | state/hooks/strings.ts:43 | — | type of the band section of the string table |
| `modelLabel` | state/hooks/format.ts:29 | — | display label for a model id |
| `displayModel` | state/hooks/format.ts:36 | — | display name for a model id |
| `seconds` | state/hooks/format.ts:43 | — | milliseconds formatted as seconds |
| `clockTime` | state/hooks/format.ts:46 | — | clock time formatting |
| `USAGE_URL` | state/hooks/usage.ts:3 | README.md § state | usage endpoint URL constant |
| `USAGE_HEADERS` | state/hooks/usage.ts:5 | — | request headers for the usage endpoint |
| `parseWeekly` | state/hooks/usage.ts:22 | README.md § state | parses the weekly usage response |
| `register` | state/hooks/register.tsx:355 | README.md § state | hook registration entry point |
| `GAP` | state/hooks/gitrow.tsx:13 | — | git row gap width constant |
| `BreakdownForm` | state/hooks/gitrow.tsx:18 | — | git status breakdown format union type |
| `BREAKDOWN_FORMS` | state/hooks/gitrow.tsx:19 | — | list of git breakdown formats |
| `GitParts` | state/hooks/gitrow.tsx:21 | — | git branch and status parts type |
| `gitParts` | state/hooks/gitrow.tsx:32 | README.md § state | splits git state into display parts |
| `cutBranch` | state/hooks/gitrow.tsx:44 | README.md § state | truncates the git branch name to width |
| `statusText` | state/hooks/gitrow.tsx:67 | README.md § state | git status text for a breakdown format |
| `statusCells` | state/hooks/gitrow.tsx:73 | — | git status text as cell widths |
| `gitStatus` | state/hooks/gitrow.tsx:76 | README.md § state | renders the git status row |
| `slashed` | state/hooks/platform.ts:6 | — | normalizes path separators to forward slashes |
| `isUnder` | state/hooks/platform.ts:12 | — | tests whether a path lies under a root |
| `cells` | state/hooks/fit.ts:27 | — | terminal cell width of a string |
| `truncateEnd` | state/hooks/fit.ts:36 | — | truncates a string at its end to fit a width |
| `truncateStart` | state/hooks/fit.ts:51 | — | truncates a string at its start to fit a width |
| `Part` | state/hooks/fit.ts:67 | — | weighted width part type |
| `shareWidths` | state/hooks/fit.ts:73 | — | distributes room across weighted parts |
| `MIN_PART` | state/hooks/fit.ts:99 | — | minimum part width constant |
| `fitParts` | state/hooks/fit.ts:104 | README.md § state | fits weighted parts into a room with separators |
| `targetOf` | state/hooks/derive.ts:9 | — | derives a target label from an event |
| `toLimits` | state/hooks/derive.ts:16 | — | maps rate-limit entries to HUD limits |
| `sameJson` | state/hooks/derive.ts:19 | — | structural equality by JSON comparison |
| `mergePulled` | state/hooks/derive.ts:22 | — | merges a pulled snapshot into the current one |
| `parseGitStatus` | state/hooks/derive.ts:30 | README.md § state | parses git status output into HUD git state |
| `cells` | handoff/hooks/cells.ts:22 | — | splits text into terminal cell widths |
| `headFit` | handoff/hooks/cells.ts:29 | — | fits a prefix of text into a cell budget |
| `DIR` | handoff/hooks/cards.tsx:11 | — | handoff card directory name |
| `CLOSED_DIR` | handoff/hooks/cards.tsx:12 | — | closed handoff card directory name |
| `STALE_DAYS` | handoff/hooks/cards.tsx:13 | — | staleness threshold in days |
| `BAND_MAX` | handoff/hooks/cards.tsx:14 | — | maximum cards shown in band |
| `BAND_WINDOW` | handoff/hooks/cards.tsx:16 | — | visible window size of band list |
| `MARK` | handoff/hooks/cards.tsx:19 | — | status marker glyph map |
| `CLOSED_MARK` | handoff/hooks/cards.tsx:20 | — | closed-card marker glyph |
| `windowStart` | handoff/hooks/cards.tsx:23 | — | clamps band scroll offset |
| `TITLE_CELLS` | handoff/hooks/cards.tsx:27 | README.md § handoff | title width budget |
| `NEXT_CELLS` | handoff/hooks/cards.tsx:28 | README.md § handoff | next-step width budget |
| `tooWide` | handoff/hooks/cards.tsx:31 | README.md § handoff | checks a title or next field against its width budget |
| `TOOLS` | handoff/hooks/cards.tsx:40 | README.md § handoff | tool definitions table |
| `toolsFor` | handoff/hooks/cards.tsx:81 | README.md § handoff | selects tool definitions for a language |
| `str` | handoff/hooks/cards.tsx:88 | — | trims unknown input to a non-empty string |
| `asStatus` | handoff/hooks/cards.tsx:90 | — | narrows unknown value to a card status |
| `oneLine` | handoff/hooks/cards.tsx:93 | — | collapses text to a single line |
| `expandHome` | handoff/hooks/cards.tsx:99 | — | expands home-relative path |
| `tildify` | handoff/hooks/cards.tsx:102 | — | shortens home path to tilde form |
| `isAbsolute` | handoff/hooks/cards.tsx:107 | — | tests whether path is absolute |
| `rootOf` | handoff/hooks/cards.tsx:114 | — | extracts project root from command output |
| `isNoProject` | handoff/hooks/cards.tsx:128 | README.md § handoff | tests whether root is home or filesystem root |
| `docPlan` | handoff/hooks/cards.tsx:138 | README.md § handoff | plans where a handoff document is written |
| `freeName` | handoff/hooks/cards.tsx:164 | README.md § handoff | picks a file name not already taken |
| `parseCard` | handoff/hooks/cards.tsx:191 | — | parses a handoff card from file text |
| `cardText` | handoff/hooks/cards.tsx:229 | — | serializes a handoff card to text |
| `slugify` | handoff/hooks/cards.tsx:244 | README.md § handoff | turns a title into a file slug |
| `isSlug` | handoff/hooks/cards.tsx:252 | — | tests a string is a valid slug |
| `slugOf` | handoff/hooks/cards.tsx:254 | — | derives slug from card file name |
| `findCard` | handoff/hooks/cards.tsx:257 | — | finds a card by key |
| `freshFile` | handoff/hooks/cards.tsx:262 | — | builds a new card file name |
| `withDocLine` | handoff/hooks/cards.tsx:273 | — | inserts or replaces the document line in card text |
| `today` | handoff/hooks/cards.tsx:285 | — | formats the current date |
| `cardAge` | handoff/hooks/cards.tsx:306 | — | computes card age in days |
| `isStale` | handoff/hooks/cards.tsx:308 | — | tests whether a card is stale |
| `ordered` | handoff/hooks/cards.tsx:311 | — | orders cards for display |
| `cardPath` | handoff/hooks/cards.tsx:319 | — | joins directory and card file name |
| `contextText` | handoff/hooks/cards.tsx:329 | README.md § handoff | renders cards as context text |
| `listText` | handoff/hooks/cards.tsx:339 | — | renders the card list text |
| `register` | handoff/hooks/register.tsx:369 | README.md § handoff | registers hook handlers with the host |
| `isWindowsPath` | handoff/hooks/platform.ts:5 | — | tests for Windows-style path |
| `slashed` | handoff/hooks/platform.ts:9 | — | normalizes path separators to forward slash |
| `isUnder` | handoff/hooks/platform.ts:15 | — | tests whether path lies under a root |
| `BandText` | handoff/hooks/band.tsx:10 | — | strings subset used by the band |
| `cardRow` | handoff/hooks/band.tsx:17 | — | renders one card row in the band |
| `Draw` | handoff/hooks/band.tsx:28 | — | drawing primitives subset for band rendering |
| `expandLabel` | handoff/hooks/band.tsx:37 | — | label for expand or collapse control |
| `FILTERS` | handoff/hooks/band.tsx:40 | — | band filter choices |
| `asFilter` | handoff/hooks/band.tsx:43 | — | narrows unknown value to a band filter |
| `filterLabel` | handoff/hooks/band.tsx:46 | — | label for a band filter |
| `bandTree` | handoff/hooks/band.tsx:77 | README.md § handoff | builds the band render tree |
| `cardLines` | handoff/hooks/toolrow.tsx:20 | — | lines for a card in the tool row |
| `closedLines` | handoff/hooks/toolrow.tsx:25 | README.md § handoff | lines for a closed card in the tool row |
| `listLines` | handoff/hooks/toolrow.tsx:28 | — | lines for the card list in the tool row |
| `withText` | handoff/hooks/toolrow.tsx:42 | — | attaches text to tool output |
| `t` | handoff/hooks/strings.ts:5 | — | user-facing string table |
| `Strings` | handoff/hooks/strings.ts:31 | — | type of the string table |
