import { ERA_OVERHEAD, MARKET } from '@/data/finance'
import { interpolate } from '../util/interpolate'
import type { GameState } from '@/types/game'
import { footballAudience } from '../world/fans'
import { priceIndexFor } from '../world/economy'

// How finance reads the simulated world. All baseline amounts (data/finance.ts, data/league.ts)
// are in 2000 dollars at 2000 prosperity. Converting one to this year's money takes:
//   - the price level (inflation), for everything;
//   - prosperity, real income per person (2000 = 1), for things people pay or are paid,
//     each with its own sensitivity (MARKET.*Elasticity);
//   - for revenue, the size of the audience, from population and demographics.

type Economy = Pick<GameState, 'economy'>

/** Price level for a year the game has reached, 2000 = 1. */
export const priceLevel = (s: Economy, year: number) => priceIndexFor(s.economy, year) / 100

/** A 2000-dollar amount in this year's dollars, times any real-terms factor. */
export const nominal = (s: Economy, year: number, real: number, factor = 1) => real * priceLevel(s, year) * factor

/** Organizational overhead for a year, relative to the modern level (data/finance ERA_OVERHEAD). */
export const eraOverhead = (year: number) => interpolate(ERA_OVERHEAD, year)

/** The economy's borrowing rate this year, before the franchise's own risk premium. */
export const baseRate = (s: Economy) => s.economy.actual.baseRate

/** National real income per person, 2000 = 1. */
export const prosperity = (s: Economy) => s.economy.growthIndex / 100

/** What wages follow. Football pay expectations live in the labor salary reference (labor/market.ts). */
export const wageFactor = (s: Economy) => prosperity(s) ** MARKET.wageElasticity

/** Real income per person in one area: the nation's prosperity times its Relative Economic Strength. */
export const localProsperity = (s: Economy, strength: number) => prosperity(s) * (strength / 100)

/** How much people in an area will pay for tickets, concessions and the like. */
export const spendingFactor = (s: Economy, strength: number) => localProsperity(s, strength) ** MARKET.spendingElasticity

/**
 * Football fans around a franchise's city, by level, in thousands, weighted for what media
 * and sponsors will pay to reach them.
 */
export function localAudience(s: Pick<GameState, 'economy' | 'world'>, cityId: string) {
  const a = footballAudience(s.world, cityId)
  const thousands = (a.metro.football + MARKET.marketAudienceWeight * a.market.football) / 1000
  return { thousands, valueFactor: spendingFactor(s, a.metro.strength) }
}

/** Every football fan in the nation, in thousands, for league-wide media and sponsorship. */
export function nationalAudience(s: Pick<GameState, 'economy' | 'world'>): number {
  let fans = 0
  for (const c of Object.values(s.world.cities)) fans += c.group.population * c.group.footballFanPct
  for (const m of Object.values(s.world.markets)) fans += m.rest.population * m.rest.footballFanPct
  for (const n of Object.values(s.world.nations)) fans += n.rest.population * n.rest.footballFanPct
  return fans / 1000
}
