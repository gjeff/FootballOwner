import { POPULATION, REGIONAL_ECONOMY } from '@/data/economy'
import { getCity } from '@/data/cities'
import { allWorldData, getWorldData } from '@/data/world'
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
import { groupEntries, groupsOf, marketPopulation } from './fans'
import { distanceMiles } from '../league/geo'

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

// ---- Standardized City Populations (Jeff, Dec 14) ----
// A New Game option that takes away the big-market / small-market advantage the owner can't
// control: every city has the same population, and every market the same size, so a club can be
// placed anywhere and have a chance. At the start the cities also share the same interest in
// sports, football and the league and the same regional economy; from then on fans are earned
// (a winning club's city still grows its fan base), but populations and the regional economy are
// evened out again every year. Each nation's total population is kept: the difference goes to,
// or comes from, the part of the nation outside its markets.

type Equal = 'start' | 'year'

/**
 * `league`: at the start, the league's own cities set the standard (their average size, their
 * average market around them, their interest), so the game keeps the scale of its era. Every
 * other city is made the same too: relocation and expansion have no edge either. Each year
 * after that, populations are simply evened out at their average.
 */
function equalize(w: WorldState, when: Equal, league: string[] = []): WorldState {
  const before = nationTotals(w)
  const all = Object.values(w.cities).map((c) => c.group)
  const mine = league.map((id) => w.cities[id]?.group).filter((g): g is GeoGroup => !!g)
  const cities = when === 'start' && mine.length ? mine : all
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  const weighted = (gs: GeoGroup[], f: (g: GeoGroup) => number) => {
    const pop = gs.reduce((t, g) => t + g.population, 0)
    return pop > 0 ? gs.reduce((t, g) => t + g.population * f(g), 0) / pop : mean(gs.map(f))
  }
  const evenOut = (gs: GeoGroup[]) => {
    const shared: Partial<GeoGroup> = {
      economicStrength: weighted(gs, (g) => g.economicStrength),
      baselineGrowth: mean(gs.map((g) => g.baselineGrowth)),
      growth: mean(gs.map((g) => g.growth)),
      momentum: when === 'start' ? 0 : mean(gs.map((g) => g.momentum)),
    }
    if (when === 'start') {
      shared.sportsFanPct = weighted(gs, (g) => g.sportsFanPct)
      shared.footballFanPct = weighted(gs, (g) => g.footballFanPct)
      shared.leagueFanPct = weighted(gs, (g) => g.leagueFanPct)
    }
    return shared
  }

  const cityPop = mean(cities.map((g) => g.population))
  const cityShared = evenOut(cities)
  const nextCities: Record<string, CityGeo> = {}
  for (const [id, c] of Object.entries(w.cities)) nextCities[id] = { ...c, group: orderPcts({ ...c.group, ...cityShared, population: cityPop }) }

  // Markets: the same total size, cities included, so a market with two cities has less around them.
  const inMarket = (marketId: string) => Object.values(nextCities).filter((c) => c.marketId === marketId).length * cityPop
  const marketIds = Object.keys(w.markets)
  // At least big enough for the market with the most cities, so no market's rest goes negative
  // and every club's market (its market outside its own city) is exactly the same size.
  const mostCities = Math.max(0, ...marketIds.map((id) => inMarket(id) / (cityPop || 1)))
  const marketOf = (id: string) => w.markets[id]!.rest.population + Object.values(w.cities).filter((c) => c.marketId === id).reduce((t, c) => t + c.group.population, 0)
  // The market around a club's city: its market less its own city, averaged over the league's clubs.
  const around = when === 'start' && mine.length
    ? mean(league.filter((id) => w.cities[id]).map((id) => marketOf(w.cities[id]!.marketId) - w.cities[id]!.group.population))
    : mean(marketIds.map(marketOf)) - cityPop
  const marketSize = Math.max(mostCities * cityPop, cityPop + Math.max(0, around))
  const marketShared = evenOut(marketIds.map((id) => w.markets[id]!.rest))
  const nextMarkets: Record<string, MarketGeo> = {}
  for (const id of marketIds) {
    const m = w.markets[id]!
    nextMarkets[id] = { ...m, rest: orderPcts({ ...m.rest, ...marketShared, population: Math.max(0, marketSize - inMarket(id)) }) }
  }

  const mid: WorldState = { ...w, cities: nextCities, markets: nextMarkets }
  const after = nationTotals(mid)
  const nations: Record<string, NationGeo> = {}
  for (const [id, n] of Object.entries(w.nations)) {
    nations[id] = { ...n, rest: { ...n.rest, population: Math.max(0, n.rest.population + (before.get(id) ?? 0) - (after.get(id) ?? 0)) } }
  }
  return { ...mid, nations }
}

function nationTotals(w: WorldState): Map<string, number> {
  const out = new Map<string, number>()
  for (const { nationId, group } of groupEntries(w)) out.set(nationId, (out.get(nationId) ?? 0) + group.population)
  return out
}

/** The climate of the nearest city that has one in the world data. */
function nearestClimate(cityId: string): CityGeo['climateType'] {
  const at = getCity(cityId)
  let best: { miles: number; climate: CityGeo['climateType'] } | null = null
  for (const c of allWorldData().flatMap((d) => d.cities)) {
    if (!c.climateType) continue
    const miles = distanceMiles(at, getCity(c.id))
    if (!best || miles < best.miles) best = { miles, climate: c.climateType }
  }
  return best?.climate
}

/**
 * A club can be placed anywhere when cities are standardized (Jeff, Dec 14), also in a city the
 * start year has no data for: it gets the standard city in a standard market of its own, taken
 * from the part of the nation outside its markets. `w` is already equalized.
 */
function addStandardCity(w: WorldState, cityId: string): WorldState {
  const [city] = Object.values(w.cities)
  const [model] = Object.entries(w.markets)
  if (w.cities[cityId] || !city || !model) return w
  const [modelId, market] = model
  const size = marketPopulation(w, modelId)
  const nation = w.nations[market.nationId]!
  const marketId = `${cityId}-area`
  const climateType = nearestClimate(cityId)
  return {
    ...w,
    cities: { ...w.cities, [cityId]: { marketId, group: { ...city.group }, ...(climateType ? { climateType } : {}) } },
    markets: { ...w.markets, [marketId]: { name: `${getCity(cityId).name} area`, nationId: market.nationId, rest: { ...market.rest, population: Math.max(0, size - city.group.population) } } },
    nations: { ...w.nations, [market.nationId]: { ...nation, rest: { ...nation.rest, population: Math.max(0, nation.rest.population - size) } } },
  }
}

/** A new game's world, from the start year's data file. History is added by the caller. */
export function initWorld(startYear: number, standard = false, leagueCities: string[] = []): WorldState {
  const d = getWorldData(startYear)
  const cities: Record<string, CityGeo> = {}
  const markets: Record<string, MarketGeo> = {}
  const nations: Record<string, NationGeo> = {}
  for (const c of d.cities) cities[c.id] = { marketId: c.marketId, group: orderPcts(groupFrom(c, startYear)), ...(c.climateType ? { climateType: c.climateType } : {}) }
  for (const m of d.markets) {
    markets[m.id] = { name: m.name, nationId: m.nationId, rest: restOf(m, d.cities.filter((c) => c.marketId === m.id), startYear) }
  }
  for (const n of d.nations) nations[n.id] = { name: n.name, rest: restOf(n, d.markets.filter((m) => m.nationId === n.id), startYear) }
  const w: WorldState = { year: startYear, cities, markets, nations, history: [], ...(standard ? { standard: true } : {}) }
  return setBiases(normalizeStrength(standard ? leagueCities.reduce(addStandardCity, equalize(w, 'start', leagueCities)) : w))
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
  const grown = mapGroups({ ...w, year }, (g) => grow(g, year, rng))
  const next = w.standard ? equalize(grown, 'year') : grown
  return mapGroups(normalizeStrength(next), roundGroup)
}

/** Close the year's demographics: round, then add the annual history record. */
export function recordWorld(w: WorldState, teams: Franchise[]): WorldState {
  const rounded = mapGroups(w, roundGroup)
  return { ...rounded, history: [...w.history, demographicsRecord(rounded, teams)] }
}
