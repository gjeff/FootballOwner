import { CONDITION_THRESHOLDS, ECONOMY_LIMITS, NORMAL_ECONOMY } from '@/data/economy'
import { MARKET } from '@/data/finance'
import { getWorldData, getWorldEvents } from '@/data/world'
import type { EconomicCondition, EconomicValues, EconomyRecord, EconomyState, WorldEvent, WorldEventsState } from '@/types/world'
import type { Rng } from '../util/rng'
import { activeEvents, adjustmentFor, extendSchedule } from './events'

// Overall Economy (see "Detail - Overall Economy"). Updated once a year at the Start of
// League Year. Underlying values are the normal economy; actual values add World Events.
// Next year's normal fluctuation starts from this year's underlying values, so an event's
// effect ends with the event, while the damage stays in the cumulative indices.

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))
const r4 = (v: number) => Math.round(v * 10000) / 10000
const r2 = (v: number) => Math.round(v * 100) / 100

function withEvents(events: WorldEvent[], year: number, u: EconomicValues): EconomicValues {
  const adj = adjustmentFor(events, year)
  return {
    inflation: r4(clamp(u.inflation + adj.inflation, ECONOMY_LIMITS.inflation)),
    growth: r4(clamp(u.growth + adj.growth, ECONOMY_LIMITS.growth)),
    baseRate: r4(clamp(u.baseRate + adj.rate, ECONOMY_LIMITS.baseRate)),
  }
}

/** A description of the year, from this year and the two before it. Informational only. */
export function deriveCondition(actual: EconomicValues, previousGrowth: number[]): EconomicCondition {
  const t = CONDITION_THRESHOLDS
  const recent = [actual.growth, ...previousGrowth.slice(-2)]
  const average = recent.reduce((s, g) => s + g, 0) / recent.length
  if (actual.growth <= t.depressionGrowth || (recent.length === 3 && average <= t.depressionAverage)) return 'Depression'
  if (actual.growth <= t.recessionGrowth) return 'Recession'
  if (actual.inflation <= t.deflation) return 'Deflation'
  if (actual.inflation >= t.highInflation) return 'High Inflation'
  if (actual.growth >= t.boomGrowth) return 'Economic Boom'
  if (actual.growth <= t.slowdownGrowth) return 'Economic Slowdown'
  return 'Normal Growth'
}

function record(e: Omit<EconomyState, 'history'>, events: WorldEvent[]): EconomyRecord {
  return {
    year: e.year,
    underlying: e.underlying,
    actual: e.actual,
    priceIndex: e.priceIndex,
    growthIndex: e.growthIndex,
    nationalEarnings: e.nationalEarnings,
    condition: e.condition,
    events: activeEvents(events, e.year).map((x) => x.id),
  }
}

/** A new game's economy: the start year's historical values, with the year's World Events applied. */
export function initEconomy(startYear: number, events: WorldEvent[]): EconomyState {
  const init = getWorldData(startYear).economy
  const underlying = { inflation: init.inflation, growth: init.growth, baseRate: init.baseRate }
  const actual = withEvents(events, startYear, underlying)
  const base = {
    year: startYear,
    underlying,
    actual,
    priceIndex: init.priceIndex,
    growthIndex: init.growthIndex,
    nationalEarnings: init.nationalEarnings,
    condition: deriveCondition(actual, []),
  }
  return { ...base, history: [record(base, events)] }
}

/** Normal fluctuation: each value drifts back toward its long-run mean, with a yearly surprise. */
function nextUnderlying(prev: EconomicValues, rng: Rng): EconomicValues {
  const n = NORMAL_ECONOMY
  const step = (v: number, p: { mean: number; persistence: number; volatility: number }) =>
    p.mean + p.persistence * (v - p.mean) + rng.normal(0, p.volatility)
  const inflation = clamp(step(prev.inflation, n.inflation), ECONOMY_LIMITS.inflation)
  const growth = clamp(step(prev.growth, n.growth), ECONOMY_LIMITS.growth)
  const target = n.realRate + inflation
  const baseRate = clamp(target + n.rateSmoothing * (prev.baseRate - target) + rng.normal(0, n.rateVolatility), ECONOMY_LIMITS.baseRate)
  return { inflation: r4(inflation), growth: r4(growth), baseRate: r4(baseRate) }
}

/**
 * Start of League Year: move the economy to `year`, extending the undisclosed fictional
 * schedule first. Does nothing if it's already there.
 */
export function advanceEconomy(e: EconomyState, world: WorldEventsState, year: number, rng: Rng): { economy: EconomyState; world: WorldEventsState } {
  if (e.year >= year) return { economy: e, world }
  let events = world.schedule
  let scheduledThrough = world.scheduledThrough
  if (scheduledThrough !== null) ({ events, scheduledThrough } = extendSchedule(events, scheduledThrough, getWorldEvents(), year, world.majorEvents, rng))

  const underlying = nextUnderlying(e.underlying, rng)
  const actual = withEvents(events, year, underlying)
  const base = {
    year,
    underlying,
    actual,
    priceIndex: r2(e.priceIndex * (1 + actual.inflation)),
    growthIndex: r2(e.growthIndex * (1 + actual.growth)),
    // Talent Pool §5.4: inflation times real wage growth, which follows real growth the same way
    // every other wage in the game does (MARKET.wageElasticity), so the two can't drift apart.
    nationalEarnings: r2(e.nationalEarnings * (1 + actual.inflation) * (1 + actual.growth) ** MARKET.wageElasticity),
    condition: deriveCondition(actual, e.history.map((h) => h.actual.growth)),
  }
  return {
    economy: { ...base, history: [...e.history, record(base, events)] },
    world: { ...world, schedule: events, scheduledThrough },
  }
}

/** Price index (2000 = 100) for any year the game has reached; the current one otherwise. */
export function priceIndexFor(e: EconomyState, year: number): number {
  if (year >= e.year) return e.priceIndex
  return e.history.find((h) => h.year === year)?.priceIndex ?? e.history[0]?.priceIndex ?? e.priceIndex
}
