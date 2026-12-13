// Whether the session is interactive, as `session.start` last said: a non-interactive (`-p`)
// session opens no pane and starts no timer or git poll. Kept apart from the queues and views
// that read it, so none of them imports another for it.
let isInteractive = true

export function setInteractive(value: boolean) {
  isInteractive = value
}

export function interactive() {
  return isInteractive
}
