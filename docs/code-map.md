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
| `RECENT_KEPT` | manage-pane/hooks/agents.tsx:10 | — | agent history retention limit |
| `short` | manage-pane/hooks/agents.tsx:13 | — | string truncation with ellipsis |
| `tilde` | manage-pane/hooks/agents.tsx:16 | — | home-directory path shortener |
| `targetOf` | manage-pane/hooks/agents.tsx:19 | — | agent target extraction |
| `runOf` | manage-pane/hooks/agents.tsx:30 | — | owner run record builder |
| `restart` | manage-pane/hooks/agents.tsx:38 | — | agent restart state transition |
| `frontmatterIn` | manage-pane/hooks/agents.tsx:44 | — | agent frontmatter key reader |
| `ended` | manage-pane/hooks/agents.tsx:50 | — | ended agent run transition |
| `keepLast` | manage-pane/hooks/agents.tsx:52 | — | agent map retention trimmer |
| `touch` | manage-pane/hooks/agents.tsx:54 | — | agent map single-entry updater |
| `taskMarkOf` | manage-pane/hooks/agents.tsx:62 | README.md § manage-pane | task id marker parser |
| `busyOwner` | manage-pane/hooks/agents.tsx:68 | README.md § manage-pane | busy task owner lookup |
| `agentTask` | manage-pane/hooks/agents.tsx:72 | — | agent-to-task lookup |
| `isLiveRun` | manage-pane/hooks/agents.tsx:79 | — | agent run liveness check |
| `tasksDone` | manage-pane/hooks/agents.tsx:85 | — | agent completed-tasks check |
| `newAgent` | manage-pane/hooks/agents.tsx:98 | — | new agent record builder |
| `dirLabel` | manage-pane/hooks/agentsTree.tsx:64 | — | directory label formatter |
| `agentBlock` | manage-pane/hooks/agentsTree.tsx:82 | — | agent row render block |
| `ownerTree` | manage-pane/hooks/agentsTree.tsx:117 | — | owner agent tree render |
| `liveOwners` | manage-pane/hooks/agentsTree.tsx:143 | — | live task owner selector |
| `taskAgentsTree` | manage-pane/hooks/agentsTree.tsx:151 | — | task-linked agents tree render |
| `otherAgentsTree` | manage-pane/hooks/agentsTree.tsx:181 | README.md § manage-pane | unlinked agents tree render |
| `flag` | manage-pane/hooks/input.ts:9 | — | boolean input coercer |
| `idOf` | manage-pane/hooks/input.ts:13 | — | task id normaliser |
| `isToggleKey` | manage-pane/hooks/input.ts:17 | README.md § manage-pane | toggle key matcher |
| `newTask` | manage-pane/hooks/input.ts:23 | — | new task record builder |
| `patchOf` | manage-pane/hooks/input.ts:33 | — | task patch builder from input |
| `NewItem` | manage-pane/hooks/input.ts:42 | — | new task item type |
| `createItems` | manage-pane/hooks/input.ts:46 | — | task_create input validator |
| `updatePatches` | manage-pane/hooks/input.ts:64 | — | task_update input validator |
| `resolveOwners` | manage-pane/hooks/input.ts:81 | — | owner id prefix resolver |
| `stopTarget` | manage-pane/hooks/input.ts:97 | — | TaskStop target extraction |
| `Loads` | manage-pane/hooks/instructions.tsx:17 | — | instruction load map type |
| `Scan` | manage-pane/hooks/instructions.tsx:18 | — | instruction load scan type |
| `LastScan` | manage-pane/hooks/instructions.tsx:19 | — | last instruction scan type |
| `bankIfShrunk` | manage-pane/hooks/instructions.tsx:23 | — | instruction load carry-over rule |
| `utf8Bytes` | manage-pane/hooks/instructions.tsx:32 | — | UTF-8 byte counter |
| `contentsIn` | manage-pane/hooks/instructions.tsx:46 | — | instruction file contents extractor |
| `diskBody` | manage-pane/hooks/instructions.tsx:60 | — | instruction file body normaliser |
| `lineCount` | manage-pane/hooks/instructions.tsx:67 | — | instruction line counter |
| `scanLoads` | manage-pane/hooks/instructions.tsx:76 | README.md § manage-pane | instruction load scanner |
| `mergeLoads` | manage-pane/hooks/instructions.tsx:103 | — | instruction load merger |
| `LoadGroup` | manage-pane/hooks/instructions.tsx:117 | — | instruction load group type |
| `groupLoads` | manage-pane/hooks/instructions.tsx:132 | — | instruction load grouper |
| `shortRel` | manage-pane/hooks/instructions.tsx:147 | — | relative path shortener |
| `formatBytes` | manage-pane/hooks/instructions.tsx:153 | — | byte size formatter |
| `loadsTotal` | manage-pane/hooks/instructions.tsx:157 | — | instruction size and line totals |
| `instructionsTree` | manage-pane/hooks/instructions.tsx:169 | README.md § manage-pane | instructions tree render |
| `RegionId` | manage-pane/hooks/pane.tsx:12 | README.md § manage-pane | pane section id type |
| `paneTree` | manage-pane/hooks/pane.tsx:16 | — | pane tree render |
| `sectionTitle` | manage-pane/hooks/pane.tsx:38 | — | section title formatter |
| `totalsLabel` | manage-pane/hooks/pane.tsx:41 | README.md § manage-pane | Prompt rule totals formatter |
| `HEADER_ROWS` | manage-pane/hooks/pane.tsx:49 | — | pane header row count |
| `treeRows` | manage-pane/hooks/pane.tsx:68 | — | tree row counter |
| `sliceRows` | manage-pane/hooks/pane.tsx:87 | — | tree row window slicer |
| `rowOfKey` | manage-pane/hooks/pane.tsx:111 | — | row position lookup by key |
| `clampOffset` | manage-pane/hooks/pane.tsx:125 | — | scroll offset clamp |
| `revealOffset` | manage-pane/hooks/pane.tsx:129 | — | scroll offset reveal calculator |
| `windowed` | manage-pane/hooks/pane.tsx:134 | — | windowed view wrapper |
| `sectionRows` | manage-pane/hooks/pane.tsx:147 | README.md § manage-pane | pane section height split |
| `rowsBelow` | manage-pane/hooks/pane.tsx:171 | — | rows below viewport counter |
| `ruleLabel` | manage-pane/hooks/pane.tsx:177 | — | scroll rule label formatter |
| `ruleParts` | manage-pane/hooks/pane.tsx:180 | — | scroll rule parts builder |
| `sectionRule` | manage-pane/hooks/pane.tsx:208 | — | section rule render |
| `ScrollTop` | manage-pane/hooks/pane.tsx:228 | — | pane scroll offsets type |
| `RegionWindow` | manage-pane/hooks/pane.tsx:232 | — | drawn section window type |
| `ShownWindow` | manage-pane/hooks/pane.tsx:235 | — | drawn pane windows type |
| `regionAt` | manage-pane/hooks/pane.tsx:239 | README.md § manage-pane | scroll target section picker |
| `paneView` | manage-pane/hooks/pane.tsx:249 | README.md § manage-pane | pane render composition |
| `scrolledTop` | manage-pane/hooks/pane.tsx:328 | — | scroll offset update after a tick |
| `isWindowsPath` | manage-pane/hooks/platform.ts:6 | — | Windows path detector |
| `slashed` | manage-pane/hooks/platform.ts:10 | — | path separator normaliser |
| `HOOK_LIMIT_MS` | manage-pane/hooks/queue.ts:5 | README.md § manage-pane | hook time limit constant |
| `QUEUE_MARGIN_MS` | manage-pane/hooks/queue.ts:6 | — | queue time margin constant |
| `QUEUED_TOO_LONG` | manage-pane/hooks/queue.ts:8 | README.md § manage-pane | queued call timeout message |
| `isOutOfTime` | manage-pane/hooks/queue.ts:13 | README.md § manage-pane | time budget exhaustion check |
| `failureText` | manage-pane/hooks/queue.ts:18 | — | tool failure text builder |
| `failedOrQueued` | manage-pane/hooks/queue.ts:27 | — | task hook error handler |
| `taskBody` | manage-pane/hooks/queue.ts:33 | — | queued task call body wrapper |
| `register` | manage-pane/hooks/register.tsx:508 | README.md § manage-pane | hook registration entry point |
| `SelectMove` | manage-pane/hooks/select.tsx:9 | — | selection move type |
| `selectMoveOf` | manage-pane/hooks/select.tsx:15 | — | key to selection move mapper |
| `visibleIds` | manage-pane/hooks/select.tsx:25 | — | visible task id lister |
| `stepSelection` | manage-pane/hooks/select.tsx:30 | README.md § manage-pane | selection step calculator |
| `planKey` | manage-pane/hooks/select.tsx:39 | README.md § manage-pane | key press selection planner |
| `wrapCells` | manage-pane/hooks/select.tsx:48 | — | text wrapping helper |
| `INDENT` | manage-pane/hooks/select.tsx:73 | — | indent string constant |
| `selectedBlock` | manage-pane/hooks/select.tsx:77 | README.md § manage-pane | selected task block render |
| `STORE_PREFIX` | manage-pane/hooks/store.ts:7 | — | store key prefix for session lists |
| `BOARDS_KEPT` | manage-pane/hooks/store.ts:11 | — | stored session list retention limit |
| `Stored` | manage-pane/hooks/store.ts:14 | — | stored session list type |
| `decimals` | manage-pane/hooks/store.ts:16 | — | decimal id list parser |
| `asStored` | manage-pane/hooks/store.ts:18 | — | stored session list parser |
| `merged` | manage-pane/hooks/store.ts:33 | — | board merge with stored copy |
| `Write` | manage-pane/hooks/store.ts:43 | — | board write change set type |
| `MERGE_TRIES` | manage-pane/hooks/store.ts:47 | — | versioned write retry limit |
| `stamped` | manage-pane/hooks/store.ts:49 | — | stored session list builder |
| `EN` | manage-pane/hooks/strings.ts:5 | — | English string table |
| `Strings` | manage-pane/hooks/strings.ts:27 | — | string table type |
| `cells` | manage-pane/hooks/strings.ts:49 | — | display cell width helper |
| `tailFit` | manage-pane/hooks/strings.ts:56 | — | tail-fit text truncation helper |
| `EMPTY` | manage-pane/hooks/tasks.tsx:11 | — | empty task board constant |
| `MARK` | manage-pane/hooks/tasks.tsx:13 | — | task status marker map |
| `asStatus` | manage-pane/hooks/tasks.tsx:16 | — | task status parser |
| `str` | manage-pane/hooks/tasks.tsx:19 | — | non-empty string parser |
| `strings` | manage-pane/hooks/tasks.tsx:21 | — | string array parser |
| `own` | manage-pane/hooks/tasks.tsx:25 | — | session-owned board filter |
| `asTask` | manage-pane/hooks/tasks.tsx:41 | — | raw task record parser |
| `Patch` | manage-pane/hooks/tasks.tsx:61 | — | task patch type |
| `Applied` | manage-pane/hooks/tasks.tsx:73 | — | single patch result type |
| `applyPatch` | manage-pane/hooks/tasks.tsx:77 | — | single task patch applier |
| `AppliedMany` | manage-pane/hooks/tasks.tsx:129 | — | multi patch result type |
| `applyPatches` | manage-pane/hooks/tasks.tsx:134 | — | multi task patch applier |
| `listText` | manage-pane/hooks/tasks.tsx:152 | — | task list text formatter |
| `Draw` | manage-pane/hooks/tasks.tsx:168 | — | render primitives type |
| `taskKey` | manage-pane/hooks/tasks.tsx:171 | — | task render key builder |
| `doneFilter` | manage-pane/hooks/tasks.tsx:175 | — | completed task filter |
| `tasksTree` | manage-pane/hooks/tasks.tsx:192 | — | task list tree render |
| `summary` | manage-pane/hooks/toolrow.tsx:32 | — | tool call summary builder |
| `createLines` | manage-pane/hooks/toolrow.tsx:47 | README.md § manage-pane | created task lines formatter |
| `updateLines` | manage-pane/hooks/toolrow.tsx:51 | — | updated task lines formatter |
| `updatedLines` | manage-pane/hooks/toolrow.tsx:56 | — | updated task row lines builder |
| `updatedText` | manage-pane/hooks/toolrow.tsx:66 | — | task_update result text |
| `withText` | manage-pane/hooks/toolrow.tsx:75 | — | tool output text attacher |
| `createdLines` | manage-pane/hooks/toolrow.tsx:94 | — | created lines output parser |
| `askLine` | manage-pane/hooks/toolrow.tsx:106 | — | task line above a permission prompt |
| `toolsFor` | manage-pane/hooks/tools.ts:25 | README.md § manage-pane | task tool list selector |
| `TOOLS` | manage-pane/hooks/tools.ts:38 | README.md § manage-pane | task tool definitions |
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
| `USAGE_URL` | state/hooks/usage.ts:5 | README.md § state | usage endpoint URL constant |
| `USAGE_HEADERS` | state/hooks/usage.ts:7 | — | request headers for the usage endpoint |
| `parseWeekly` | state/hooks/usage.ts:24 | README.md § state | parses the weekly usage response |
| `fetchWeekly` | state/hooks/usage.ts:40 | README.md § state | fetches per-model weekly limits from the usage endpoint |
| `register` | state/hooks/register.tsx:334 | README.md § state | hook registration entry point |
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
| `DIR` | handoff/hooks/cards.tsx:9 | — | handoff card directory name |
| `CLOSED_DIR` | handoff/hooks/cards.tsx:10 | — | closed handoff card directory name |
| `STALE_DAYS` | handoff/hooks/cards.tsx:11 | — | staleness threshold in days |
| `BAND_MAX` | handoff/hooks/cards.tsx:12 | — | maximum cards shown in band |
| `BAND_WINDOW` | handoff/hooks/cards.tsx:14 | — | visible window size of band list |
| `MARK` | handoff/hooks/cards.tsx:17 | — | status marker glyph map |
| `CLOSED_MARK` | handoff/hooks/cards.tsx:18 | — | closed-card marker glyph |
| `windowStart` | handoff/hooks/cards.tsx:21 | — | clamps band scroll offset |
| `TITLE_CELLS` | handoff/hooks/spec.ts:8 | README.md § handoff | title width budget |
| `NEXT_CELLS` | handoff/hooks/spec.ts:9 | README.md § handoff | next-step width budget |
| `tooWide` | handoff/hooks/spec.ts:12 | README.md § handoff | checks a title or next field against its width budget |
| `TOOLS` | handoff/hooks/spec.ts:21 | README.md § handoff | tool definitions table |
| `toolsFor` | handoff/hooks/spec.ts:62 | README.md § handoff | selects tool definitions for a language |
| `str` | handoff/hooks/cards.tsx:23 | — | trims unknown input to a non-empty string |
| `asStatus` | handoff/hooks/cards.tsx:25 | — | narrows unknown value to a card status |
| `oneLine` | handoff/hooks/cards.tsx:28 | — | collapses text to a single line |
| `expandHome` | handoff/hooks/cards.tsx:34 | — | expands home-relative path |
| `tildify` | handoff/hooks/cards.tsx:37 | — | shortens home path to tilde form |
| `isAbsolute` | handoff/hooks/cards.tsx:42 | — | tests whether path is absolute |
| `rootOf` | handoff/hooks/cards.tsx:49 | — | extracts project root from command output |
| `isNoProject` | handoff/hooks/cards.tsx:63 | README.md § handoff | tests whether root is home or filesystem root |
| `docPlan` | handoff/hooks/cards.tsx:73 | README.md § handoff | plans where a handoff document is written |
| `freeName` | handoff/hooks/cards.tsx:99 | README.md § handoff | picks a file name not already taken |
| `parseCard` | handoff/hooks/cards.tsx:126 | — | parses a handoff card from file text |
| `cardText` | handoff/hooks/cards.tsx:164 | — | serializes a handoff card to text |
| `slugify` | handoff/hooks/cards.tsx:179 | README.md § handoff | turns a title into a file slug |
| `isSlug` | handoff/hooks/cards.tsx:187 | — | tests a string is a valid slug |
| `slugOf` | handoff/hooks/cards.tsx:189 | — | derives slug from card file name |
| `findCard` | handoff/hooks/cards.tsx:192 | — | finds a card by key |
| `freshFile` | handoff/hooks/cards.tsx:197 | — | builds a new card file name |
| `withDocLine` | handoff/hooks/cards.tsx:208 | — | inserts or replaces the document line in card text |
| `today` | handoff/hooks/cards.tsx:220 | — | formats the current date |
| `cardAge` | handoff/hooks/cards.tsx:241 | — | computes card age in days |
| `isStale` | handoff/hooks/cards.tsx:243 | — | tests whether a card is stale |
| `ordered` | handoff/hooks/cards.tsx:246 | — | orders cards for display |
| `cardPath` | handoff/hooks/cards.tsx:254 | — | joins directory and card file name |
| `shownDir` | handoff/hooks/cards.tsx:257 | — | card folder path, ~-prefixed under home |
| `absDir` | handoff/hooks/cards.tsx:263 | — | absolute card folder path for tool results |
| `isPath` | handoff/hooks/cards.tsx:266 | — | tests a doc field is a ~-prefixed or absolute path |
| `contextText` | handoff/hooks/cards.tsx:276 | README.md § handoff | renders cards as context text |
| `listText` | handoff/hooks/cards.tsx:286 | — | renders the card list text |
| `register` | handoff/hooks/register.tsx:173 | README.md § handoff | registers hook handlers with the host |
| `homeOf` | handoff/hooks/workspace.ts:11 | — | reads the home folder from HOME or USERPROFILE |
| `RUN_LIMIT` | handoff/hooks/workspace.ts:17 | — | time limit for one git run |
| `where` | handoff/hooks/workspace.ts:25 | README.md § handoff | resolves the workspace root from git or the session directory |
| `GIT_SLOW` | handoff/hooks/workspace.ts:47 | — | deny text when git timed out |
| `LIST_SLOW` | handoff/hooks/workspace.ts:48 | — | list's deny text when git timed out |
| `baseName` | handoff/hooks/workspace.ts:49 | — | last path segment |
| `loadAll` | handoff/hooks/workspace.ts:54 | — | reads every card in the workspace card folder |
| `reread` | handoff/hooks/workspace.ts:72 | — | reads one card again with its file version |
| `exists` | handoff/hooks/workspace.ts:79 | — | tests a path exists, false on error |
| `dirtyCount` | handoff/hooks/workspace.ts:85 | README.md § handoff | counts uncommitted changes outside the card folder |
| `unignoredNote` | handoff/hooks/workspace.ts:94 | README.md § handoff | note for a card folder git does not ignore |
| `moveInto` | handoff/hooks/closing.ts:20 | README.md § handoff | moves a file into a folder under a free name, never overwriting |
| `retireDoc` | handoff/hooks/closing.ts:39 | README.md § handoff | moves a closed card's doc into the closed folder |
| `HOOK_LIMIT_MS` | handoff/hooks/queue.ts:9 | — | hook time limit when the engine gives no budget |
| `QUEUE_MARGIN_MS` | handoff/hooks/queue.ts:10 | — | margin kept before the hook limit |
| `QUEUED` | handoff/hooks/queue.ts:11 | — | deny text for a card call that waited too long |
| `setInteractive` | handoff/hooks/queue.ts:17 | — | sets whether the session is interactive |
| `interactive` | handoff/hooks/queue.ts:22 | — | reads whether the session is interactive |
| `serially` | handoff/hooks/queue.ts:30 | — | runs card calls one at a time with a time bound |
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
