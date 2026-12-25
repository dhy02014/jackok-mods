# Records docs/media/manage-pane.png: one still while two subagents work their tasks.
# Run through `bash docs/demo/record.sh manage-pane`.
# Paths after Output and Screenshot are quoted: VHS rejects an unquoted absolute path as a parse error.
# Keep at least one Show stretch even for a still: a tape hidden end to end fails with "no frames". The launch is typed between Hide and Show so the command line never shows.
# Keep Width 2000 with FontSize 16: a pane a mod opens unasked needs 144 columns, and a subagent row about 160 for every column.
# Keep Height 720: record.sh paints over the session id at its place in the state frame.
Output "/tmp/terminal-demo-manage-pane.gif"
Set Shell bash
Set FontSize 16
Set Width 2000
Set Height 720
Set TypingSpeed 25ms
Set Padding 20

Hide
Type "bash docs/demo/launch.sh manage-pane"
Enter
Sleep 7s
Type "Create three tasks: Map the request flow, Review the store, Write the totals test. Then start two background agents in one message: explorer described as #1 Map the request flow, reviewer described as #2 Review the store. Both read src/app.py, src/store.py and pyproject.toml."
Enter
Sleep 13s
Show
Sleep 200ms
Screenshot "docs/media/manage-pane.png"
Sleep 1s
Hide
Ctrl+C
Ctrl+C
