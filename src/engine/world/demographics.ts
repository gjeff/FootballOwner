import { POPULATION, REGIONAL_ECONOMY } from '@/data/economy'
import { getWorldData } from '@/data/world'
import type { Franchise } from '@/types/game'
import type {
  CityGeo,
  DemographicsRecord,
  FranchiseDemographics,
  GeoDemographicsData,
  GeoGroup,
  GeoHistoryRow,
  MarketGeo,
  NationGeo,
  WorldState,
} from '@/types/world'
import { GEO_HISTORY_FIELDS } from '@/types/world'
import type { Rng } from '../util/rng'
import { groupEntries, groupsOf } from './fans'

// Population, Regional Economy & Demographics (see "Detailed - Demographics").
// The world is kept as non-overlapping groups: each city (metro), the rest of each market
// outside its cities, and the rest of each nation outside its markets. Each grows on its own,
// and inclusive totals are always sums of groups, so the hierarchy can never be inconsistent.

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))
const r5 = (v: number) => Math.round(v * 100000) / 100000
const r2 = (v: number) => Math.round(v * 100) / 100

function groupFrom(d: GeoDemographicsData, year: number): GeoGroup {
  const baselineGrowth = year >= POPULATION.commonBaselineFrom ? POPULATION.commonBaselineGrowth : d.baselineGrowth
  return {
    population: d.population,
    baselineGrowth,
    growth: baselineGrowth,
    momentum: 0,
    economicStrength: d.economicStrength,
    sportsFanPct: d.sportsFanPct,
    footballFanPct: d.footballFanPct,
    leagueFanPct: d.leagueFanPct,
    sportsBias: 1, // set against the nation once the whole world is built
    footballBias: 1,
  }
}

/** Keep 0 <= league <= football <= sports <= 1. */
export function orderPcts(g: GeoGroup): GeoGroup {
  const sports = clamp(g.sportsFanPct, [0, 1])
  const football = clamp(g.footballFanPct, [0, sports])
  return { ...g, sportsFanPct: sports, footballFanPct: football, leagueFanPct: clamp(g.leagueFanPct, [0, football]) }
}

/**
 * The part of an inclusive area outside its listed children: its population, and per-person
 * values worked out so that the children plus the rest add back up to the area's totals.
 */
function restOf(parent: GeoDemographicsData, children: GeoDemographicsData[], year: number): GeoGroup {
  const childPop = children.reduce((t, c) => t + c.population, 0)
  const pop = Math.max(0, parent.population - childPop)
  const per = (f: (g: GeoDemographicsData) => number, fallback: number) => {
    if (pop <= 0) return fallback
    return (parent.population * f(parent) - children.reduce((t, c) => t + c.population * f(c), 0)) / pop
  }
  // Growth that makes the whole area grow at its own baseline next year.
  const growth = per((g) => g.baselineGrowth, parent.baselineGrowth)
  const group = groupFrom(
    {
      population: pop,
      baselineGrowth: r5(clamp(growth, POPULATION.growthLimits)),
      economicStrength: r2(clamp(per((g) => g.economicStrength, 100), REGIONAL_ECONOMY.limits)),
      sportsFanPct: r5(per((g) => g.sportsFanPct, 0)),
      footballFanPct: r5(per((g) => g.footballFanPct, 0)),
      leagueFanPct: r5(per((g) => g.leagueFanPct, 0)),
    },
    year,
  )
  return orderPcts(group)
}

/** Each nation's population-weighted Relative Economic Strength is 100 by definition. */
function normalizeStrength(w: WorldState): WorldState {
  const totals = new Map<string, { pop: number; weighted: number }>()
  for (const { nationId, group } of groupEntries(w)) {
    const t = totals.get(nationId) ?? { pop: 0, weighted: 0 }
    t.pop += group.population
    t.weighted += group.population * group.economicStrength
    totals.set(nationId, t)
  }
  const factor = (nationId: string) => {
    const t = totals.get(nationId)
    return t && t.weighted > 0 ? (100 * t.pop) / t.weighted : 1
  }
  const fix = (g: GeoGroup, nationId: string) => ({ ...g, economicStrength: r2(g.economicStrength * factor(nationId)) })
  return mapGroups(w, fix)
}

export function mapGroups(w: WorldState, f: (g: GeoGroup, nationId: string) => GeoGroup): WorldState {
  const cities: Record<string, CityGeo> = {}
  const markets: Record<string, MarketGeo> = {}
  const nations: Record<string, NationGeo> = {}
  for (const [id, m] of Object.entries(w.markets)) markets[id] = { ...m, rest: f(m.rest, m.nationId) }
  for (const [id, c] of Object.entries(w.cities)) cities[id] = { ...c, group: f(c.group, w.markets[c.marketId]!.nationId) }
  for (const [id, n] of Object.entries(w.nations)) nations[id] = { ...n, rest: f(n.rest, id) }
  return { ...w, cities, markets, nations }
}

const roundGroup = (g: GeoGroup): GeoGroup => ({
  population: Math.round(g.population),
  baselineGrowth: r5(g.baselineGrowth),
  growth: r5(g.growth),
  momentum: r5(g.momentum),
  economicStrength: r2(g.economicStrength),
  sportsFanPct: r5(g.sportsFanPct),
  footballFanPct: r5(g.footballFanPct),
  leagueFanPct: r5(g.leagueFanPct),
  sportsBias: r5(g.sportsBias),
  footballBias: r5(g.footballBias),
})

/** Football fans as a share of sports fans. */
export const footballShareOf = (g: Pick<GeoGroup, 'sportsFanPct' | 'footballFanPct'>) =>
  g.sportsFanPct > 0 ? g.footballFanPct / g.sportsFanPct : 0

/** Population-weighted sports and football interest of each nation, inclusive of every group in it. */
function nationalInterest(w: WorldState): Record<string, { sports: number; football: number }> {
  const t: Record<string, { pop: number; sports: number; football: number }> = {}
  for (const { nationId, group: g } of groupEntries(w)) {
    const n = (t[nationId] ??= { pop: 0, sports: 0, football: 0 })
    n.pop += g.population
    n.sports += g.population * g.sportsFanPct
    n.football += g.population * g.footballFanPct
  }
  return Object.fromEntries(Object.entries(t).map(([id, n]) => [id, n.pop > 0 ? { sports: n.sports / n.pop, football: n.football / n.pop } : { sports: 0, football: 0 }]))
}

/** Each area's starting gap from its nation, which its interest keeps pulling toward. */
function setBiases(w: WorldState): WorldState {
  const nat = nationalInterest(w)
  return mapGroups(w, (g, nationId) => {
    const n = nat[nationId]!
    const nShare = n.sports > 0 ? n.football / n.sports : 0
    return {
      ...g,
      sportsBias: r5(n.sports > 0 ? g.sportsFanPct / n.sports : 1),
      footballBias: r5(nShare > 0 ? footballShareOf(g) / nShare : 1),
    }
  })
}

/** This year's populations and every franchise's fans, with the areas they belonged to. */
export function demographicsRecord(w: WorldState, teams: Franchise[]): DemographicsRecord {
  const groups: Record<string, GeoHistoryRow> = {}
  for (const { key, group } of groupEntries(w)) {
    const g = roundGroup(group)
    groups[key] = GEO_HISTORY_FIELDS.map((f) => g[f]) as GeoHistoryRow
  }
  const franchises = teams.map((t) => {
    const { marketId, nationId } = groupsOf(w, t.cityId)
    return { franchiseId: t.id, cityId: t.cityId, marketId, nationId, fans: t.fans }
  })
  return { year: w.year, groups, franchises }
}

/** A new game's world, from the start year's data file. History is added by the caller. */
export function initWorld(startYear: number): WorldState {
  const d = getWorldData(startYear)
  const cities: Record<string, CityGeo> = {}
  const markets: Record<string, MarketGeo> = {}
  const nations: Record<string, NationGeo> = {}
  for (const c of d.cities) cities[c.id] = { marketId: c.marketId, group: orderPcts(groupFrom(c, startYear)), ...(c.climateType ? { climateType: c.climateType } : {}) }
  for (const m of d.markets) {
    markets[m.id] = { name: m.name, nationId: m.nationId, rest: restOf(m, d.cities.filter((c) => c.marketId === m.id), startYear) }
  }
  for (const n of d.nations) nations[n.id] = { name: n.name, rest: restOf(n, d.markets.filter((m) => m.nationId === n.id), startYear) }
  return setBiases(normalizeStrength({ year: startYear, cities, markets, nations, history: [] }))
}

/** Starting fan percentages for a founding franchise. */
export const foundingFans = (startYear: number): FranchiseDemographics => structuredClone(getWorldData(startYear).franchiseFans)

function grow(g: GeoGroup, year: number, rng: Rng): GeoGroup {
  // From 2025 every area shares one modest baseline; populations themselves are kept as they are.
  const baselineGrowth = year >= POPULATION.commonBaselineFrom ? POPULATION.commonBaselineGrowth : g.baselineGrowth
  const momentum = POPULATION.momentumPersistence * g.momentum + rng.normal(0, POPULATION.momentumVolatility)
  const growth = clamp(baselineGrowth + momentum, POPULATION.growthLimits)
  const e = REGIONAL_ECONOMY
  const economicStrength = clamp(g.economicStrength + e.reversion * (100 - g.economicStrength) + rng.normal(0, e.volatility), e.limits)
  return orderPcts({ ...g, population: g.population * (1 + growth), baselineGrowth, growth, momentum, economicStrength })
}

/**
 * Start of League Year, first part: population and regional economy move to `year` for every
 * area, franchise or not. Fan percentages are left to the Popularity step, so population
 * growth grows fan bases. Does nothing if already at `year`. Nothing is recorded here.
 */
export function growWorld(w: WorldState, year: number, rng: Rng): WorldState {
  if (w.year >= year) return w
  const next = mapGroups({ ...w, year }, (g) => grow(g, year, rng))
  return mapGroups(normalizeStrength(next), roundGroup)
}

/** Close the year's demographics: round, then add the annual history record. */
export function recordWorld(w: WorldState, teams: Franchise[]): WorldState {
  const rounded = mapGroups(w, roundGroup)
  return { ...rounded, history: [...w.history, demographicsRecord(rounded, teams)] }
}
