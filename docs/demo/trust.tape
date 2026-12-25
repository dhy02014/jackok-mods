# Accepts the workspace trust dialog for the demo repo once; harmless when it is already trusted.
# The dialog's default is "No, exit", so the tape presses Down then Enter.
# The path after Output is quoted: VHS rejects an unquoted absolute path as a parse error.
# The Show stretch below is required: a tape hidden end to end fails with "no frames".
Output "/tmp/terminal-demo-trust.gif"
Set Shell bash
Set Width 1800
Set Height 600

Hide
Type "bash docs/demo/launch.sh"
Enter
Sleep 6s
Down
Enter
Sleep 4s
Show
Sleep 200ms
Hide
Ctrl+C
Ctrl+C
Sleep 1s
