#!/usr/bin/env bash
# Records the README demo media into docs/media/. Needs vhs and a logged-in `claude`.
# Usage: bash docs/demo/record.sh [<tape-name> ...]   (default: every docs/demo/*.tape but trust)
set -euo pipefail

cd "$(dirname "$0")/../.."
mkdir -p docs/media

tapes=("$@")
if [ ${#tapes[@]} -eq 0 ]; then
  for f in docs/demo/*.tape; do
    name="$(basename "$f" .tape)"
    [ "$name" = trust ] || tapes+=("$name")
  done
fi
# macOS bash 3.2 under set -u aborts on an empty "${tapes[@]}", so stop here with a reason instead.
if [ ${#tapes[@]} -eq 0 ]; then
  echo "record.sh: no plugin tapes in docs/demo/; copy shot.tape or clip.tape to docs/demo/<name>.tape" >&2
  exit 1
fi

bash docs/demo/setup.sh
vhs docs/demo/trust.tape
for t in "${tapes[@]}"; do
  t="${t%.tape}"
  bash docs/demo/setup.sh
  vhs "docs/demo/$t.tape"
  # The band ends its usage row with the session id: painted over at its place in this tape's frame.
  if [ "$t" = state ]; then
    ffmpeg -loglevel error -y -i docs/media/state.png -vf "drawbox=x=1555:y=519:w=380:h=21:color=0x171717:t=fill" -frames:v 1 -update 1 /tmp/terminal-demo-state.png
    mv /tmp/terminal-demo-state.png docs/media/state.png
  fi
done
