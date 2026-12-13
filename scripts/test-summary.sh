#!/usr/bin/env bash
# Runs one mod's whole suite and prints only what a report needs: each failing test with
# its assertion lines, then the pass/fail counts. Exits with the runner's exit code.
# Usage: bash scripts/test-summary.sh <mod>
set -u
mod="${1:?usage: bash scripts/test-summary.sh <mod>}"
out="$(mktemp "${TMPDIR:-/tmp}/test-summary.XXXXXX")"
trap 'rm -f "$out"' EXIT
claude plugin test "$mod" >"$out" 2>&1
code=$?
grep -E '^\(fail\)|error:|Expected|Received|expect\(' "$out"
counts="$(grep -E '^[[:space:]]*[0-9]+ (pass|fail|skip|todo)$' "$out" | tr -s ' ' | tr '\n' ' ')"
if [ -z "$counts" ]; then
  echo "no summary line from claude plugin test $mod; last lines:"
  tail -n 20 "$out"
fi
echo "$mod: ${counts:-?} (exit $code)"
exit "$code"
