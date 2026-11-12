import type { SearchScope } from '../types'

/** What the search reads of a SessionMessage. */
export type SearchMessage = {
  role: 'user' | 'assistant'
  text: string
  toolResults?: readonly unknown[]
}

export type Hit = {
  role: 'user' | 'assistant'
  /** The matching line, trimmed. */
  line: string
  /** Where the match starts in `line`, and how long it is. */
  at: number
  length: number
  /** How many earlier hits had the same role and line: picks the transcript row when a line repeats. */
  nth: number
  /** How many hits share that role and line in all. */
  of: number
}

export const MAX_HITS = 200

/** A message the person sent (or a notification), not a tool result. */
export function isPrompt(m: SearchMessage): boolean {
  return m.role === 'user' && m.text.trim() !== '' && !(m.toolResults && m.toolResults.length > 0)
}

/** `answer`: Claude's text since the last prompt. `session`: every prompt and every reply. */
export function scopeOf(messages: readonly SearchMessage[], scope: SearchScope): SearchMessage[] {
  if (scope === 'session') return messages.filter(m => m.text.trim() !== '' && (m.role === 'assistant' || isPrompt(m)))
  let start = 0
  for (let i = messages.length - 1; i >= 0; i--) {
    if (isPrompt(messages[i])) {
      start = i + 1
      break
    }
  }
  return messages.slice(start).filter(m => m.role === 'assistant' && m.text.trim() !== '')
}

/** Lines holding `query`, oldest first; case-insensitive unless the query has a capital. */
export function findHits(messages: readonly SearchMessage[], query: string): Hit[] {
  const needle = query.trim()
  if (!needle) return []
  const isExact = /[A-Z]/.test(needle)
  const want = isExact ? needle : needle.toLowerCase()
  const hits: Hit[] = []
  const seen = new Map<string, number>()
  for (const m of messages) {
    for (const raw of m.text.split('\n')) {
      const line = raw.trim()
      const at = (isExact ? line : line.toLowerCase()).indexOf(want)
      if (at < 0) continue
      const id = `${m.role}\n${line}`
      const nth = seen.get(id) ?? 0
      seen.set(id, nth + 1)
      hits.push({ role: m.role, line, at, length: needle.length, nth, of: 0 })
      if (hits.length >= MAX_HITS) break
    }
    if (hits.length >= MAX_HITS) break
  }
  return hits.map(h => ({ ...h, of: seen.get(`${h.role}\n${h.line}`) ?? 1 }))
}

/** The part of a hit's line that fits `width`, cut around the match. */
export function snippet(hit: Hit, width: number): { before: string; match: string; after: string } {
  const lead = Math.max(0, Math.floor(width / 3))
  const from = hit.at > lead ? hit.at - lead : 0
  const before = (from > 0 ? '…' : '') + hit.line.slice(from, hit.at)
  return { before, match: hit.line.slice(hit.at, hit.at + hit.length), after: hit.line.slice(hit.at + hit.length) }
}

/**
 * The transcript row a hit lies in, from the rows drawn so far (oldest first).
 * Counted from the newest, since rows drawn before a reload are not known.
 */
export function rowOf(hit: Hit, rows: readonly { id: string; role: 'user' | 'assistant'; text: string }[]): string | null {
  const found = rows.filter(r => r.role === hit.role && r.text.includes(hit.line))
  if (found.length === 0) return null
  return found[Math.max(0, found.length - (hit.of - hit.nth))].id
}
