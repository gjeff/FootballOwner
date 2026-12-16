import stories from './stories.json'

// Real life for the ticker (Jeff, Dec 15): the outside world and football's real history.
// GENERATED from the Historical Notes and light-story spreadsheets by tools/gen_real_life.py.

export interface RealLifeStory {
  id: string
  /** As precisely as it is known: "1927-09-30", "1927-05" or "1927". Light stories have none. */
  date?: string
  headline: string
  body: string
  why?: string
  /** Real football: "In Real-Life Football". */
  football?: boolean
  importance: number
  /** Death and disaster: rarer, and never a look back. */
  grim?: boolean
  /** Tied to no date: any time in the years from..to, or only in `month` when it is seasonal. */
  light?: boolean
  from?: number
  to?: number
  month?: number
}

export const REAL_LIFE_STORIES = stories as RealLifeStory[]
