import type { GameDate } from './people'

// What the owner sees after a Game Week or a phase (Jeff, Dec 15): his game and the biggest
// headlines, then, for those who care, what the rest of the league did. The scoreboard isn't
// stored: it is read from the season.

export interface ReviewHeadline {
  headline: string
  text?: string
  /** Opens this game. */
  gameId?: string
  /** Opens this news story. */
  newsId?: string
}

export interface ReviewGroup {
  label: string
  items: string[]
}

export interface Review {
  /** year:phase:week for a Game Week, year:phase for a phase. Changes with every review. */
  key: string
  kind: 'week' | 'phase'
  title: string
  date: GameDate
  /** Biggest first. In a Game Week the owner's game leads. */
  headlines: ReviewHeadline[]
  /** News for the owner himself: his club's stories, advice, and rule proposals (news ids). */
  desk: string[]
  /** The rest of the league's moves, by kind. The owner's own are left out. */
  around: ReviewGroup[]
  /** One light story (news id). */
  light?: string
  /** Storylines told lately, with how many reviews ago, so they don't run every week. */
  told: Record<string, number>
  /** The newest news story at the time: later ones belong to the next review. */
  newsThrough: string | null
}
