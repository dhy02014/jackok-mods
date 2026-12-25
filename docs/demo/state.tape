# Records docs/media/state.png: one still after a prompt the plugin reacts to.
# Run through `bash docs/demo/record.sh state`.
# Paths after Output and Screenshot are quoted: VHS rejects an unquoted absolute path as a parse error.
# Keep at least one Show stretch even for a still: a tape hidden end to end fails with "no frames". The launch is typed between Hide and Show so the command line never shows.
# Keep Width 2000 with FontSize 16: a pane a mod opens unasked needs 144 columns, and a subagent row about 160 for every column.
# Keep Height 720: record.sh paints over the session id at its place in the state frame.
Output "/tmp/terminal-demo-state.gif"
Set Shell bash
Set FontSize 16
Set Width 2000
Set Height 720
Set TypingSpeed 25ms
Set Padding 20

Hide
Type "bash docs/demo/launch.sh state"
Enter
Sleep 7s
Type "Read src/app.py and src/store.py, add a one-line docstring to Store, then check it with uv run --locked -m py_compile src/store.py. Answer in one line."
Enter
Sleep 45s
Show
Sleep 200ms
Screenshot "docs/media/state.png"
Sleep 1s
Hide
Ctrl+C
Ctrl+C
