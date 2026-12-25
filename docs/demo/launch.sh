#!/usr/bin/env bash
# Starts Claude Code in the demo repo with only the given plugin directories loaded.
# Usage (from a tape, cwd = repo root): bash docs/demo/launch.sh <plugin-dir> [<plugin-dir> ...]
# env -i: an inherited CLAUDE_CODE_CHILD_SESSION disables transcript saving and prints a warning into the shot.
# env -i passes only HOME, PATH, TERM, COLORTERM, LANG and USER; the keychain login still works under it (measured v2.1.302).
# CLAUDE_CODE_NO_FLICKER=1: fullscreen rendering, where a pane docks beside the conversation.
# COLORFGBG: says the terminal is dark, as the tapes draw it.
# --permission-mode default: auto mode adds a setup question of its own under the prompt.
# --setting-sources project,local: keeps the user's own plugins, hooks and CLAUDE.md out of the frame.
# With --plugin-dir per plugin only those tools and the demo repo's CLAUDE.md loaded (measured v2.1.302); --bare is no substitute, it does not use the subscription login.
set -euo pipefail

root="$(pwd)"
demo="${DEMO_DIR:-/tmp/orders-api}"
args=()
for p in "$@"; do
  case "$p" in /*) d="$p" ;; *) d="$root/$p" ;; esac
  args+=(--plugin-dir "$d")
done

cd "$demo"
# clear: the tape types this launch between Hide and Show, so the GIF never shows the command line.
clear
# ${args[@]+...}: macOS bash 3.2 under set -u aborts on an empty "${args[@]}".
exec env -i HOME="$HOME" PATH="$PATH" TERM=xterm-256color COLORTERM=truecolor CLAUDE_CODE_NO_FLICKER=1 COLORFGBG="15;0" LANG=en_US.UTF-8 USER="${USER:-$(id -un)}" \
  claude --model "${DEMO_MODEL:-sonnet}" --permission-mode default --setting-sources project,local ${args[@]+"${args[@]}"}
