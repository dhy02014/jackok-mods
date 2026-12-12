// Path helpers for POSIX and native Windows. Each plugin keeps its own copy of the helpers it
// uses (a plugin cannot import from another's folder); tests/platform.test.ts pins this copy.
// No `$` here.

// A drive-letter or UNC path, in either separator.
export const isWindowsPath = (p: string) => /^[A-Za-z]:[\\/]/.test(p) || /^[\\/]{2}[^\\/]/.test(p)

// `/` separators and no trailing one: the single form a home or cwd takes before git, `$.fs`
// or a comparison sees it. Git for Windows prints `C:/Users/...`, so its output matches as is.
export const slashed = (p: string) => p.replace(/\\/g, '/').replace(/([^:])\/+$/, '$1')

// A drive-letter path folds case: the session may report `c:\...` while USERPROFILE is `C:\...`.
const folded = (p: string) => (/^[A-Za-z]:/.test(p) ? p.toLowerCase() : p)

// Whether `path` is `root` or inside it, whatever either's separators.
export const isUnder = (path: string, root: string) => {
  const p = folded(slashed(path))
  const r = folded(slashed(root))
  return p === r || p.startsWith(`${r}/`)
}
