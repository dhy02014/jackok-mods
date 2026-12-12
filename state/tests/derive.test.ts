import { expect, test } from 'claude-code/testing'
import { parseGitStatus } from '../hooks/derive'

const HEAD = '# branch.oid 1234567890abcdef1234567890abcdef12345678\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +2 -1\n'

test('a clean tree counts nothing', () => {
  expect(parseGitStatus(HEAD)).toEqual({ branch: 'main', ahead: 2, behind: 1, changed: 0, staged: 0, unstaged: 0, untracked: 0 })
})

test('each entry counts once as changed, and by where its change sits', () => {
  const out =
    HEAD +
    '1 M. N... 100644 100644 100644 a b staged.ts\n' +
    '1 .M N... 100644 100644 100644 a b unstaged.ts\n' +
    '1 MM N... 100644 100644 100644 a b both.ts\n' +
    '1 .D N... 100644 100644 000000 a b gone.ts\n' +
    '2 R. N... 100644 100644 100644 a b R100 new.ts\told.ts\n' +
    'u UU N... 100644 100644 100644 100644 a b c conflict.ts\n' +
    '? fresh.ts\n' +
    '? 1 odd name.ts\n'
  // both.ts is staged and unstaged; the conflict counts as unstaged.
  expect(parseGitStatus(out)).toMatchObject({ changed: 8, staged: 3, unstaged: 4, untracked: 2 })
})

test('an untracked directory is one entry, and a line of no known kind is none', () => {
  expect(parseGitStatus(HEAD + '? newdir/\n')).toMatchObject({ changed: 1, untracked: 1 })
  expect(parseGitStatus(HEAD + '! build/\n# stash 2\n')).toMatchObject({ changed: 0, staged: 0, unstaged: 0, untracked: 0 })
})

test('CRLF line ends parse the same', () => {
  const out = (HEAD + '1 M. N... 100644 100644 100644 a b f.ts\n? g.ts\n').replaceAll('\n', '\r\n')
  expect(parseGitStatus(out)).toEqual({ branch: 'main', ahead: 2, behind: 1, changed: 2, staged: 1, unstaged: 0, untracked: 1 })
})

test('a detached HEAD is named by its commit', () => {
  expect(parseGitStatus('# branch.oid a1b2c3d4e5f60718293a4b5c6d7e8f9012345678\n# branch.head (detached)\n').branch).toBe('(detached a1b2c3d)')
})

test('an unborn branch, or output with no oid line, keeps the head as git printed it', () => {
  expect(parseGitStatus('# branch.oid (initial)\n# branch.head main\n').branch).toBe('main')
  expect(parseGitStatus('# branch.head (detached)\n').branch).toBe('(detached)')
  expect(parseGitStatus('').branch).toBe('?')
})
