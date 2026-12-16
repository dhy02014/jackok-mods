import { expect, test } from 'claude-code/testing'
import { START, stub, instructionStub, reminder, opening, afterRead, reply, MEASURE, mountPrompt, promptTitle, rows, sizes, lineCounts, prompt, LINES, SIZE } from './helpers'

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
  const texts = await prompt(ui)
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
