# jackok-mods — locating the code to change

Each mod's code is in `<mod>/hooks/` (`manage-pane`, `state`); `<mod>/tests/` holds one test file per module. The largest files are `manage-pane/hooks/register.tsx` (1113 lines), `state/hooks/register.tsx` (649), `state/hooks/band.tsx` (465) and `manage-pane/hooks/cardCalls.ts` (431).

## Search first, then read the range

1. **Search for the symbol; do not browse the mod.** `rg -n '<symbol>' <mod>/hooks`.
2. **Open the file at the hit** with `offset`/`limit` — a `register.tsx` is 649–1113 lines.
3. **Then ask which document governs it.** `docs/code-map.md` maps each exported symbol to its ONE owning doc section. Search finds the code; only the map finds the document a change to that code must keep true.

The map's `path:line` drifts with every edit: a hint, never an anchor. Non-exported helpers, the `on()` hooks, `types/` and `tests/` are outside the map by design.

| Read on demand | When |
|---|---|
| `docs/code-map.md` | **after** searching has found the code and **before** you change it — the map's job is the one thing search cannot answer, which doc section owns that symbol. Its `path:line` is advisory. An **exported** symbol missing from it means the map is stale: add the row in the same commit and run `bash scripts/check-code-map.sh --map docs/code-map.md --src <mod>/hooks --lang ts` |

## Keep the map honest

Adding, renaming or moving an exported `const`, `function`, `type`, `interface` or `class` under `<mod>/hooks/` means adding or fixing its row in the same change. The check above fails on one no row indexes. No CI gate runs it.

## Before you edit

- If `~/.claude/rules/mods.md` exists, Read it before changing a mod's code or designing or mocking up anything a mod draws (for a band also `~/.claude/rules/mod-bands.md`); a shell read of a mod file does not load it.
- `docs/<mod>.md` owns each mod's user-visible behaviour; a behaviour change keeps it true, and `README.md` too where it names that behaviour. A release adds its user-visible changes to `CHANGELOG.md`.
- `bash scripts/test-summary.sh <mod>` runs that mod's whole suite (`claude plugin test <mod>`, no file filter) and prints only failures with their assertions and the pass/fail counts — run tests through it, not the bare command; `claude plugin validate <mod>` lists each file's TS warnings and its `$` state reads/writes.
- Live behaviour (bands, pane, tool calls) is verified only in a session after `/reload-plugins`.
