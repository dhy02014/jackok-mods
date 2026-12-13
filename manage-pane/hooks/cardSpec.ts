import { oneLine } from './cards'
import { cells } from './strings'

// The model-facing handoff card tool specs and the width caps a card's title and next are held to.

// `title — next` with a number, an age and a status stays near 120 cells, one line in a common
// terminal. Only a write is held to the caps; a card already on disk is never refused.
export const TITLE_CELLS = 40
export const NEXT_CELLS = 60

// The deny reason for a `title` or `next` wider than its cap; undefined when it fits.
export const tooWide = (field: 'title' | 'next', value: string) => {
  const limit = field === 'title' ? TITLE_CELLS : NEXT_CELLS
  const width = cells(oneLine(value))
  return width <= limit ? undefined : `card: ${field} is ${width} cells wide; the limit is ${limit} (a Hangul or CJK character is 2). Write it shorter.`
}

// The is* traits and title are for the engine and the person. whenToUse reaches the model only
// where the engine lists tools by it, so the description budget test leaves it out; the engine
// takes one line of at most 400 characters (measured v2.1.336).
export const CARD_TOOLS = [
  {
    name: 'card',
    isDeferred: false,
    title: 'Write handoff card',
    isDestructive: true,
    whenToUse: 'When the user asks for a handoff, or to save, update or close work left for a later session, use it; call it only when the user asks, never on your own initiative.',
    description:
      'Create, update or close a handoff card (work left for a later session) in this repo\'s handoff/ folder (the session\'s directory outside git). Call it only when the user asks for a handoff or to save work for a later session; give `title` and `next` (both required) to create, `slug` to update, `slug` with `status: done` to close. A long body goes in an existing doc via `doc`.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: `The work, in at most ${TITLE_CELLS} cells (Hangul/CJK count 2).` },
        next: { type: 'string', description: `The very next step in at most ${NEXT_CELLS} cells.` },
        summary: { type: 'string', description: 'One line of key points: what is done, what is left, why; "" clears it.' },
        status: {
          type: 'string',
          enum: ['open', 'hold', 'done'],
          description:
            'open: a later session can start `next` with no one\'s input. hold: `next` waits on a user decision or an outside event — name what it waits on in `next`. done: all the card\'s work is finished; ignores other fields, moves the card into handoff/closed/ with its doc when that is in this repo and no other card names it; nothing is deleted (a finished step is an edit, not done). Default open.',
        },
        body: { type: 'string', description: 'Markdown, in order: current state (done, uncommitted), decisions and why, next steps as `- [ ]` items, gotchas that cost time, how to verify.' },
        doc: { type: 'string', description: '~-prefixed path of a detailed doc; "" clears it.' },
        slug: { type: 'string', description: 'An existing slug updates or closes that card; a new one (a-z, 0-9, -) names the card being created.' },
        open: { type: 'boolean', description: 'true with `slug`: each unchecked `- [ ]` body item becomes a task; other fields are written first.' },
      },
    },
  },
  {
    name: 'card_list',
    isDeferred: false,
    title: 'List handoff cards',
    isReadOnly: true,
    isConcurrencySafe: true,
    whenToUse: 'When you need the slug or path of a handoff card in this workspace, such as before updating or closing one, use it and not a listing of the handoff/ folder.',
    description: 'List this workspace\'s handoff cards, one line each: status, title, absolute path.',
    inputSchema: { type: 'object', properties: {} },
  },
] as const

// A card is a doc the person reads, so every text field of it is written in the
// settings' `language`, said once in the tool's description. No language set: the specs as they are.
export const cardToolsFor = (language: unknown) => {
  const lang = typeof language === 'string' && language.trim() !== '' ? language.trim() : undefined
  if (lang === undefined) return CARD_TOOLS
  const inLang = ` Write title, next, summary and body in ${lang} (the user's \`language\` setting); code identifiers stay as they are.`
  return CARD_TOOLS.map(t => (t.name !== 'card' ? t : { ...t, description: t.description + inLang }))
}
