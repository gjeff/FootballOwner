import { EVENT_CATALOG } from '@/data/events'
import { ACCESS_GROWTH, TRAVEL_COST } from '@/data/technology'
import type { GameState } from '@/types/game'
import type { MediaAccess, TechnologyRecord, TechnologyState } from '@/types/technology'
import type { EventsView } from '../events/innovations'
import { noAccess } from './media'
import { innovationTravelCost } from './transport'

// Technology & Infrastructure background processing (T&I §13.1). Runs after the year's events,
// so innovations that arrive this year already count.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

const media = EVENT_CATALOG.definitions.filter((d) => d.innovationData?.accessibility)

/**
 * One year of public adoption (T&I §5.4): a medium starts at its seed the year it arrives,
 * then grows along a logistic curve toward saturation. `pace` scales growth with the economy.
 */
export function stepAccess(
  prev: MediaAccess,
  s: EventsView,
  year: number,
  pace: number,
): MediaAccess {
  const next = { ...prev }
  for (const d of media) {
    const acc = d.innovationData!.accessibility!
    const rec = s.events?.completed[d.id]
    if (!rec || rec.firstOccurrenceYear > year) continue
    const a = next[acc.medium]
    next[acc.medium] =
      rec.firstOccurrenceYear === year || a <= 0
        ? Math.max(a, acc.seed)
        : Math.min(acc.ceiling, a + acc.growth * pace * a * (1 - a / acc.ceiling))
  }
  return next
}

/** Continuous transport gains (T&I §11.3): close part of the gap to the floor each year after the timeline. */
const stepEfficiency = (efficiency: number, year: number) =>
  year > TRAVEL_COST.continuousFrom
    ? efficiency - TRAVEL_COST.continuousRate * (efficiency - TRAVEL_COST.efficiencyFloor)
    : efficiency

const record = (
  t: Pick<TechnologyState, 'year' | 'travelCostIndex' | 'access'>,
): TechnologyRecord => ({
  year: t.year,
  travelCostIndex: Math.round(t.travelCostIndex * 10) / 10,
  access: { ...t.access },
})

/**
 * New game: replay the technology already in place by the start year with a normal economy
 * (T&I §11.1). Expects the events to be founded, so earlier innovations count as done.
 */
export function initTechnology(s: EventsView): TechnologyState {
  const year = s.clock.leagueYear
  const arrivals = media
    .map((d) => s.events?.completed[d.id]?.firstOccurrenceYear)
    .filter((y): y is number => y !== undefined)
  let access = noAccess()
  for (let y = Math.min(year, ...arrivals); y <= year; y++) access = stepAccess(access, s, y, 1)
  let efficiency = 1
  for (let y = TRAVEL_COST.continuousFrom + 1; y <= year; y++)
    efficiency = stepEfficiency(efficiency, y)
  const travelCostIndex = innovationTravelCost(s, year) * efficiency
  return {
    year,
    travelCostIndex,
    efficiency,
    access,
    history: [record({ year, travelCostIndex, access })],
  }
}

export function foundTechnology(state: GameState): GameState {
  return { ...state, technology: initTechnology(state) }
}

/**
 * Start of League Year: advance accessibility and the Travel Cost Index to this year. A strong
 * economy speeds adoption; event-driven inflation (fuel shocks, wars) raises travel costs for
 * as long as it lasts. Expects the economy and the year's events to be processed. Safe to run twice.
 */
export function startTechnologyYear(state: GameState): GameState {
  let tech = state.technology
  if (tech.year >= state.clock.leagueYear) return state
  const { actual, underlying } = state.economy
  const pace = clamp(
    1 + ACCESS_GROWTH.sensitivity * (actual.growth - ACCESS_GROWTH.normalGrowth),
    ...ACCESS_GROWTH.limits,
  )
  const shock =
    1 + TRAVEL_COST.shockSensitivity * Math.max(0, actual.inflation - underlying.inflation)
  for (let year = tech.year + 1; year <= state.clock.leagueYear; year++) {
    const access = stepAccess(tech.access, state, year, pace)
    const efficiency = stepEfficiency(tech.efficiency, year)
    const travelCostIndex = innovationTravelCost(state, year) * efficiency * shock
    tech = {
      year,
      travelCostIndex,
      efficiency,
      access,
      history: [...tech.history, record({ year, travelCostIndex, access })],
    }
  }
  return { ...state, technology: tech }
}
