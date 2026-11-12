import { expect, test } from 'claude-code/testing'

import { findHits, rowOf, scopeOf } from '../hooks/search'

const MESSAGES = [
  { role: 'user', text: 'set up the cache' },
  { role: 'assistant', text: 'Redis is split in two.\nThe cache uses Redis 7.' },
  { role: 'user', text: 'and the sessions?' },
  { role: 'assistant', text: '', toolUses: [] },
  { role: 'user', text: '', toolResults: [{ text: 'ok' }] },
  { role: 'assistant', text: 'Sessions live in redis too.\nNothing else changed.' },
] as const

const PANE = {
  plugin: 'run-deck',
  component: 'Pane',
  requestId: 'run-deck-search',
  surface: 'terminal',
  props: { title: 'Search', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

test('the last answer scope reads only the reply since the last prompt', () => {
  const hits = findHits(scopeOf(MESSAGES as any, 'answer'), 'redis')
  expect(hits.map(h => h.line)).toEqual(['Sessions live in redis too.'])
})

test('the session scope reads every prompt and reply, smart case', () => {
  expect(findHits(scopeOf(MESSAGES as any, 'session'), 'redis').length).toBe(3)
  expect(findHits(scopeOf(MESSAGES as any, 'session'), 'Redis').length).toBe(2)
  expect(findHits(scopeOf(MESSAGES as any, 'session'), 'cache').map(h => h.role)).toEqual(['user', 'assistant'])
})

test('a repeated line maps to its own row, counted from the newest', () => {
  const msgs = [
    { role: 'assistant', text: 'Done.' },
    { role: 'assistant', text: 'Done.' },
  ] as const
  const hits = findHits(scopeOf(msgs as any, 'session'), 'done')
  const rows = [
    { id: 'a', role: 'assistant', text: 'Done.' },
    { id: 'b', role: 'assistant', text: 'Done.' },
  ] as const
  expect(hits.map(h => rowOf(h, rows as any))).toEqual(['a', 'b'])
  // Only the newest was drawn since a reload: both land on it, never on nothing.
  expect(rowOf(hits[1], [rows[1]] as any)).toBe('b')
})

// The kit has no transcript to scroll ($.ui.scroll on a transcript row), so
// this checks the pane and the toggle; rowOf above covers which row a hit hits.
test('the shortcut opens the pane, lists hits, switches scope and closes on a second press', async ($, on) => {
  const closed: string[] = []
  const toasts: string[] = []
  let open = false
  on('tool.register', () => ({ value: { tool: 'mcp__run-deck__request_user_action' } }))
  on('command.register', () => ({ value: { command: 'deck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('env.get', () => ({ value: undefined }))
  on('session.messages', () => ({ value: MESSAGES }))
  on('ui.open', () => {
    open = true
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_: any, e: any) => {
    open = false
    closed.push(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: open ? [{ id: 'run-deck-search' }] : [] }))
  on('ui.toast', (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.command.run({ command: 'deck-search', args: 'redis' })
  expect(open).toBe(true)

  for (const surface of ['terminal', 'desktop'] as const) {
    const pane = await $.ui.mount({ ...PANE, surface })
    expect((await pane.find({ key: 'h0' }))?.text).toContain('Sessions live in redis too.')
    expect(await pane.find({ key: 'h1' })).toBeUndefined()
    await pane.press({ key: 'scope' })
    expect((await pane.find({ key: 'scope' }))?.text).toContain('search last answer')
    expect(await pane.find({ key: 'h2' })).toBeDefined()
    await pane.press({ key: 'scope' })
    await pane.unmount()
  }

  // No transcript row drawn yet: the press says so instead of scrolling nowhere.
  const pane = await $.ui.mount(PANE)
  await pane.press({ key: 'h0' })
  expect(toasts.at(-1)).toContain('not drawn')
  await pane.unmount()

  await $.command.run({ command: 'deck-search', args: '' })
  expect(closed).toEqual(['run-deck-search'])
})
