#!/usr/bin/env bash
# Recreates the throwaway repo the demo tapes record in. record.sh runs it before every tape.
# Fill it with whatever each plugin needs on screen; a tiny orders API, two handoff cards and two subagent definitions.
set -euo pipefail

DEMO="${DEMO_DIR:-/tmp/orders-api}"
# Runs with the sandbox off, so only a directory this script created (it carries the marker) is ever deleted.
if [ -e "$DEMO" ] && [ ! -e "$DEMO/.terminal-demo" ]; then
  echo "setup.sh: refusing to delete $DEMO: no .terminal-demo marker, so this script did not create it" >&2
  exit 1
fi
rm -rf "$DEMO"
mkdir -p "$DEMO/src" "$DEMO/.claude"
cd "$DEMO"
: > .terminal-demo

cat > CLAUDE.md <<'EOF'
# demo

Python standard library only, managed with uv. Run with `uv run --locked src/app.py`; check syntax with `uv run --locked -m py_compile src/app.py`. Never call bare `python3`.
EOF

cat > pyproject.toml <<'EOF'
[project]
name = "demo"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = []
EOF

cat > src/app.py <<'EOF'
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

ORDERS = [{"id": 1, "item": "keyboard", "qty": 2}]


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/v1/orders":
            body = json.dumps(ORDERS).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self.end_headers()


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8080), Handler).serve_forever()
EOF

mkdir -p .claude/agents handoff
cat > .claude/agents/explorer.md <<'EOF'
---
name: explorer
description: Reads code and reports how it works.
tools: Read
color: cyan
---
Read each file you are given four times, one call at a time, then answer in two sentences.
EOF
cat > .claude/agents/reviewer.md <<'EOF'
---
name: reviewer
description: Reviews code for bugs.
tools: Read
color: pink
---
Read each file you are given four times, one call at a time, then list at most three findings.
EOF

cat > src/store.py <<'EOF'
class Store:
    def __init__(self):
        self.orders = {}

    def add(self, order):
        self.orders[order["id"]] = order

    def get(self, order_id):
        return self.orders.get(order_id)
EOF

# Two cards as the `card` tool writes them.
cat > handoff/2026-01-05-order-totals.md <<'EOF'
---
title: Add order totals to the API
status: open
next: Return a total field from /v1/orders
---

- [x] Add a price to each order
- [ ] Return a total field from /v1/orders
- [ ] Cover the total with a test
EOF
cat > handoff/2026-01-04-pagination.md <<'EOF'
---
title: Paginate the order list
status: hold
next: Pick a page size with the client team
---

- [ ] Pick a page size
- [ ] Add limit and offset
EOF

# Tapes start Claude Code with --setting-sources project,local, so only this file applies.
# Pre-approve exactly what the demo prompts use, so no permission prompt lands in a take.
cat > .claude/settings.json <<'EOF'
{
  "theme": "dark",
  "permissions": {
    "allow": ["Read", "Edit", "Write", "Agent", "Bash(uv run --locked:*)", "Bash(git status:*)"]
  }
}
EOF

uv lock -q
printf '/handoff/\n.venv/\n__pycache__/\n.terminal-demo\n' > .gitignore
git init -q -b feat/order-totals
git add -A
git -c user.name=demo -c user.email=demo@example.com -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q -m "Initial demo repo"
echo "Demo repo ready at $DEMO"
