import { expect, mock, test } from 'claude-code/testing'

import { findHits, rowOf, scopeOf } from '../hooks/search'

const MESSAGES = [
  { role: 'user', text: 'set up the cache' },
  { role: 'assistant', text: 'Redis is split in two.\nThe cache uses Redis 7.' },
  { role: 'user', text: 'and the sessions?' },
  { role: 'assistant', text: '', toolUses: [] },
  { role: 'user', text: '', toolResults: [{ text: 'ok' }] },
  { role: 'assistant', text: 'Sessions live in redis too.\nNothing else changed.' },
] as const

const BAND = {
  plugin: 'run-deck',
  component: 'AbovePrompt',
  requestId: 'band',
  props: { hasSurvey: false, isWorking: false, maxRows: 12, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} },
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
// this checks the band, the prompt as the field and the toggle; rowOf above
// covers which row a hit lands on.
test('the shortcut turns the band into search, the prompt is the field, Enter moves on, again ends it', async ($, on) => {
  const toasts: string[] = []
  const fills: string[] = []
  let draft = 'half-typed prompt'
  on('tool.register', () => ({ value: { tool: 'mcp__run-deck__request_user_action' } }))
  on('command.register', () => ({ value: { command: 'deck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('env.get', () => ({ value: undefined }))
  on('session.messages', () => ({ value: MESSAGES }))
  on('prompt.read', () => ({ value: { text: draft, cursor: draft.length } }))
  on('prompt.fill', (_: any, e: any) => {
    fills.push(e.text)
    draft = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('prompt.edit', (_: any, e: any) => {
    const text = e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end)
    return { text, cursor: e.start + e.inputText.length }
  })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('ui.toast', (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.status', () => ({ value: undefined }))
  const clock = mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.command.run({ command: 'deck-search', args: '' })
  await clock.advance(1)
  expect(fills).toEqual([''])

  await $.prompt.edit({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText: 'redis' } as any)

  for (const surface of ['terminal', 'desktop'] as const) {
    const band = await $.ui.mount({ ...BAND, surface })
    expect((await band.find({ type: 'Text', text: /Search/ }))?.text).toContain('last answer')
    expect((await band.find({ key: 'h0' }))?.text).toContain('Sessions live in redis too.')
    expect(await band.find({ key: 'h1' })).toBeUndefined()
    // One hit: nothing to step through, so no next / previous.
    expect(await band.find({ key: 'snext' })).toBeUndefined()
    expect(await band.find({ key: 'sprev' })).toBeUndefined()
    await band.press({ key: 'scope' })
    expect(await band.find({ key: 'h2' })).toBeDefined()
    expect(await band.find({ key: 'snext' })).toBeDefined()
    expect(await band.find({ key: 'sprev' })).toBeDefined()
    await band.press({ key: 'scope' })
    await band.unmount()
  }

  // Enter searches on and sends nothing.
  const sent = await $.prompt.submit({ text: 'redis', origin: { kind: 'composer' } } as any)
  expect('drop' in sent && sent.drop).toBe('Search: 1 hit')

  // No transcript row drawn yet: a press says so instead of scrolling nowhere.
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await band.press({ key: 'h0' })
  expect(toasts.at(-1)).toContain('not drawn')
  await band.unmount()

  // Browsing the whole session: n / j and N / k in the prompt move, and are not typed.
  const scoped = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await scoped.press({ key: 'scope' })
  await scoped.unmount()
  expect('drop' in (await $.prompt.submit({ text: 'redis', origin: { kind: 'composer' } } as any))).toBe(true)
  const key = (k: string, shift?: true) =>
    $.prompt.edit({ origin: { kind: 'composer' }, key: { key: k, ...(shift ? { shift } : {}) }, text: 'redis', cursor: 5, start: 5, end: 5, inputText: k } as any)
  expect((await key('j')).text).toBe('redis')
  let browse = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await browse.find({ type: 'Text', text: /Search/ }))?.text).toContain('2/3')
  await browse.unmount()
  await key('N', true)
  await key('k')
  browse = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await browse.find({ type: 'Text', text: /Search/ }))?.text).toContain('3/3')
  await browse.unmount()
  // Any other key refines the query and stops browsing.
  expect((await key('x')).text).toBe('redisx')

  await $.command.run({ command: 'deck-search', args: '' })
  await clock.advance(1)
  expect(fills.at(-1)).toBe('half-typed prompt')

  await $.command.run({ command: 'deck-search', args: 'redis' })
  await $.command.run({ command: 'deck-search-scope', args: '' })
  await $.command.run({ command: 'deck-search-next', args: '' })
  const altBand = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await altBand.find({ type: 'Text', text: /Search/ }))?.text).toContain('whole session · 2/3')
  await altBand.unmount()
  await $.command.run({ command: 'deck-search-prev', args: '' })
  await $.command.run({ command: 'deck-search-scope', args: '' })
  const cmdBand = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await cmdBand.find({ type: 'Text', text: /Search/ }))?.text).toContain('last answer · 1/1')
  await cmdBand.unmount()
  // Ending it gives the draft back.
  await $.command.run({ command: 'deck-search', args: '' })
  await clock.advance(1)
  expect(fills.at(-1)).toBe('')
  const gone = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await gone.find({ key: 'h0' })).toBeUndefined()
  await gone.unmount()
  const after = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await after.find({ key: 'h0' })).toBeUndefined()
  await after.unmount()
})
