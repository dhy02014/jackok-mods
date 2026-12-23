import { expect, test } from 'claude-code/testing'
import { importersOf, importsIn, loadTag, shortRel } from '../hooks/instructions'
import { START, stub, instructionStub, reminder, opening, afterRead, reply, MEASURE, mountPrompt, mountRows, promptTitle, rows, sizes, lineCounts, prompt, tags, LINES, SIZE, TAG } from './helpers'

test('each file shows its body size at the right, the newest copy counting, and the section rule their total', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  await $.session.start(START)
  const big = 'x'.repeat(2048)
  convo.messages = [
    {
      role: 'user',
      content: [
        // A body runs to the next framing line or the reminder's close; Hangul is 3 bytes a syllable.
        { type: 'text', text: `<system-reminder>\nContents of /home/u/.claude/CLAUDE.md:\n\n${big}\n\nContents of /home/u/.claude/rules/k.md:\n\n가나\n</system-reminder>` },
        { type: 'text', text: 'hi' },
      ],
    },
    reply,
    afterRead('/home/u/.claude/rules/style.md'),
    // A later copy of an edited file carries its new body.
    { role: 'user', content: [{ type: 'text', text: '<system-reminder>\nContents of /home/u/.claude/rules/k.md:\n\n가나다\n</system-reminder>' }] },
  ]
  await $.session.measure(MEASURE)
  const ui = await mountPrompt($)
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md', 'rules/k.md', 'rules/style.md'])
  expect(await sizes(ui)).toEqual(['2.0K', '9B', '4B'])
  // The size column always holds `11.1K`: each size is right-aligned in five columns.
  expect((await prompt(ui)).filter(t => SIZE.test(t))).toEqual([' 2.0K', '   9B', '   4B'])
  // Lines count the same copy the size does: one line each here.
  expect(await promptTitle(ui)).toBe('Prompt 3 (2.0K, 3 lines)')
  // A compaction drops the copies; the banked size stays.
  convo.messages = [opening('/home/u/.claude/CLAUDE.md')]
  await $.session.measure(MEASURE)
  expect(await sizes(ui)).toEqual(['4B', '9B', '4B'])
  expect(await promptTitle(ui)).toBe('Prompt 3 (17B, 3 lines)')
})

test('a rule whose reminder runs on past it is sized to its file on disk, frontmatter left out', async ($, on) => {
  stub(on, {
    files: {
      '/home/u/.claude/rules/k.md': '---\r\npaths:\r\n  - "*.json"\r\n---\r\n\r\n# K\r\n\r\nkeep\r\n',
      // Edited since it loaded: no longer the copy's opening, so the copy's span counts.
      '/home/u/.claude/rules/e.md': '# E\n\nnew text\n',
    },
  })
  const convo = instructionStub(on)
  await $.session.start(START)
  const tail = '\n\n\n<total_tokens>1 tokens left</total_tokens>\n\nA hook note.'
  convo.messages = [
    afterRead('/home/u/.claude/CLAUDE.md'),
    { role: 'user', content: [{ type: 'text', text: `<system-reminder>\nContents of /home/u/.claude/rules/k.md:\n\n# K\n\nkeep${tail}\n</system-reminder>` }] },
    { role: 'user', content: [{ type: 'text', text: '<system-reminder>\nContents of /home/u/.claude/rules/e.md:\n\n# E\n\nold\n</system-reminder>' }] },
  ]
  await $.session.measure(MEASURE)
  const ui = await mountPrompt($)
  // `body` (no file to read), `# K\n\nkeep`, `# E\n\nold`; each row shows its own lines.
  expect(await lineCounts(ui)).toEqual(['1L', '3L', '3L'])
  // Each count stands left of its file's name, right-aligned to the widest count, the size after.
  const texts = (await prompt(ui)).filter(t => !TAG.test(t))
  const at = texts.flatMap((t, i) => (LINES.test(t) ? [i] : []))
  expect(at.map(i => texts[i])).toEqual(['1L', '3L', '3L'])
  expect(at.map(i => !LINES.test(texts[i + 1]) && !SIZE.test(texts[i + 1]) && SIZE.test(texts[i + 2]))).toEqual([true, true, true])
  expect(await sizes(ui)).toEqual(['4B', '9B', '8B'])
  // `body` 1 line, `# K\n\nkeep` 3, `# E\n\nold` 3.
  expect(await promptTitle(ui)).toBe('Prompt 3 (21B, 7 lines)')
})

test('each instruction file the model was sent shows under its root, by its path', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  await $.session.start(START)
  convo.messages = [
    opening('/home/u/.claude/CLAUDE.md', '/home/u/proj/CLAUDE.md (project instructions, checked into the codebase)'),
    { role: 'assistant', content: [{ type: 'text', text: reminder('/home/u/said.md') }] },
    afterRead('/home/u/.claude/rules/style.md'),
    // Any depth below a root that holds a loaded file joins that root; a root with none stays apart.
    afterRead('/home/u/proj/a/b/CLAUDE.md'),
    // Past three segments below its root, a path keeps only its last three.
    afterRead('/home/u/proj/a/b/c/d/CLAUDE.md'),
    afterRead('/home/u/lone/x/CLAUDE.md'),
    // A tool's output that quotes the framing outside a reminder is no load.
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'b', content: 'Contents of /home/u/quoted.md:\n' }] },
  ]
  await $.session.measure(MEASURE)
  const ui = await mountPrompt($)
  expect(await promptTitle(ui)).toBe('Prompt 6 (24B, 6 lines)')
  expect(await rows(ui)).toEqual([
    '~/.claude', 'CLAUDE.md', 'rules/style.md',
    '~/proj', 'CLAUDE.md', 'a/b/CLAUDE.md', '…/c/d/CLAUDE.md',
    '~/lone/x', 'CLAUDE.md',
  ])
})

test('a file another loaded file imports follows its importer behind a branch, wherever it lives', async ($, on) => {
  stub(on, {
    files: {
      // A code span and a fenced block import nothing.
      '/home/u/.claude/CLAUDE.md': '# C\n\nSee @rules/a.md and `@rules/c.md`.\n\n```\n@rules/d.md\n```\n',
      '/home/u/.claude/rules/a.md': '- notes @~/proj/notes.md\n',
    },
  })
  const convo = instructionStub(on)
  await $.session.start(START)
  convo.messages = [
    opening('/home/u/.claude/CLAUDE.md', '/home/u/.claude/rules/c.md', '/home/u/.claude/rules/a.md', '/home/u/.claude/rules/d.md', '/home/u/proj/notes.md', '/home/u/proj/CLAUDE.md'),
  ]
  await $.session.measure(MEASURE)
  const ui = await mountPrompt($)
  expect(await promptTitle(ui)).toMatch(/^Prompt 6 /)
  expect(await rows(ui)).toEqual([
    '~/.claude', 'CLAUDE.md', '└─', 'rules/a.md', '└─', '~/proj/notes.md', 'rules/c.md', 'rules/d.md',
    '~/proj', 'CLAUDE.md',
  ])
  // A compaction drops the copies: the banked files keep their importers.
  convo.messages = []
  await $.session.measure(MEASURE)
  expect((await rows(ui)).slice(0, 6)).toEqual(['~/.claude', 'CLAUDE.md', '└─', 'rules/a.md', '└─', '~/proj/notes.md'])
})

test('imports are read outside code, with an escaped space, and resolved against the importing file', () => {
  expect(importsIn('a@b.c @x.md\n- @Design\\ Docs/y.md\n~~~\n@no.md\n~~~\n``@no2.md`` "@q.md"')).toEqual(['x.md', 'Design Docs/y.md'])
  // A lone backtick hides nothing past its paragraph; a fence closes only on its own bare mark; a one-line span opens none.
  expect(importsIn('Press the ` key.\n\n@a.md\n\nRun `make`.')).toEqual(['a.md'])
  expect(importsIn('```md\nx\n```js\n@in.md\n```\n@after.md')).toEqual(['after.md'])
  expect(importsIn('``` npm test ``` runs tests.\n\n@a.md')).toEqual(['a.md'])
  expect(importsIn('Press the ` key\n```\ncode\n```\n@a.md and `b`')).toEqual(['a.md'])
  // An absolute path's leading slash is no segment.
  expect([shortRel('/a/b/c.md'), shortRel('/a/b/c/d.md'), shortRel('~/a/b/c.md')]).toEqual(['/a/b/c.md', '…/b/c/d.md', '…/a/b/c.md'])
  const none = ''
  // A home of `/` and a doubled slash leave no empty segment.
  expect(importersOf({ '/A.md': '@~/B.md @d//C.md', '/B.md': none, '/d/C.md': none }, '/')).toEqual({ '/B.md': '/A.md', '/d/C.md': '/A.md' })
  // Relative to the importer, `..` folded; a drive letter's case folded; no home, no `~/`.
  expect(importersOf({ '/r/a/A.md': '@../b/B.md, then @./C.md.', '/r/b/B.md': none, '/r/a/C.md': none })).toEqual({ '/r/b/B.md': '/r/a/A.md', '/r/a/C.md': '/r/a/A.md' })
  expect(importersOf({ 'C:/Users/u/A.md': '@c:/Users/u/B.md @~/D.md', 'C:/Users/u/B.md': none, 'C:/Users/u/D.md': none })).toEqual({ 'C:/Users/u/B.md': 'C:/Users/u/A.md' })
  expect(importersOf({ 'C:/Users/u/A.md': '@~/D.md', 'C:/Users/u/D.md': none }, 'C:/Users/u')).toEqual({ 'C:/Users/u/D.md': 'C:/Users/u/A.md' })
  // The first importer keeps a file; an import closing a loop, or of the file itself, is left out.
  expect(importersOf({ '/r/A.md': '@B.md @A.md', '/r/B.md': '@A.md @C.md', '/r/C.md': '@B.md', '/r/D.md': '@C.md' })).toEqual({ '/r/B.md': '/r/A.md', '/r/C.md': '/r/B.md' })
})

test('a skill file and a rule carry their kind before the size; other files carry none', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  await $.session.start(START)
  convo.messages = [opening('/home/u/.claude/CLAUDE.md', '/home/u/proj/CLAUDE.md')]
  await $.session.measure(MEASURE)
  const ui = await mountPrompt($)
  // No skill file and no rule: no tag column at all.
  expect(await tags(ui)).toEqual([])
  convo.messages = [
    opening('/home/u/.claude/CLAUDE.md', '/home/u/proj/CLAUDE.md', '/home/u/.claude/skills/env/SKILL.md'),
    afterRead('/home/u/.claude/rules/style.md'),
    afterRead('/home/u/proj/.claude/rules/deep/api.md'),
  ]
  await $.session.measure(MEASURE)
  expect(await tags(ui)).toEqual(['skill', ' rule', ' rule'])
  // The tag stands between its file's name and its size.
  const texts = await prompt(ui)
  const at = texts.indexOf('skill')
  expect([texts[at - 1], SIZE.test(texts[at + 1]!)]).toEqual(['skills/env/SKILL.md', true])
  expect(await rows(ui)).toEqual(['~/.claude', 'CLAUDE.md', 'skills/env/SKILL.md', 'rules/style.md', '~/proj', 'CLAUDE.md', '…/rules/deep/api.md'])
})

test('with CLAUDE_CONFIG_DIR set, a file under its rules directory is a rule', async ($, on) => {
  stub(on, { env: { HOME: '/home/u', CLAUDE_CONFIG_DIR: '/cfg/' } })
  const convo = instructionStub(on)
  await $.session.start(START)
  convo.messages = [opening('/cfg/CLAUDE.md', '/cfg/rules/style.md', '/home/u/proj/rules/CLAUDE.md')]
  await $.session.measure(MEASURE)
  const ui = await mountPrompt($)
  expect(await tags(ui)).toEqual(['rule'])
})

test('a kind is read off the path alone', () => {
  expect(['/h/.claude/skills/a/SKILL.md', '/p/.claude/skills/a/notes.md', '/p/skills/SKILL.md', '/p/.claude/rules/a.md', '/p/rules/a.md', '/p/.claude/CLAUDE.md'].map(p => loadTag(p))).toEqual(['skill', undefined, undefined, 'rule', undefined, undefined])
  expect([loadTag('C:/Cfg/rules/a.md', 'c:/cfg'), loadTag('/cfg/rules/a.md', '/cfg'), loadTag('/cfg/rulesx/a.md', '/cfg'), loadTag('/cfg/rules/a.md')]).toEqual(['rule', 'rule', undefined, undefined])
})

test('at a 44-column dock the name gives way, never the kind or the size', async ($, on) => {
  stub(on)
  const convo = instructionStub(on)
  await $.session.start(START)
  const path = '/home/u/.claude/skills/env/SKILL.md'
  convo.messages = [opening('/home/u/.claude/CLAUDE.md', path)]
  await $.session.measure(MEASURE)
  const ui = await mountRows($, 120, 44, {}, 'terminal')
  type N = { props?: Record<string, unknown>; children?: unknown }
  const kids = (n: N) => [n.children ?? []].flat(Infinity as 1).filter((c): c is N => c !== null && typeof c === 'object')
  const all: N[] = []
  const walk = (n: N) => {
    all.push(n)
    for (const c of kids(n)) walk(c)
  }
  walk((await ui.drawn()) as N)
  const row = all.find(n => n.props?.key === `pane-instruction:${path}`)!
  const boxes = kids(row)
  const at = boxes.findIndex(b => kids(b).some(c => [c.children ?? []].flat().includes('skill')))
  const name = boxes[at - 1]!
  expect([boxes[at]!.props?.flexShrink, boxes[at + 1]!.props?.flexShrink]).toEqual([0, 0])
  expect([name.props?.flexShrink, kids(name)[0]!.props?.wrap]).toEqual([1, 'truncate-start'])
})
