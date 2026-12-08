import { getWorldEvents } from '@/data/world'
import type { EventSource, Franchise, GameState } from '@/types/game'
import type { EconomyState, WorldEventsState, WorldState } from '@/types/world'
import { createRng, type Rng } from '../util/rng'
import { demographicsRecord, growWorld, initWorld, recordWorld } from './demographics'
import { advanceEconomy, initEconomy } from './economy'
import { initialSchedule } from './events'

/**
 * New game: the World Events schedule, then the start year's economy and world exactly as the
 * data files give them. The founding year gets no annual update. Franchises already hold their
 * founding fan percentages.
 */
export function foundWorld(
  year: number,
  source: EventSource,
  franchises: Franchise[],
  rng: Rng,
): { economy: EconomyState; world: WorldState; worldEvents: WorldEventsState } {
  const { events: schedule, scheduledThrough } = initialSchedule(source, getWorldEvents(), year, rng)
  const world = initWorld(year)
  for (const f of franchises) {
    if (!world.cities[f.cityId]) throw new Error(`No world data for ${f.cityId} in ${year}`)
  }
  return {
    worldEvents: { schedule, scheduledThrough, majorEvents: source !== 'none' },
    economy: initEconomy(year, schedule),
    world: { ...world, history: [demographicsRecord(world, franchises)] },
  }
}

/**
 * March 1, first of all: the economy (extending the fictional schedule as needed), then
 * population and the regional economy for every area, then the year's demographics record.
 * Popularity (step 5) slots in between growth and the record, looking back on the season just
 * played. Safe to run twice: it only moves forward.
 */
export function startWorldYear(state: GameState): GameState {
  const year = state.clock.leagueYear
  if (state.economy.year >= year && state.world.year >= year) return state
  const rng = createRng(state.rngState)
  const { economy, world: worldEvents } = advanceEconomy(state.economy, state.worldEvents, year, rng)
  let world = state.world
  if (world.year < year) world = recordWorld(growWorld(world, year, rng), state.franchises)
  return { ...state, economy, worldEvents, world, rngState: rng.state() }
}
