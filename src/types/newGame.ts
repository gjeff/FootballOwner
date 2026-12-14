import type { GameOptions } from './game'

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
}
