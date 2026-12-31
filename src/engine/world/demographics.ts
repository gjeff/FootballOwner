import { MARKET_AREA, POPULATION, REGIONAL_ECONOMY } from '@/data/economy'
import { getCity } from '@/data/cities'
import { allWorldData, getCountyData, getWorldData } from '@/data/world'
import type { Franchise } from '@/types/game'
import type {
  AudienceTotals,
  CityGeo,
  CountyGeo,
  DemographicsRecord,
  FranchiseDemographics,
  GeoDemographicsData,
  GeoGroup,
  NationGeo,
  WorldState,
} from '@/types/world'
import type { Rng } from '../util/rng'
import { withCollegeInterest } from './college'
import { exclusivePopulations, groupEntries } from './fans'
import { rememberPopulations } from './past'
import { distanceMiles } from '../league/geo'

// Population, Regional Economy & Demographics (see "Detailed - Demographics"), county-based
// (Jeff, Dec 19). The world is kept as non-overlapping groups: every county some city can reach,
// and the rest of each nation outside them. A city's metro is its home county and its market is
// every other county within MARKET_AREA.radiusMiles, so the markets of nearby cities overlap
// while each person is still counted once. Each group grows on its own, and every total is a sum
// of groups, so nothing can get out of step.
//
// A county starts at its census population for the start year (between censuses, the decade's
// trend) and grows each year at its own census trend from the start year to 2020, plus the usual
// random momentum; after the last census every area uses the common baseline. No past county
// populations are kept: only the current year's.

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))
const r5 = (v: number) => Math.round(v * 100000) / 100000
const r2 = (v: number) => Math.round(v * 100) / 100

// ---- Census series ----

/**
 * A census series at any year: the decade's growth between censuses, the last decade's carried
 * on after the last census. A county is 0 before it existed (its people are in the county it
 * came from), so it stays 0 until its first census.
 */
export function populationAt(series: number[], decades: number[], year: number): number {
  const last = decades.length - 1
  if (year <= decades[0]!) return series[0] ?? 0
  if (year >= decades[last]!) {
    const p0 = series[last - 1] ?? 0
    const p1 = series[last] ?? 0
    const rate = p0 > 0 && p1 > 0 ? (p1 / p0) ** (1 / (decades[last]! - decades[last - 1]!)) : 1
    return p1 * rate ** (year - decades[last]!)
  }
  let i = 0
  while (decades[i + 1]! <= year) i++
  const a = series[i] ?? 0
  const b = series[i + 1] ?? 0
  const t = (year - decades[i]!) / (decades[i + 1]! - decades[i]!)
  if (a <= 0) return 0
  return b > 0 ? a * (b / a) ** t : a + (b - a) * t
}

/** Annual growth that takes the series from `year` to its last census. */
export function censusTrend(series: number[], decades: number[], year: number): number {
  const lastYear = decades[decades.length - 1]!
  if (year >= lastYear) return POPULATION.commonBaselineGrowth
  const p0 = populationAt(series, decades, year)
  const p1 = series[series.length - 1] ?? 0
  return p0 > 0 && p1 > 0 ? (p1 / p0) ** (1 / (lastYear - year)) - 1 : 0
}

// ---- Groups ----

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

export function mapGroups(w: WorldState, f: (g: GeoGroup, nationId: string) => GeoGroup): WorldState {
  const counties: Record<string, CountyGeo> = {}
  const nations: Record<string, NationGeo> = {}
  for (const [id, c] of Object.entries(w.counties)) counties[id] = { ...c, group: f(c.group, c.nationId) }
  for (const [id, n] of Object.entries(w.nations)) nations[id] = { ...n, rest: f(n.rest, id) }
  return { ...w, counties, nations }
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
  return mapGroups(w, (g, nationId) => ({ ...g, economicStrength: r2(g.economicStrength * factor(nationId)) }))
}

/**
 * The start year's interest is assigned county by county from regional values, so the national
 * totals can drift from the world file's; scale each nation back to them (its sports, football
 * and league percentages), keeping every county's gap to the others.
 */
function matchNationalInterest(w: WorldState, targets: Map<string, GeoDemographicsData>): WorldState {
  const keys = ['sportsFanPct', 'footballFanPct', 'leagueFanPct'] as const
  const sums = new Map<string, { pop: number } & Record<(typeof keys)[number], number>>()
  for (const { nationId, group: g } of groupEntries(w)) {
    const t = sums.get(nationId) ?? { pop: 0, sportsFanPct: 0, footballFanPct: 0, leagueFanPct: 0 }
    t.pop += g.population
    for (const k of keys) t[k] += g.population * g[k]
    sums.set(nationId, t)
  }
  return mapGroups(w, (g, nationId) => {
    const t = sums.get(nationId)
    const target = targets.get(nationId)
    if (!t || !target || t.pop <= 0) return g
    const scaled = { ...g }
    for (const k of keys) {
      const now = t[k] / t.pop
      if (now > 0) scaled[k] = r5(g[k] * (target[k] / now))
    }
    return orderPcts(scaled)
  })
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

/** Each nation's whole population and fans. */
export function nationTotals(w: WorldState): Record<string, AudienceTotals> {
  const out: Record<string, AudienceTotals> = {}
  for (const { nationId, group: g } of groupEntries(w)) {
    const t = (out[nationId] ??= { population: 0, sports: 0, football: 0, league: 0 })
    t.population += g.population
    t.sports += g.population * g.sportsFanPct
    t.football += g.population * g.footballFanPct
    t.league += g.population * g.leagueFanPct
  }
  for (const t of Object.values(out)) {
    t.population = Math.round(t.population)
    t.sports = Math.round(t.sports)
    t.football = Math.round(t.football)
    t.league = Math.round(t.league)
  }
  return out
}

/** This year's nation totals and every franchise's fans, with the populations they applied to. */
export function demographicsRecord(w: WorldState, teams: Franchise[]): DemographicsRecord {
  const franchises = teams.map((t) => {
    const p = exclusivePopulations(w, t.cityId)
    return {
      franchiseId: t.id,
      cityId: t.cityId,
      pops: { metro: Math.round(p.metro), market: Math.round(p.market), national: Math.round(p.national) },
      fans: t.fans,
    }
  })
  return { year: w.year, nations: nationTotals(w), franchises }
}

// ---- Standardized City Populations (Jeff, Dec 14; county-based Dec 19) ----
// A New Game option that takes away the big-market / small-market advantage the owner can't
// control. Every league city gets a made-up metro and market of its own, each the average of the
// league cities' real metros (home counties) and markets at the start, so markets no longer
// overlap and every club's totals match. At the start they also share the same interest in
// sports, football and the league and the same regional economy; from then on fans are earned,
// but populations and the regional economy are evened out again every year. Each nation's total
// population is kept: the difference goes to, or comes from, the rest of the nation.

const STD = 'std:'
const stdMetro = (cityId: string) => `${STD}${cityId}`
const stdMarket = (cityId: string) => `${STD}${cityId}:market`

type Equal = 'start' | 'year'

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const weighted = (gs: GeoGroup[], f: (g: GeoGroup) => number) => {
  const pop = gs.reduce((t, g) => t + g.population, 0)
  return pop > 0 ? gs.reduce((t, g) => t + g.population * f(g), 0) / pop : mean(gs.map(f))
}

/** The values a set of groups share once evened out. */
function evenOut(gs: GeoGroup[], when: Equal): Partial<GeoGroup> {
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

function populationByNation(w: WorldState): Map<string, number> {
  const out = new Map<string, number>()
  for (const { nationId, group } of groupEntries(w)) out.set(nationId, (out.get(nationId) ?? 0) + group.population)
  return out
}

/** Keep each nation's total: the rest of the nation takes up the difference. */
function keepNationTotals(before: Map<string, number>, w: WorldState): WorldState {
  const after = populationByNation(w)
  const nations: Record<string, NationGeo> = {}
  for (const [id, n] of Object.entries(w.nations)) {
    nations[id] = { ...n, rest: { ...n.rest, population: Math.max(0, n.rest.population + (before.get(id) ?? 0) - (after.get(id) ?? 0)) } }
  }
  return { ...w, nations }
}

/** Start: the real county world becomes one made-up metro and market per league city. */
function standardStart(w: WorldState, league: string[]): WorldState {
  const before = populationByNation(w)
  const ids = [...new Set(league)].filter((id) => w.cities[id])
  const metros = ids.map((id) => w.counties[w.cities[id]!.metro]!.group)
  const marketKeys = ids.map((id) => w.cities[id]!.market.filter((k) => w.counties[k]))
  const marketPops = marketKeys.map((keys) => keys.reduce((t, k) => t + w.counties[k]!.group.population, 0))
  const marketGroups = [...new Set(marketKeys.flat())].map((k) => w.counties[k]!.group)
  const metroPop = mean(metros.map((g) => g.population))
  const marketPop = mean(marketPops)
  const metroShared = evenOut(metros, 'start')
  const marketShared = evenOut(marketGroups.length ? marketGroups : metros, 'start')
  const counties: Record<string, CountyGeo> = {}
  const cities: Record<string, CityGeo> = {}
  for (const id of ids) {
    const city = w.cities[id]!
    const name = getCity(id).name
    const model = w.counties[city.metro]!.group
    counties[stdMetro(id)] = { name: `${name} metro`, nationId: city.nationId, group: orderPcts({ ...model, ...metroShared, population: metroPop }) }
    counties[stdMarket(id)] = { name: `${name} area`, nationId: city.nationId, group: orderPcts({ ...model, ...marketShared, population: marketPop }) }
    cities[id] = { ...city, metro: stdMetro(id), market: [stdMarket(id)] }
  }
  return keepNationTotals(before, { ...w, counties, cities, standard: true })
}

/** Every year after: the made-up metros, and the markets, evened out at their averages. */
function standardYear(w: WorldState): WorldState {
  const before = populationByNation(w)
  const metroKeys = Object.keys(w.counties).filter((k) => k.startsWith(STD) && !k.endsWith(':market'))
  const marketKeys = Object.keys(w.counties).filter((k) => k.startsWith(STD) && k.endsWith(':market'))
  const counties = { ...w.counties }
  for (const keys of [metroKeys, marketKeys]) {
    const gs = keys.map((k) => w.counties[k]!.group)
    const shared = { ...evenOut(gs, 'year'), population: mean(gs.map((g) => g.population)) }
    for (const k of keys) counties[k] = { ...w.counties[k]!, group: orderPcts({ ...w.counties[k]!.group, ...shared }) }
  }
  return keepNationTotals(before, { ...w, counties })
}

// ---- New game ----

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
 * A new game's world. Populations come from the county census data at the start year; interest
 * and the regional economy from the start year's world file: a county that is a listed city's
 * home county takes that city's values, any other county the market values of the nearest listed
 * city that reaches it, and every other county its nation's, scaled so each nation's totals match
 * the file. Every catalog city is in the world, so a club can be placed, moved or added anywhere.
 * History is added by the caller.
 */
export function initWorld(startYear: number, standard = false, leagueCities: string[] = []): WorldState {
  const d = getWorldData(startYear)
  const geo = getCountyData()
  const radius = MARKET_AREA.radiusMiles
  const nationData = new Map(d.nations.map((n) => [n.id, n]))
  const marketData = new Map(d.markets.map((m) => [m.id, m]))

  // Where each county's interest and economy come from.
  const source = new Map<string, { data: GeoDemographicsData; miles: number }>()
  for (const c of d.cities) {
    const market = marketData.get(c.marketId)
    for (const [fips, miles] of (geo.cities[c.id] ?? []).slice(1)) {
      const now = source.get(fips)
      if (market && miles <= radius && (!now || miles < now.miles)) source.set(fips, { data: market, miles })
    }
  }
  for (const c of d.cities) {
    const home = geo.cities[c.id]?.[0]?.[0]
    if (home && (source.get(home)?.miles ?? 0) >= 0) source.set(home, { data: c, miles: -1 })
  }

  const values = (data: GeoDemographicsData) => ({
    economicStrength: data.economicStrength,
    sportsFanPct: data.sportsFanPct,
    footballFanPct: data.footballFanPct,
    leagueFanPct: data.leagueFanPct,
  })
  const counties: Record<string, CountyGeo> = {}
  for (const [fips, c] of Object.entries(geo.counties)) {
    const nation = nationData.get(c.nationId)
    if (!nation) continue
    const data = source.get(fips)?.data ?? nation
    const group = groupFrom(
      { ...values(data), population: Math.round(populationAt(c.pop, geo.decades, startYear)), baselineGrowth: r5(censusTrend(c.pop, geo.decades, startYear)) },
      startYear,
    )
    counties[fips] = { name: c.name, nationId: c.nationId, group: orderPcts(group) }
  }
  const nations: Record<string, NationGeo> = {}
  for (const n of d.nations) {
    const series = geo.rest[n.id] ?? []
    const rest = groupFrom(
      { ...values(n), population: Math.round(populationAt(series, geo.decades, startYear)), baselineGrowth: r5(censusTrend(series, geo.decades, startYear)) },
      startYear,
    )
    nations[n.id] = { name: n.name, rest: orderPcts(rest) }
  }

  const climates = new Map(d.cities.filter((c) => c.climateType).map((c) => [c.id, c.climateType]))
  const cities: Record<string, CityGeo> = {}
  for (const [id, rows] of Object.entries(geo.cities)) {
    const metro = rows[0]?.[0]
    if (!metro || !counties[metro]) continue
    const climateType = climates.get(id) ?? nearestClimate(id)
    cities[id] = {
      metro,
      market: rows.slice(1).filter(([fips, miles]) => miles <= radius && counties[fips]).map(([fips]) => fips),
      nationId: counties[metro]!.nationId,
      ...(climateType ? { climateType } : {}),
    }
  }

  let w: WorldState = { year: startYear, counties, cities, nations, history: [] }
  w = normalizeStrength(matchNationalInterest(w, nationData))
  if (standard) return setBiases(standardStart(w, leagueCities))
  // Where the colleges have already made fans (Jeff, Dec 31); less so where the start year's file speaks for itself.
  w = withCollegeInterest(setBiases(w), startYear, (fips, listed) => (source.has(fips) ? listed : 1))
  return { ...mapGroups(w, roundGroup), college: true }
}

/** Starting fan percentages for a founding franchise. */
export const foundingFans = (startYear: number): FranchiseDemographics => structuredClone(getWorldData(startYear).franchiseFans)

function grow(g: GeoGroup, year: number, rng: Rng): GeoGroup {
  // After the last census every area shares one modest baseline; populations stay as they are.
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
  const grown = mapGroups({ ...rememberPopulations(w), year }, (g) => grow(g, year, rng))
  const next = w.standard ? standardYear(grown) : grown
  return mapGroups(normalizeStrength(next), roundGroup)
}

/** Close the year's demographics: round, then add the annual history record. */
export function recordWorld(w: WorldState, teams: Franchise[]): WorldState {
  const rounded = mapGroups(w, roundGroup)
  return { ...rounded, history: [...w.history, demographicsRecord(rounded, teams)] }
}
