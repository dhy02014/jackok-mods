#!/usr/bin/env bash
# Hygiene check for a code map — a markdown table of
#   | `symbol` | path[:line] | owning doc[ §section] | role |
#
# Three checks per row, plus a reverse check that is the one that catches staleness:
#   1. file       — the path exists (a trailing ":LINE" is advisory and stripped)
#   2. symbol     — the name occurs in that file (substring, not a parse: for `A#b` / `A.b`
#                   only the last segment is looked for)
#   3. owning doc — the referenced file exists, and a `§` reference resolves to a heading
#                   (`§N` to a `## N. ` heading, `§ Title` to a `##`/`###` with that text).
#                   An em dash `—` is a valid "undocumented" marker, never an error.
#   4. reverse    — every top-level symbol under --src appears in some row
#
# Read-only. Exit 0 = clean, 1 = findings, 2 = bad invocation.
#
# Copy this into the target repo's own scripts/ directory; it has no dependency on the
# skill it shipped with.
# Editing this script: read ADR.md in the skill directory first — several choices here are load-bearing.
set -euo pipefail
export LC_ALL=C.UTF-8 2>/dev/null || export LC_ALL=C

usage() {
  cat >&2 <<'EOF'
usage: check-code-map.sh --map PATH --src DIR --lang java|python|ts|go|rust|generic

  --map   the code map markdown file (repo-relative or absolute)
  --src   the source root whose top-level symbols the map must index
  --lang  how to enumerate those symbols:
            java     one public type per file, named by the filename
            python   column-0 `def`/`async def`/`class`, `_`-prefixed names excluded
            ts       exported `class`/`function`/`const`/`interface`/`type`
            go       column-0 `func`/`type` with an exported (capitalised) name
            rust     column-0 `pub fn`/`pub struct`/`pub enum`/`pub trait`
            generic  reverse check skipped — row checks only
EOF
}

map_rel=""; src_rel=""; lang=""
while (( $# )); do
  case "$1" in
    --map)  map_rel="${2:-}"; shift 2 ;;
    --src)  src_rel="${2:-}"; shift 2 ;;
    --lang) lang="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown argument: $1" >&2; usage; exit 2 ;;
  esac
done
[[ -n "$map_rel" && -n "$src_rel" && -n "$lang" ]] || { usage; exit 2; }

repo_root="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$repo_root"

case "$map_rel" in /*) map_path="$map_rel" ;; *) map_path="$repo_root/$map_rel" ;; esac
[[ -f "$map_path" ]] || { echo "FAIL  map not found: $map_path" >&2; exit 2; }
[[ -d "$repo_root/$src_rel" || "$lang" == generic ]] || {
  echo "FAIL  source root not found: $src_rel" >&2; exit 2; }

# --- enumerate top-level symbols as "<name>\t<file>" --------------------------
enumerate_symbols() {
  case "$lang" in
    java)
      find "$repo_root/$src_rel" -name '*.java' | sort | while IFS= read -r f; do
        printf '%s\t%s\n' "$(basename "$f" .java)" "$f"
      done
      ;;
    python)
      find "$repo_root/$src_rel" -name '*.py' -not -path '*/tests/*' | sort | \
        xargs -r grep -HnE '^(async def|def|class) [A-Za-z_][A-Za-z0-9_]*' | \
        sed -E 's/^([^:]+):[0-9]+:(async def|def|class) ([A-Za-z_][A-Za-z0-9_]*).*$/\3\t\1/' | \
        grep -v '^_' | sort -u
      ;;
    ts)
      find "$repo_root/$src_rel" \( -name '*.ts' -o -name '*.tsx' \) -not -name '*.d.ts' | sort | \
        xargs -r grep -HnE '^export (default )?(abstract )?(async )?(class|function|const|interface|type) [A-Za-z_]' | \
        sed -E 's/^([^:]+):[0-9]+:export (default )?(abstract )?(async )?(class|function|const|interface|type) ([A-Za-z_][A-Za-z0-9_]*).*$/\6\t\1/' | \
        sort -u
      ;;
    go)
      find "$repo_root/$src_rel" -name '*.go' -not -name '*_test.go' | sort | \
        xargs -r grep -HnE '^(func|type) [A-Z][A-Za-z0-9_]*' | \
        sed -E 's/^([^:]+):[0-9]+:(func|type) ([A-Z][A-Za-z0-9_]*).*$/\3\t\1/' | \
        sort -u
      ;;
    rust)
      find "$repo_root/$src_rel" -name '*.rs' | sort | \
        xargs -r grep -HnE '^pub (async )?(fn|struct|enum|trait) [A-Za-z_][A-Za-z0-9_]*' | \
        sed -E 's/^([^:]+):[0-9]+:pub (async )?(fn|struct|enum|trait) ([A-Za-z_][A-Za-z0-9_]*).*$/\4\t\1/' | \
        sort -u
      ;;
    generic) : ;;
    *) echo "FAIL  unknown --lang: $lang" >&2; exit 2 ;;
  esac
}

heading_exists() {
  local doc="$1" section="$2"
  if [[ "$section" =~ ^[0-9]+$ ]]; then
    grep -Eq "^## ${section}\. " "$doc"
  else
    awk -v h="$section" '
      { line=$0; sub(/[[:space:]]+$/, "", line)
        if (line == "## " h || line == "### " h) { found=1; exit } }
      END { exit found ? 0 : 1 }
    ' "$doc"
  fi
}

fail=0
n_file=0; n_file_fail=0; n_symbol=0; n_symbol_fail=0
n_owner=0; n_owner_fail=0; n_sym_src=0; n_sym_missing=0

rows="$(awk -F'|' '
  /^\|[[:space:]]*`/ {
    sym=$2; file=$3; owner=$4
    gsub(/^[[:space:]]+|[[:space:]]+$/, "", sym)
    gsub(/^[[:space:]]+|[[:space:]]+$/, "", file)
    gsub(/^[[:space:]]+|[[:space:]]+$/, "", owner)
    print NR "\t" sym "\t" file "\t" owner
  }' "$map_path")"

echo "== map: $map_rel  (lang: $lang, src: $src_rel) =="
echo "== row checks =="
while IFS=$'\t' read -r line sym file owner; do
  [[ -z "$line" ]] && continue
  sym_bare="${sym#\`}"; sym_bare="${sym_bare%\`}"

  file_path="$file"
  [[ "$file" =~ :[0-9]+$ ]] && file_path="${file%:*}"

  n_file=$((n_file + 1))
  if [[ ! -f "$repo_root/$file_path" ]]; then
    echo "  FAIL  L$line  file missing: $file_path"
    n_file_fail=$((n_file_fail + 1)); fail=1
    continue
  fi

  n_symbol=$((n_symbol + 1))
  base="$(basename "$file_path")"
  if [[ "$sym_bare" != "$base" ]]; then
    term="$sym_bare"
    if [[ "$term" == *"#"* ]]; then
      term="${term#*#}"; term="${term%%(*}"
    elif [[ "$term" == *"."* ]]; then
      term="${term##*.}"
    fi
    if ! grep -Fq -- "$term" "$repo_root/$file_path"; then
      echo "  FAIL  L$line  symbol not found: \`$sym_bare\` (looked for \"$term\" in $file_path)"
      n_symbol_fail=$((n_symbol_fail + 1)); fail=1
    fi
  fi

  n_owner=$((n_owner + 1))
  if [[ "$owner" != "—" ]]; then
    owner_path="$owner"; section=""
    if [[ "$owner" == *" §"* ]]; then
      owner_path="${owner%% §*}"
      section="${owner##*§}"
      section="${section#"${section%%[![:space:]]*}"}"
      section="${section%"${section##*[![:space:]]}"}"
    else
      # "<doc> row N" / "<doc> 행 N" — an ADR row has no heading to resolve
      owner_path="${owner%% row *}"
      owner_path="${owner_path%% 행 *}"
    fi
    if [[ ! -f "$repo_root/$owner_path" ]]; then
      echo "  FAIL  L$line  owning doc missing: $owner_path"
      n_owner_fail=$((n_owner_fail + 1)); fail=1
    elif [[ -n "$section" ]] && ! heading_exists "$repo_root/$owner_path" "$section"; then
      echo "  FAIL  L$line  no heading for '§$section' in $owner_path"
      n_owner_fail=$((n_owner_fail + 1)); fail=1
    fi
  fi
done <<< "$rows"

echo
echo "== reverse check: source symbols missing from the map =="
if [[ "$lang" == generic ]]; then
  echo "  SKIPPED  (--lang generic)"
else
  while IFS=$'\t' read -r name src; do
    [[ -z "$name" ]] && continue
    n_sym_src=$((n_sym_src + 1))
    if ! grep -Eq "\`${name}(\`|#|\.)" "$map_path"; then
      echo "  MISSING  $name  ($src)"
      n_sym_missing=$((n_sym_missing + 1)); fail=1
    fi
  done < <(enumerate_symbols)
fi

echo
echo "== summary =="
echo "  file exists:       $((n_file - n_file_fail))/$n_file  ($n_file_fail failed)"
echo "  symbol in source:  $((n_symbol - n_symbol_fail))/$n_symbol  ($n_symbol_fail failed)"
echo "  owning doc:        $((n_owner - n_owner_fail))/$n_owner  ($n_owner_fail failed)"
echo "  source symbols indexed: $((n_sym_src - n_sym_missing))/$n_sym_src  ($n_sym_missing missing)"

if (( fail )); then
  echo "code map hygiene check found issues" >&2
  exit 1
fi
echo "code map hygiene check clean"
