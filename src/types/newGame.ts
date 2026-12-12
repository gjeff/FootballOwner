import type { GameOptions } from './game'

export interface NewGameConfig {
  startYear: number
  cityId: string
  teamLocationName: string
  /** Blank gets a random mascot. */
  mascotName?: string
  /** Blank or invalid gets the city's default. */
  abbreviation?: string
  leagueName: string
  teamCount: number
  options: GameOptions
}
