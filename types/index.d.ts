export type ActionKind = 'shell' | 'interactive' | 'manual' | 'slash' | 'reply'
export type ActionRisk = 'safe' | 'risky'
/** `skipped`: a reply not picked, because another reply of the deck was sent. */
export type ActionStatus = 'pending' | 'armed' | 'running' | 'done' | 'failed' | 'skipped'

export type Action = {
  id: string
  label: string
  command: string
  kind: ActionKind
  risk: ActionRisk
  why?: string
  cwd?: string
  status: ActionStatus
  exitCode?: number | null
  /** The last lines the command wrote, for the output pane. */
  output?: string[]
  /** What Claude is told: the tail of the output, or a note. */
  tail?: string
  isReported: boolean
}

/** One option of a choice. */
export type ChoiceOption = {
  id: string
  label: string
  description?: string
}

/**
 * A question with options: `isMulti` false is a radio group (pick one),
 * true a checkbox group (pick any). Each question has its own send row,
 * so one can be answered while the others stay open.
 */
export type Choice = {
  id: string
  question: string
  isMulti: boolean
  options: ChoiceOption[]
  /** The ids of the picked options. */
  picked: string[]
  /** The answer went to Claude; the question is shown as one sent line. */
  isSent?: boolean
}

export type Deck = {
  source: 'tool' | 'reply'
  summary: string
  actions: Action[]
  /** Questions the user answers with radio or checkbox rows under the actions. */
  choices?: Choice[]
  isHidden: boolean
  isContinued?: boolean
  /** Run all was pressed once over a risky command; a second press runs everything. */
  isAllArmed?: boolean
}

/** `answer`: the last reply only; `session`: every prompt and reply. */
export type SearchScope = 'answer' | 'session'

/**
 * Search mode: while `isOn` the band lists hits for the prompt's draft,
 * `at` the selected one; `stash` is the draft that was there before.
 */
export type Search = {
  isOn: boolean
  query: string
  scope: SearchScope
  at: number
  stash: string
  /** After Enter: n / j and N / k typed in the prompt move between hits instead of editing. */
  isBrowsing: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'run-deck': {
      deck: Shaped<Deck | null>
      /** The action whose output the pane shows. */
      selected: Shaped<string | null>
      /** Search mode: what the band looks for, where, and which hit is selected. */
      search: Shaped<Search>
    }
  }
}
