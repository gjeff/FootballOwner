import type { GameState } from '@/types/game'
import type { GameDate, Player, PlayerUnavailability } from '@/types/people'
import { simulationDate } from '../calendar/periods'

// Player Availability (Labor Relations §17): derived from a player's Unavailability records,
// never stored as a flag. Records belong to the player, not his franchise or contract, so they
// survive trades, releases and signings. Injuries, suspensions and strikes all use this.

/** Negative when a is earlier. Simulation dates are ISO strings, so they compare as text. */
export const compareGameDate = (a: GameDate, b: GameDate): number => (a < b ? -1 : a > b ? 1 : 0)

/** Today on the simulation calendar: the start of the current phase. */
export const today = (s: Pick<GameState, 'clock' | 'yearPlan'>): GameDate => simulationDate(s)

/** Started, and not yet expired. A null expiration lasts until the record is removed. */
export function isActive(u: PlayerUnavailability, at: GameDate): boolean {
  if (compareGameDate(u.startDate, at) > 0) return false
  return u.expirationDate === null || compareGameDate(at, u.expirationDate) < 0
}

export const activeUnavailability = (p: Player, at: GameDate) => p.unavailability.filter((u) => isActive(u, at))

/** Available only when no record applies; ending one reason leaves the others in force. */
export const isAvailable = (p: Player, at: GameDate) => !p.unavailability.some((u) => isActive(u, at))

/** Every player under contract with the franchise, available or not. */
export const contractedRoster = (s: GameState, teamId: string) => s.players.filter((p) => p.teamId === teamId)

/** Contracted players who can take part. Roster limits apply to this one (§18.2). */
export function availableRoster(s: GameState, teamId: string, at: GameDate = today(s)): Player[] {
  return contractedRoster(s, teamId).filter((p) => isAvailable(p, at))
}

/** Drop every record caused by one source, e.g. a strike that has been settled. */
export function removeUnavailabilityFrom(players: Player[], sourceId: string): Player[] {
  return players.map((p) =>
    p.unavailability.some((u) => u.sourceId === sourceId)
      ? { ...p, unavailability: p.unavailability.filter((u) => u.sourceId !== sourceId) }
      : p,
  )
}
