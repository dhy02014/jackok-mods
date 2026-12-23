// The task tools as the model sees them: names, descriptions and input schemas. Registered at
// session start by ./register.tsx.

const UPDATE_FIELDS = {
  taskId: { type: 'string' },
  status: { type: 'string', enum: ['pending', 'in_progress', 'completed', 'deleted'] },
  subject: { type: 'string' },
  activeForm: { type: 'string' },
  owner: { type: 'string' },
} as const

const UPDATE_DESCRIPTION =
  'taskId is required. Every field that changes goes in one call; several tasks go in one call as `updates`, in order, all or nothing.'
const OWNER_DESCRIPTION = ' `owner` reassigns ("" clears).'
// The `#N` claim is taught here only: the built-in Agent description stays as it is.
const CREATE_DESCRIPTION =
  'Agent dispatches are tracked automatically; use these only for an optional up-front list of your own work.' +
  ' subject is required, status in_progress starts it now. Several go in one call as `tasks`, in order.' +
  ' Use these, not TaskCreate/TaskUpdate/TodoWrite: only these show in the task list.' +
  ' An Agent description starting `#3 ` claims task 3.' +
  // The model sizes the plan; the person decides whether a file is written (the card tool's own rule).
  ' For a plan that outlasts this session, offer the user a `card` of `- [ ]` steps; write it only if they accept.' +
  ' Returns JSON {"created":[{"id","subject"}]}.'

// Subject and activeForm are the person's to read, so they follow the settings' `language`; no language set:
// no sentence. The pane's own words stay English (./strings).
export const toolsFor = (o: { language?: unknown }) => {
  const lang = typeof o.language === 'string' && o.language.trim() !== '' ? o.language.trim() : undefined
  const inLang = lang === undefined ? '' : ` Write subject and activeForm in ${lang}.`
  return TOOLS.map(t =>
    t.name === 'task_update'
      ? { ...t, description: UPDATE_DESCRIPTION + OWNER_DESCRIPTION + inLang }
      : t.name === 'task_create'
        ? { ...t, description: t.description + inLang }
        : t,
  )
}

// `whenToUse` is listed only beside a deferred tool's name, so the loaded tools keep their guidance in `description`.
export const TOOLS = [
  {
    name: 'task_create',
    title: 'Create tasks',
    isDeferred: false,
    whenToUse: 'Before multi-step work of your own, to list its steps.',
    description: CREATE_DESCRIPTION,
    inputSchema: {
      type: 'object',
      properties: {
        subject: { type: 'string' },
        activeForm: { type: 'string' },
        status: { type: 'string', enum: ['in_progress'] },
        tasks: { type: 'array', description: 'Items take the fields above.', items: { type: 'object' } },
      },
    },
  },
  {
    name: 'task_update',
    title: 'Update tasks',
    isDeferred: false,
    whenToUse: 'To start, complete, rename, reassign or delete a task.',
    description: UPDATE_DESCRIPTION + OWNER_DESCRIPTION,
    inputSchema: {
      type: 'object',
      properties: {
        ...UPDATE_FIELDS,
        updates: { type: 'array', description: 'Items take the fields above.', items: { type: 'object' } },
      },
    },
  },
  {
    name: 'task_list',
    title: 'List tasks',
    // Deferred: the person already sees the list.
    isDeferred: true,
    isReadOnly: true,
    isConcurrencySafe: true,
    whenToUse: 'After a compaction, or when you lost track of the open tasks.',
    description: 'List open tasks with status and blockers.',
  },
] as const
