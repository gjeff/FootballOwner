import { EVENT_CATALOG } from '@/data/events'
import { ATTENDANCE_MOTIVATION, type FanLevel } from '@/data/popularity'
import { LONG_TRIPS, ROOM } from '@/data/relocation'
import { FAN_TRAVEL_BASE, FAN_TRAVEL_LIMITS, TRAVEL_COST } from '@/data/technology'
import type { TechnologyState } from '@/types/technology'
import { adoption, type EventsView } from '../events/innovations'

// Transportation (T&I §4). Both measurements come from the transport innovations that have
// happened and how far each has spread, so later-era starts need no extra data. Only the
// Travel Cost Index is stored, because world events and continuous gains move it as well.

const LEVELS: FanLevel[] = ['metro', 'market', 'national']

const transport = EVENT_CATALOG.definitions.filter(
  (d) => d.innovationData?.fanTravel || d.innovationData?.travelCost,
)

/** How practical it is to get to a franchise's home games from each tier (T&I §4.6). Not a share of people. */
export function fanTravelAccess(s: EventsView, year: number = s.clock.leagueYear): Record<FanLevel, number> {
  const out = { ...FAN_TRAVEL_BASE }
  for (const d of transport) {
    const f = d.innovationData?.fanTravel
    if (!f) continue
    const a = adoption(s, d.id, year)
    for (const level of LEVELS) out[level] += (f[level] ?? 0) * a
  }
  for (const level of LEVELS) out[level] = Math.min(FAN_TRAVEL_LIMITS[level], out[level])
  return out
}

const faster = EVENT_CATALOG.definitions.filter((d) => d.innovationData?.gameplay?.travelSpeed)
/** How fast a team gets about this year, door to door (Relocation, Jeff, Dec 31). */
export const teamMph = (s: EventsView): number => faster.reduce((t, d) => t + d.innovationData!.gameplay!.travelSpeed! * adoption(s, d.id), LONG_TRIPS.baseMph)
/** How far a club's following goes, in miles: next-door towns by train and streetcar, a couple of hours' drive today. */
export const clubReach = (s: EventsView): number => Math.min(ROOM.reach[1], Math.max(ROOM.reach[0], teamMph(s) * ROOM.perMph))

/** The Travel Cost Index from innovations alone, before continuous gains and world events. */
export function innovationTravelCost(s: EventsView, year: number = s.clock.leagueYear): number {
  let index = TRAVEL_COST.base
  for (const d of transport) {
    const c = d.innovationData?.travelCost
    if (c) index *= 1 - c * adoption(s, d.id, year)
  }
  return index
}

/** The stored index for a year the game has reached; the current value for anything later. */
export function travelCostIndexFor(tech: TechnologyState, year: number): number {
  if (year >= tech.year) return tech.travelCostIndex
  return (
    tech.history.find((r) => r.year === year)?.travelCostIndex ??
    tech.history[0]?.travelCostIndex ??
    tech.travelCostIndex
  )
}

export interface AttendancePropensity {
  franchise: Record<FanLevel, { casual: number; dieHard: number }>
  unaffiliated: Record<
    FanLevel,
    { nonSports: number; sports: number; football: number; league: number }
  >
}

/**
 * Attendance Propensity = Motivation × Fan Travel Accessibility, for every fan group and tier
 * (T&I §4.10). An input to attendance demand, never the chance that a person attends.
 */
export function attendancePropensity(s: EventsView, year: number = s.clock.leagueYear): AttendancePropensity {
  const access = fanTravelAccess(s, year)
  const M = ATTENDANCE_MOTIVATION
  const franchise = {} as AttendancePropensity['franchise']
  const unaffiliated = {} as AttendancePropensity['unaffiliated']
  for (const level of LEVELS) {
    const a = access[level]
    const u = M.unaffiliated[level]
    franchise[level] = { casual: M.franchise[level].casual * a, dieHard: M.franchise[level].dieHard * a }
    unaffiliated[level] = {
      nonSports: u.nonSports * a,
      sports: u.sports * a,
      football: u.football * a,
      league: u.league * a,
    }
  }
  return { franchise, unaffiliated }
}
