# jackok-mods code map

Symbol → file → owning doc section index for `manage-pane/hooks` and `state/hooks`.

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
| `returned` | manage-pane/hooks/agents.tsx:13 | README.md § manage-pane | calls kept once one returned |
| `short` | manage-pane/hooks/agents.tsx:19 | — | string truncation with ellipsis |
| `tilde` | manage-pane/hooks/agents.tsx:22 | — | home-directory path shortener |
| `targetOf` | manage-pane/hooks/agents.tsx:25 | — | agent target extraction |
| `runOf` | manage-pane/hooks/agents.tsx:36 | — | owner run record builder |
| `restart` | manage-pane/hooks/agents.tsx:44 | — | agent restart state transition |
| `frontmatterIn` | manage-pane/hooks/agents.tsx:50 | — | agent frontmatter key reader |
| `ended` | manage-pane/hooks/agents.tsx:56 | — | ended agent run transition |
| `keepLast` | manage-pane/hooks/agents.tsx:58 | — | agent map retention trimmer |
| `touch` | manage-pane/hooks/agents.tsx:60 | — | agent map single-entry updater |
| `taskMarkOf` | manage-pane/hooks/agents.tsx:68 | README.md § manage-pane | task id marker parser |
| `busyOwner` | manage-pane/hooks/agents.tsx:74 | README.md § manage-pane | busy task owner lookup |
| `agentTask` | manage-pane/hooks/agents.tsx:78 | — | agent-to-task lookup |
| `isLiveRun` | manage-pane/hooks/agents.tsx:85 | — | agent run liveness check |
| `tasksDone` | manage-pane/hooks/agents.tsx:91 | — | agent completed-tasks check |
| `newAgent` | manage-pane/hooks/agents.tsx:104 | — | new agent record builder |
| `toolLabel` | manage-pane/hooks/agentsTree.tsx:11 | — | tool name as a row shows it |
| `modelLabel` | manage-pane/hooks/agentsTree.tsx:29 | — | model id as a row shows it |
| `elapsed` | manage-pane/hooks/agentsTree.tsx:43 | — | duration label |
| `RowAgent` | manage-pane/hooks/agentRow.tsx:12 | — | what the engine says of a row's agent |
| `RowPart` | manage-pane/hooks/agentRow.tsx:26 | — | one coloured text of a row |
| `agentColor` | manage-pane/hooks/agentRow.tsx:57 | README.md § manage-pane | colour of an agent's name |
| `costLabel` | manage-pane/hooks/agentRow.tsx:69 | README.md § manage-pane | estimated cost label |
| `callText` | manage-pane/hooks/agentRow.tsx:76 | README.md § manage-pane | an agent's current call and its clock |
| `rowWords` | manage-pane/hooks/agentRow.tsx:111 | — | a row's own words behind its task number |
| `nameCells` | manage-pane/hooks/agentRow.tsx:117 | — | width of an agent's name in its row |
| `rowParts` | manage-pane/hooks/agentRow.tsx:130 | README.md § manage-pane | a subagent row's coloured parts |
| `agentRowTree` | manage-pane/hooks/agentRow.tsx:182 | README.md § manage-pane | a subagent row's render tree |
| `nestOf` | manage-pane/hooks/agentRow.tsx:193 | — | depth and children count of an agent |
| `dirLabel` | manage-pane/hooks/agentsTree.tsx:64 | — | directory label formatter |
| `AgentUse` | manage-pane/hooks/agentsTree.tsx:74 | — | engine token count type |
| `AgentsLive` | manage-pane/hooks/agentsTree.tsx:78 | — | agents draw context type |
| `usesOf` | manage-pane/hooks/agentsTree.tsx:87 | — | engine agent list to token counts |
| `tokensLabel` | manage-pane/hooks/agentsTree.tsx:92 | README.md § manage-pane | token count and window share label |
| `agentKey` | manage-pane/hooks/agentsTree.tsx:100 | — | agent block element key |
| `agentBlock` | manage-pane/hooks/agentsTree.tsx:140 | README.md § manage-pane | agent row render block |
| `ownerTree` | manage-pane/hooks/agentsTree.tsx:233 | — | owner agent tree render |
| `liveOwners` | manage-pane/hooks/agentsTree.tsx:256 | — | live task owner selector |
| `taskAgentsTree` | manage-pane/hooks/agentsTree.tsx:264 | — | task-linked agents tree render |
| `otherRunning` | manage-pane/hooks/agentsTree.tsx:304 | README.md § manage-pane | unlinked running agent lister |
| `otherAgentsTree` | manage-pane/hooks/agentsTree.tsx:311 | README.md § manage-pane | unlinked agents tree render |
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
| `importsIn` | manage-pane/hooks/instructions.tsx:71 | — | `@path` import extractor |
| `importersOf` | manage-pane/hooks/instructions.tsx:112 | README.md § manage-pane | importer of each loaded file |
| `lineCount` | manage-pane/hooks/instructions.tsx:67 | — | instruction line counter |
| `scanLoads` | manage-pane/hooks/instructions.tsx:76 | README.md § manage-pane | instruction load scanner |
| `mergeLoads` | manage-pane/hooks/instructions.tsx:103 | — | instruction load merger |
| `LoadRow` | manage-pane/hooks/instructions.tsx:188 | — | instruction load row type |
| `LoadGroup` | manage-pane/hooks/instructions.tsx:117 | — | instruction load group type |
| `groupLoads` | manage-pane/hooks/instructions.tsx:132 | — | instruction load grouper |
| `shortRel` | manage-pane/hooks/instructions.tsx:147 | — | relative path shortener |
| `formatBytes` | manage-pane/hooks/instructions.tsx:153 | — | byte size formatter |
| `loadsTotal` | manage-pane/hooks/instructions.tsx:157 | — | instruction size and line totals |
| `LoadTag` | manage-pane/hooks/instructions.tsx:239 | — | instruction load kind type |
| `loadTag` | manage-pane/hooks/instructions.tsx:240 | README.md § manage-pane | instruction load kind by path |
| `instructionsTree` | manage-pane/hooks/instructions.tsx:170 | README.md § manage-pane | instructions tree render |
| `scanInstructions` | manage-pane/hooks/instructionScan.ts:34 | README.md § manage-pane | instruction list recount, one at a time |
| `queueScan` | manage-pane/hooks/instructionScan.ts:43 | — | instruction recount queued on the clock |
| `loadsShown` | manage-pane/hooks/instructionScan.ts:58 | — | instruction list the pane last counted |
| `resetInstructions` | manage-pane/hooks/instructionScan.ts:63 | — | instruction list reset |
| `RegionId` | manage-pane/hooks/pane.tsx:18 | README.md § manage-pane | pane section id type |
| `paneTree` | manage-pane/hooks/pane.tsx:22 | — | pane tree render |
| `sectionTitle` | manage-pane/hooks/pane.tsx:44 | — | section title formatter |
| `totalsLabel` | manage-pane/hooks/pane.tsx:47 | README.md § manage-pane | Prompt rule totals formatter |
| `HEADER_ROWS` | manage-pane/hooks/pane.tsx:55 | — | pane header row count |
| `treeRows` | manage-pane/hooks/pane.tsx:74 | — | tree row counter |
| `sliceRows` | manage-pane/hooks/pane.tsx:93 | — | tree row window slicer |
| `clampOffset` | manage-pane/hooks/pane.tsx:116 | — | scroll offset clamp |
| `windowed` | manage-pane/hooks/pane.tsx:120 | — | windowed view wrapper |
| `sectionRows` | manage-pane/hooks/pane.tsx:134 | README.md § manage-pane | pane section height split |
| `rowsBelow` | manage-pane/hooks/pane.tsx:163 | — | rows below viewport counter |
| `ruleLabel` | manage-pane/hooks/pane.tsx:169 | — | scroll rule label formatter |
| `ruleParts` | manage-pane/hooks/pane.tsx:172 | — | scroll rule parts builder |
| `sectionRule` | manage-pane/hooks/pane.tsx:200 | — | section rule render |
| `ScrollTop` | manage-pane/hooks/pane.tsx:220 | — | pane scroll offsets type |
| `RegionWindow` | manage-pane/hooks/pane.tsx:224 | — | drawn section window type |
| `ShownWindow` | manage-pane/hooks/pane.tsx:227 | — | drawn pane windows type |
| `regionAt` | manage-pane/hooks/pane.tsx:231 | README.md § manage-pane | scroll target section picker |
| `paneView` | manage-pane/hooks/pane.tsx:241 | README.md § manage-pane | pane render composition |
| `scrolledTop` | manage-pane/hooks/pane.tsx:357 | — | scroll offset update after a tick |
| `WorkingBlock` | manage-pane/hooks/working.tsx:12 | — | a task and the agents on it |
| `workingOf` | manage-pane/hooks/working.tsx:16 | README.md § manage-pane | running agents by the open task they work |
| `numberedTasks` | manage-pane/hooks/working.tsx:31 | README.md § manage-pane | tasks the agent rows already number |
| `workingCount` | manage-pane/hooks/working.tsx:34 | — | agents the Working section lists |
| `WorkingAbout` | manage-pane/hooks/working.tsx:42 | — | Working draw context type |
| `workingTree` | manage-pane/hooks/working.tsx:58 | README.md § manage-pane | Working section tree |
| `isWindowsPath` | manage-pane/hooks/platform.ts:6 | — | Windows path detector |
| `slashed` | manage-pane/hooks/platform.ts:10 | — | path separator normaliser |
| `isUnder` | manage-pane/hooks/platform.ts:16 | — | tests whether a path lies under a root |
| `HOOK_LIMIT_MS` | manage-pane/hooks/queue.ts:5 | README.md § manage-pane | hook time limit constant |
| `QUEUE_MARGIN_MS` | manage-pane/hooks/queue.ts:6 | — | queue time margin constant |
| `QUEUED_TOO_LONG` | manage-pane/hooks/queue.ts:8 | README.md § manage-pane | queued call timeout message |
| `isOutOfTime` | manage-pane/hooks/queue.ts:13 | README.md § manage-pane | time budget exhaustion check |
| `failureText` | manage-pane/hooks/queue.ts:18 | — | tool failure text builder |
| `failedOrQueued` | manage-pane/hooks/queue.ts:27 | — | task hook error handler |
| `taskBody` | manage-pane/hooks/queue.ts:33 | — | queued task call body wrapper |
| `register` | manage-pane/hooks/register.tsx:608 | README.md § manage-pane | hook registration entry point |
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
| `Strings` | manage-pane/hooks/strings.ts:53 | — | string table type |
| `cells` | manage-pane/hooks/strings.ts:77 | — | display cell width helper |
| `tailFit` | manage-pane/hooks/strings.ts:98 | — | tail-fit text truncation helper |
| `wrapCells` | manage-pane/hooks/strings.ts:113 | — | text wrapping helper |
| `EMPTY` | manage-pane/hooks/tasks.tsx:11 | — | empty task board constant |
| `MARK` | manage-pane/hooks/tasks.tsx:13 | — | task status marker map |
| `asStatus` | manage-pane/hooks/tasks.tsx:16 | — | task status parser |
| `str` | manage-pane/hooks/tasks.tsx:19 | — | non-empty string parser |
| `strings` | manage-pane/hooks/tasks.tsx:21 | — | string array parser |
| `own` | manage-pane/hooks/tasks.tsx:25 | — | session-owned board filter |
| `asTask` | manage-pane/hooks/tasks.tsx:47 | — | raw task record parser |
| `Patch` | manage-pane/hooks/tasks.tsx:69 | — | task patch type |
| `Applied` | manage-pane/hooks/tasks.tsx:81 | — | single patch result type |
| `applyPatch` | manage-pane/hooks/tasks.tsx:85 | — | single task patch applier |
| `AppliedMany` | manage-pane/hooks/tasks.tsx:137 | — | multi patch result type |
| `applyPatches` | manage-pane/hooks/tasks.tsx:142 | — | multi task patch applier |
| `listText` | manage-pane/hooks/tasks.tsx:160 | — | task list text formatter |
| `Draw` | manage-pane/hooks/tasks.tsx:176 | — | render primitives type |
| `taskKey` | manage-pane/hooks/tasks.tsx:179 | — | task render key builder |
| `doneFilter` | manage-pane/hooks/tasks.tsx:183 | — | completed task filter |
| `tasksTree` | manage-pane/hooks/tasks.tsx:249 | — | task list tree render |
| `StripItem` | manage-pane/hooks/taskStrip.tsx:14 | — | task strip item type |
| `stripParts` | manage-pane/hooks/taskStrip.tsx:20 | README.md § manage-pane | task strip fit to the row's width |
| `stripTree` | manage-pane/hooks/taskStrip.tsx:50 | README.md § manage-pane | task strip render |
| `summary` | manage-pane/hooks/toolrow.tsx:32 | — | tool call summary builder |
| `createLines` | manage-pane/hooks/toolrow.tsx:47 | README.md § manage-pane | created task lines formatter |
| `updateLines` | manage-pane/hooks/toolrow.tsx:51 | — | updated task lines formatter |
| `updatedLines` | manage-pane/hooks/toolrow.tsx:57 | — | updated task row lines builder |
| `updatedText` | manage-pane/hooks/toolrow.tsx:69 | — | task_update result text |
| `withText` | manage-pane/hooks/toolrow.tsx:78 | — | tool output text attacher |
| `createdLines` | manage-pane/hooks/toolrow.tsx:97 | — | created lines output parser |
| `askLine` | manage-pane/hooks/toolrow.tsx:109 | — | task line above a permission prompt |
| `toolsFor` | manage-pane/hooks/tools.ts:25 | README.md § manage-pane | task tool list selector |
| `TOOLS` | manage-pane/hooks/tools.ts:38 | README.md § manage-pane | task tool definitions |
| `cardRowLines` | manage-pane/hooks/cardCalls.ts:74 | — | kept result lines of a card call |
| `cardFailure` | manage-pane/hooks/cardCalls.ts:101 | — | card hook error handler |
| `cardCall` | manage-pane/hooks/cardCalls.ts:331 | README.md § manage-pane | card tool call body |
| `cardListCall` | manage-pane/hooks/cardCalls.ts:408 | README.md § manage-pane | card_list tool call body |
| `cardPointers` | manage-pane/hooks/cardCalls.ts:418 | README.md § manage-pane | first-prompt card pointer line |
| `heldLoad` | manage-pane/hooks/cardCalls.ts:440 | README.md § manage-pane | leave hold text for a load |
| `heldExit` | manage-pane/hooks/cardCalls.ts:447 | README.md § manage-pane | leave hold text for /exit |
| `moveInto` | manage-pane/hooks/cardClosing.ts:20 | README.md § manage-pane | moves a file into a folder under a free name, never overwriting |
| `retireDoc` | manage-pane/hooks/cardClosing.ts:39 | README.md § manage-pane | moves a closed card's doc into the closed folder |
| `QUEUED` | manage-pane/hooks/cardQueue.ts:9 | — | deny text for a card call that waited too long |
| `serially` | manage-pane/hooks/cardQueue.ts:23 | — | runs card calls one at a time with a time bound |
| `TITLE_CELLS` | manage-pane/hooks/cardSpec.ts:8 | README.md § manage-pane | title width budget |
| `NEXT_CELLS` | manage-pane/hooks/cardSpec.ts:9 | README.md § manage-pane | next-step width budget |
| `tooWide` | manage-pane/hooks/cardSpec.ts:12 | README.md § manage-pane | checks a title or next field against its width budget |
| `CARD_TOOLS` | manage-pane/hooks/cardSpec.ts:21 | README.md § manage-pane | card tool definitions |
| `cardToolsFor` | manage-pane/hooks/cardSpec.ts:63 | README.md § manage-pane | card tool list selector for a language |
| `cardLines` | manage-pane/hooks/cardToolrow.tsx:20 | — | result lines for a written card |
| `closedLines` | manage-pane/hooks/cardToolrow.tsx:25 | README.md § manage-pane | result lines for a closed card |
| `listLines` | manage-pane/hooks/cardToolrow.tsx:28 | — | result lines for the card list |
| `DIR` | manage-pane/hooks/cards.tsx:9 | — | handoff card directory name |
| `CLOSED_DIR` | manage-pane/hooks/cards.tsx:10 | — | closed handoff card directory name |
| `STALE_DAYS` | manage-pane/hooks/cards.tsx:11 | — | staleness threshold in days |
| `MARK` | manage-pane/hooks/cards.tsx:14 | — | card status marker glyph map |
| `CLOSED_MARK` | manage-pane/hooks/cards.tsx:15 | — | closed-card marker glyph |
| `str` | manage-pane/hooks/cards.tsx:17 | — | trims unknown input to a non-empty string |
| `asStatus` | manage-pane/hooks/cards.tsx:19 | — | narrows unknown value to a card status |
| `asGivenStatus` | manage-pane/hooks/cards.tsx:22 | README.md § manage-pane | narrows a card call's status to open or hold |
| `oneLine` | manage-pane/hooks/cards.tsx:25 | — | collapses text to a single line |
| `expandHome` | manage-pane/hooks/cards.tsx:31 | — | expands home-relative path |
| `tildify` | manage-pane/hooks/cards.tsx:34 | — | shortens home path to tilde form |
| `isAbsolute` | manage-pane/hooks/cards.tsx:39 | — | tests whether path is absolute |
| `rootOf` | manage-pane/hooks/cards.tsx:46 | — | workspace root from git rev-parse output |
| `isNoProject` | manage-pane/hooks/cards.tsx:60 | README.md § manage-pane | tests whether root is home or filesystem root |
| `docPlan` | manage-pane/hooks/cards.tsx:70 | README.md § manage-pane | plans what closing a card does with its doc |
| `freeName` | manage-pane/hooks/cards.tsx:96 | README.md § manage-pane | picks a file name not already taken |
| `parseCard` | manage-pane/hooks/cards.tsx:123 | — | parses a handoff card from file text |
| `cardText` | manage-pane/hooks/cards.tsx:164 | — | serializes a handoff card to text |
| `slugify` | manage-pane/hooks/cards.tsx:180 | README.md § manage-pane | turns a title into a file slug |
| `isSlug` | manage-pane/hooks/cards.tsx:188 | — | tests a string is a valid slug |
| `slugOf` | manage-pane/hooks/cards.tsx:190 | — | derives slug from card file name |
| `findCard` | manage-pane/hooks/cards.tsx:193 | — | finds a card by key |
| `freshFile` | manage-pane/hooks/cards.tsx:198 | — | builds a new card file name |
| `withDocLine` | manage-pane/hooks/cards.tsx:209 | — | replaces the doc line in card text |
| `withStatusLine` | manage-pane/hooks/cards.tsx:221 | README.md § manage-pane | sets the status and session lines in card text |
| `today` | manage-pane/hooks/cards.tsx:250 | — | formats a local calendar date |
| `cardAge` | manage-pane/hooks/cards.tsx:271 | — | computes card age in days |
| `ageLabel` | manage-pane/hooks/cards.tsx:275 | README.md § manage-pane | card age as the pane shows it |
| `isStale` | manage-pane/hooks/cards.tsx:282 | — | tests whether a card is stale |
| `ordered` | manage-pane/hooks/cards.tsx:287 | — | orders cards active, open, hold, newest first |
| `cardPath` | manage-pane/hooks/cards.tsx:293 | — | joins directory and card file name |
| `shownDir` | manage-pane/hooks/cards.tsx:296 | — | card folder path, ~-prefixed under home |
| `absDir` | manage-pane/hooks/cards.tsx:302 | — | absolute card folder path for tool results |
| `isPath` | manage-pane/hooks/cards.tsx:305 | — | tests a doc field is a ~-prefixed or absolute path |
| `contextText` | manage-pane/hooks/cards.tsx:315 | README.md § manage-pane | renders cards as context text |
| `listText` | manage-pane/hooks/cards.tsx:325 | — | renders the card list text |
| `homeOf` | manage-pane/hooks/workspace.ts:11 | — | reads the home folder from HOME or USERPROFILE |
| `RUN_LIMIT` | manage-pane/hooks/workspace.ts:17 | — | time limit for one git run |
| `where` | manage-pane/hooks/workspace.ts:25 | README.md § manage-pane | resolves the workspace root from git or the session directory |
| `GIT_SLOW` | manage-pane/hooks/workspace.ts:47 | — | deny text when git timed out |
| `LIST_SLOW` | manage-pane/hooks/workspace.ts:48 | — | card_list's deny text when git timed out |
| `baseName` | manage-pane/hooks/workspace.ts:50 | — | last path segment |
| `loadAll` | manage-pane/hooks/workspace.ts:55 | — | reads every card in the workspace card folder |
| `reread` | manage-pane/hooks/workspace.ts:73 | — | reads one card again with its file version |
| `exists` | manage-pane/hooks/workspace.ts:80 | — | tests a path exists, false on error |
| `dirtyCount` | manage-pane/hooks/workspace.ts:86 | README.md § manage-pane | counts uncommitted changes outside the card folder |
| `unignoredNote` | manage-pane/hooks/workspace.ts:95 | README.md § manage-pane | note for a card folder git does not ignore |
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
| `ChecklistItem` | manage-pane/hooks/checklist.ts:10 | — | one checklist item of a card |
| `checklist` | manage-pane/hooks/checklist.ts:72 | README.md § manage-pane | checkbox items of a card text |
| `checkCounts` | manage-pane/hooks/checklist.ts:74 | — | checked and total boxes of a card body |
| `openSteps` | manage-pane/hooks/checklist.ts:80 | — | unchecked items of a card body |
| `withIds` | manage-pane/hooks/checklist.ts:91 | README.md § manage-pane | assigns item ids in a card text |
| `BoxMark` | manage-pane/hooks/checklist.ts:132 | — | what a box reads |
| `relink` | manage-pane/hooks/checklist.ts:137 | README.md § manage-pane | puts a lost item id back by the item's text |
| `setBox` | manage-pane/hooks/checklist.ts:152 | README.md § manage-pane | sets one item box in a card text |
| `CheckMark` | manage-pane/hooks/checklist.ts:166 | — | one box to write |
| `checkMarks` | manage-pane/hooks/checklist.ts:177 | README.md § manage-pane | boxes a task write changes |
| `OpenedCard` | manage-pane/hooks/checklist.ts:183 | — | an opened card as the task list takes it |
| `unfoldPlan` | manage-pane/hooks/checklist.ts:189 | README.md § manage-pane | tasks an open adds to the list |
| `openedText` | manage-pane/hooks/checklist.ts:206 | — | card open result text |
| `itemIdsOf` | manage-pane/hooks/checklist.ts:218 | — | item ids the session tasks hold for a card |
| `carryIds` | manage-pane/hooks/checklist.ts:113 | README.md § manage-pane | item ids carried into a rewritten card body |
| `OPENED_MARK` | manage-pane/hooks/handoffTree.tsx:14 | — | mark of a card opened in this session |
| `paneCards` | manage-pane/hooks/handoffTree.tsx:19 | — | listed cards as pane cards |
| `isElsewhere` | manage-pane/hooks/handoffTree.tsx:33 | README.md § manage-pane | whether another session holds a card |
| `handoffRow` | manage-pane/hooks/handoffTree.tsx:38 | README.md § manage-pane | one Handoff row as plain text |
| `HandoffDetail` | manage-pane/hooks/handoffTree.tsx:47 | — | how much detail the cards draw |
| `DETAILS` | manage-pane/hooks/handoffTree.tsx:50 | README.md § manage-pane | detail levels, most to least |
| `NO_STEPS` | manage-pane/hooks/handoffTree.tsx:58 | README.md § manage-pane | detail where the Task section lists the steps |
| `detailRows` | manage-pane/hooks/handoffTree.tsx:62 | README.md § manage-pane | rows under a card title |
| `byAge` | manage-pane/hooks/handoffTree.tsx:77 | — | cards ordered by last change |
| `copyCardKey` | manage-pane/hooks/handoffTree.tsx:80 | — | key of a Handoff row copy button |
| `handoffTree` | manage-pane/hooks/handoffTree.tsx:83 | README.md § manage-pane | Handoff section tree |
| `cardsShown` | manage-pane/hooks/cardView.ts:24 | — | cards the pane last read |
| `reloadCards` | manage-pane/hooks/cardView.ts:28 | — | reads a workspace cards into the view, newest refresh wins |
| `reloadShown` | manage-pane/hooks/cardView.ts:35 | — | reads the view again at its last root |
| `refreshCards` | manage-pane/hooks/cardView.ts:42 | README.md § manage-pane | finds the workspace and reads its cards into the view |
| `cardsOnStart` | manage-pane/hooks/cardView.ts:50 | — | session-start card view refresh |
| `cardsOnState` | manage-pane/hooks/cardView.ts:57 | README.md § manage-pane | card view refresh on a non-busy state change |
| `Unfold` | manage-pane/hooks/cardCalls.ts:264 | — | what the task list gives a card open |
| `checkCards` | manage-pane/hooks/cardCalls.ts:393 | README.md § manage-pane | writes task check marks into card files |
| `releaseCards` | manage-pane/hooks/cardCalls.ts:426 | README.md § manage-pane | hands a session's active cards back to open at its end |
| `setInteractive` | manage-pane/hooks/session.ts:6 | — | sets whether the session is interactive |
| `interactive` | manage-pane/hooks/session.ts:10 | — | whether the session is interactive |
| `lastIdOf` | manage-pane/hooks/checklist.ts:84 | — | highest number among item ids |
| `readRaw` | manage-pane/hooks/workspace.ts:81 | — | card file text with its version |
| `headFit` | manage-pane/hooks/strings.ts:84 | — | cell-width cut keeping the start |
| `grouped` | manage-pane/hooks/tasks.tsx:199 | — | tasks grouped by card |
| `drawnOrder` | manage-pane/hooks/tasks.tsx:207 | — | tasks in drawn order |
| `nextStarts` | manage-pane/hooks/tasks.tsx:216 | README.md § manage-pane | card tasks a task write starts by itself |
| `startedLine` | manage-pane/hooks/tasks.tsx:227 | — | result line for a task started by the mod |
| `GROUP_INDENT` | manage-pane/hooks/tasks.tsx:229 | — | indent of a card task row |
| `groupHeader` | manage-pane/hooks/tasks.tsx:234 | README.md § manage-pane | card group header as plain text |
| `groupKey` | manage-pane/hooks/tasks.tsx:241 | — | card group element key |
| `copyGroupKey` | manage-pane/hooks/tasks.tsx:242 | — | key of a group header copy button |
