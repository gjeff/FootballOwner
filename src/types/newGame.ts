import type { GameOptions, RuleId, RuleValue } from './game'

export interface NewGameConfig {
  startYear: number
  cityId: string
  teamLocationName: string
  /** Blank gets a random mascot. */
  mascotName?: string
  /** Blank or invalid gets the city's default. */
  abbreviation?: string
  /** The owner's team colors; missing gets one of the standard pairs. */
  colors?: { primary: string; accent: string }
  leagueName: string
  teamCount: number
  /**
   * Start a new league in this year, or continue the era's existing one (Jeff, Dec 14). Missing:
   * a takeover era continues its league, an earlier one starts new.
   */
  leagueType?: 'new' | 'existing'
  options: GameOptions
  /**
   * A new league's starting rules where they differ from the era's (Jeff, Dec 14). Ignored for
   * an existing league; values not possible at the start are left out.
   */
  startingRules?: Record<RuleId, RuleValue>
}
