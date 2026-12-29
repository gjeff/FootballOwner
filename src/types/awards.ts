import type { Position } from './people'

// Monthly and season honors (Jeff, Dec 29).

export type AwardId = 'mvp' | 'poy' | 'opoy' | 'dpoy' | 'stpoy' | 'hc' | 'oc' | 'dc' | 'man' | 'roy' | 'oroy' | 'droy' | 'comeback'

export interface AwardWinner {
  id: string
  /** Kept, since not everyone who leaves the game is remembered by the save. */
  name: string
  teamId: string
  /** Absent for a coach. */
  position?: Position
  /** Why he won. Kept for the latest season only. */
  text?: string
}

export type AllProSlot = Position | 'RET'
export interface AllProPick extends AwardWinner {
  slot: AllProSlot
}

export interface SeasonAwards {
  year: number
  /** Two-way football: one All-Pro eleven, and one award where there would be two. */
  twoWay?: boolean
  winners: Partial<Record<AwardId, AwardWinner>>
  first: AllProPick[]
  second: AllProPick[]
}
