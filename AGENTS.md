# jackok-mods — locating the code to change

Each mod's code is in `<mod>/hooks/` (`manage-pane`, `state`) and its tests in `<mod>/tests/`, where most modules have a test file of the same name; when one does not, search `<mod>/tests/` for the symbol.

## Search first, then read the range

1. **Search for the symbol; do not browse the mod.** `rg -n '<symbol>' <mod>/hooks`.
2. **Open the file at the hit** with `offset`/`limit` — the `register.tsx` files are too long to read whole.
3. **Then ask which document governs it.** `docs/code-map.md` names the one doc that owns each exported symbol, or `—` when no doc covers it (then there is no doc to keep true). Search finds the code; only the map finds the document a change to that code must keep true.

The map's `path:line` drifts with every edit: a hint, never an anchor. Non-exported helpers, the `on()` hooks, `types/` and `tests/` are outside the map by design.

## Keep the map honest

Adding, renaming or moving an exported `const`, `function`, `type`, `interface` or `class` under `<mod>/hooks/`, or finding one the map lacks, means adding or fixing its row in the same change, then running `bash scripts/check-code-map.sh --map docs/code-map.md --src <mod>/hooks --lang ts`. It fails on an exported symbol no row indexes. No CI gate runs it.

## Before you edit

- If `~/.claude/rules/mods.md` exists, Read it before changing a mod's code or designing or mocking up anything a mod draws (for a band also `~/.claude/rules/mod-bands.md`); in a session started in this repo, opening a file under `<mod>/hooks/` does not load `mods.md`, whichever tool opens it.
- `docs/<mod>.md` owns each mod's user-visible behaviour; a behaviour change keeps it true, and `README.md` too where it names that behaviour. A release adds its user-visible changes to `CHANGELOG.md`.
- `bash scripts/test-summary.sh <mod>` runs that mod's whole suite (`claude plugin test <mod>`, no file filter) and prints only failures with their assertions and the pass/fail counts — run tests through it, not the bare command; `claude plugin validate <mod> | grep -v 'error TS'` lists its hooks, `$` calls and `$` state reads/writes. Unfiltered, `manage-pane` can print hundreds of TS warnings, nearly all from `tests/`: to check the TS warnings of a hooks file, write the full output to a temporary file and search it.
- Live behaviour (bands, pane, tool calls) is verified only in a session after `/reload-plugins`.
