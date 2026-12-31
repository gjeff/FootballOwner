import { AREA_PULL } from '@/data/relocation'
import type { Franchise } from '@/types/game'
import type { CityGeo, FanDemographics, FranchiseDemographics, GeoGroup, WorldState } from '@/types/world'

// Derived demographics: inclusive and exclusive populations, fan counts, and competition for
// fans. Nothing here is saved; it's all worked out from the world and the franchises' fan
// percentages, so population growth grows fan bases without touching the percentages.

export type GeoLevel = keyof FranchiseDemographics // 'metro' | 'market' | 'national'

export interface GroupEntry {
  /** County FIPS code, a standardized city's `std:` key, or `nation:<id>` for the rest of a nation. */
  key: string
  nationId: string
  group: GeoGroup
}

/**
 * Every non-overlapping population group: each county, then the rest of each nation. Cached per
 * world object, as there are over a thousand: a changed world is always a new object, and a
 * group changed in place shows through the entry, which holds the group itself.
 */
const entryCache = new WeakMap<WorldState, GroupEntry[]>()
export function groupEntries(w: WorldState): GroupEntry[] {
  const cached = entryCache.get(w)
  if (cached) return cached
  const out: GroupEntry[] = []
  for (const [key, c] of Object.entries(w.counties)) out.push({ key, nationId: c.nationId, group: c.group })
  for (const [id, n] of Object.entries(w.nations)) out.push({ key: `nation:${id}`, nationId: id, group: n.rest })
  entryCache.set(w, out)
  return out
}

export function cityGeo(w: WorldState, cityId: string): CityGeo {
  const city = w.cities[cityId]
  if (!city) throw new Error(`No world data for city ${cityId}`)
  return city
}

/** The county groups of a city's market, cached per city object (cities never change in place). */
const marketSets = new WeakMap<CityGeo, Set<string>>()
const marketSet = (city: CityGeo) => {
  let set = marketSets.get(city)
  if (!set) marketSets.set(city, (set = new Set(city.market)))
  return set
}

/** The group a city's metro is: its home county. */
export const metroGroup = (w: WorldState, cityId: string): GeoGroup | undefined => {
  const city = w.cities[cityId]
  return city ? w.counties[city.metro]?.group : undefined
}

export const cityPopulation = (w: WorldState, cityId: string) => metroGroup(w, cityId)?.population ?? 0

/** Everyone within a city's reach: its metro and market together. */
export function marketPopulation(w: WorldState, cityId: string): number {
  const city = w.cities[cityId]
  if (!city) return 0
  return [city.metro, ...city.market].reduce((t, k) => t + (w.counties[k]?.group.population ?? 0), 0)
}

/**
 * How far the people around a city look to it rather than to a bigger place next door, 0 to 1
 * (Jeff, Dec 31): all the way for the area's main city, much less for a small town in a big one's
 * shadow. Then shared with the other clubs based in reach. Used to judge where a club might move,
 * and for the crowds of a club that has moved.
 */
export function areaPull(w: WorldState, cityId: string, rivals: number): number {
  const city = w.cities[cityId]
  if (!city) return 1
  const largest = city.market.reduce((t, k) => Math.max(t, w.counties[k]?.group.population ?? 0), 0)
  const shadow = largest > 0 ? Math.min(1, cityPopulation(w, cityId) / (AREA_PULL.main * largest)) : 1
  return (AREA_PULL.least + (1 - AREA_PULL.least) * shadow) / (1 + AREA_PULL.rival * rivals)
}

/** Clubs, other than this one, based in the city or its market. */
export function rivalsNear(w: WorldState, cityId: string, teams: Pick<Franchise, 'id' | 'cityId'>[], teamId?: string): number {
  const city = w.cities[cityId]
  if (!city) return 0
  const near = marketSet(city)
  return teams.filter((t) => t.id !== teamId && (w.cities[t.cityId]?.metro === city.metro || near.has(w.cities[t.cityId]?.metro ?? ''))).length
}

export function nationPopulation(w: WorldState, nationId: string): number {
  return groupEntries(w).reduce((t, e) => t + (e.nationId === nationId ? e.group.population : 0), 0)
}

/** The populations a franchise's metro, market and national percentages apply to (Demographics §8.2). */
export function exclusivePopulations(w: WorldState, cityId: string): Record<GeoLevel, number> {
  const city = cityGeo(w, cityId)
  const metro = cityPopulation(w, cityId)
  const market = marketPopulation(w, cityId) - metro
  return { metro, market, national: nationPopulation(w, city.nationId) - metro - market }
}

/** How a city relates to a group: its own metro, its market, or the rest of its nation. */
function levelOf(w: WorldState, cityId: string, entry: GroupEntry): GeoLevel | null {
  const city = w.cities[cityId]
  if (!city) return null
  if (entry.key === city.metro) return 'metro'
  if (marketSet(city).has(entry.key)) return 'market'
  if (entry.nationId === city.nationId) return 'national'
  return null
}

/** Groups at each level relative to a city: its own metro, its market, the rest of its nation. */
export function groupsByLevel(w: WorldState, cityId: string): Record<GeoLevel, GroupEntry[]> {
  const city = cityGeo(w, cityId)
  const entry = (key: string): GroupEntry[] => {
    const c = w.counties[key]
    return c ? [{ key, nationId: c.nationId, group: c.group }] : []
  }
  const near = marketSet(city)
  return {
    metro: entry(city.metro),
    market: city.market.flatMap(entry),
    national: groupEntries(w).filter((e) => e.nationId === city.nationId && e.key !== city.metro && !near.has(e.key)),
  }
}

export interface FanCounts {
  casual: number
  dieHard: number
}

export interface FranchiseFanCounts extends Record<GeoLevel, FanCounts> {
  total: FanCounts
}

export function franchiseFanCounts(w: WorldState, team: Pick<Franchise, 'cityId' | 'fans'>): FranchiseFanCounts {
  const pops = exclusivePopulations(w, team.cityId)
  const count = (level: GeoLevel): FanCounts => ({
    casual: Math.round(pops[level] * team.fans[level].casualFanPct),
    dieHard: Math.round(pops[level] * team.fans[level].dieHardFanPct),
  })
  const metro = count('metro')
  const market = count('market')
  const national = count('national')
  return {
    metro,
    market,
    national,
    total: { casual: metro.casual + market.casual + national.casual, dieHard: metro.dieHard + market.dieHard + national.dieHard },
  }
}

/** How a franchise relates to a group, which decides which of its percentages apply (§9.2). */
export const levelFor = (w: WorldState, team: Pick<Franchise, 'cityId'>, entry: GroupEntry): GeoLevel | null => levelOf(w, team.cityId, entry)

const pctOf = (f: FanDemographics) => f.casualFanPct + f.dieHardFanPct

/** Share of a group affiliated with any franchise. */
export function affiliatedPct(w: WorldState, teams: Pick<Franchise, 'cityId' | 'fans'>[], entry: GroupEntry): number {
  return teams.reduce((t, team) => {
    const level = levelFor(w, team, entry)
    return t + (level ? pctOf(team.fans[level]) : 0)
  }, 0)
}

/** League fans in a group not yet affiliated with any franchise (§9.3). */
export const unaffiliatedLeaguePct = (w: WorldState, teams: Pick<Franchise, 'cityId' | 'fans'>[], entry: GroupEntry) =>
  Math.max(0, entry.group.leagueFanPct - affiliatedPct(w, teams, entry))

/**
 * Last-resort validation (Popularity §20.4 step 7): wherever franchises still claim more fans
 * than a group has league fans, scale down the percentages involved. Each franchise
 * percentage applies to every group at its level, so it takes the tightest factor among them.
 */
export function reconcileFans<T extends Pick<Franchise, 'cityId' | 'fans'>>(w: WorldState, teams: T[]): T[] {
  const factor = teams.map(() => ({ metro: 1, market: 1, national: 1 }))
  for (const entry of groupEntries(w)) {
    const claimed = affiliatedPct(w, teams, entry)
    if (claimed <= entry.group.leagueFanPct || claimed <= 0) continue
    const ratio = entry.group.leagueFanPct / claimed
    teams.forEach((team, i) => {
      const level = levelFor(w, team, entry)
      if (level) factor[i]![level] = Math.min(factor[i]![level], ratio)
    })
  }
  return teams.map((team, i) => {
    const f = factor[i]!
    if (f.metro === 1 && f.market === 1 && f.national === 1) return team
    const scale = (d: FanDemographics, k: number) => ({ casualFanPct: d.casualFanPct * k, dieHardFanPct: d.dieHardFanPct * k })
    return { ...team, fans: { metro: scale(team.fans.metro, f.metro), market: scale(team.fans.market, f.market), national: scale(team.fans.national, f.national) } }
  })
}

/** Football fans by level around a city, and how prosperous each level is (for the finance stubs). */
export function footballAudience(w: WorldState, cityId: string): Record<GeoLevel, { football: number; strength: number }> {
  const levels = groupsByLevel(w, cityId)
  const sum = (entries: GroupEntry[]) => {
    const pop = entries.reduce((t, e) => t + e.group.population, 0)
    const football = entries.reduce((t, e) => t + e.group.population * e.group.footballFanPct, 0)
    const weighted = entries.reduce((t, e) => t + e.group.population * e.group.economicStrength, 0)
    return { football, strength: pop > 0 ? weighted / pop : 100 }
  }
  return { metro: sum(levels.metro), market: sum(levels.market), national: sum(levels.national) }
}

/** One year of a franchise's fan counts, by level. */
export interface FanHistoryPoint {
  year: number
  counts: Record<GeoLevel, FanCounts>
}

/**
 * A franchise's fans over the last `years` League Years (Jeff, Dec 14), from the yearly
 * demographic records (each taken at the Start of League Year), with the current year live:
 * fans move every Game Week now. A year before the franchise existed is left out.
 */
export function fanHistory(w: WorldState, team: Pick<Franchise, 'id' | 'cityId' | 'fans'>, currentYear: number, years = 20): FanHistoryPoint[] {
  const out: FanHistoryPoint[] = []
  for (const rec of w.history) {
    if (rec.year >= currentYear || rec.year < currentYear - years + 1) continue
    const mine = rec.franchises.find((f) => f.franchiseId === team.id)
    if (!mine) continue
    const count = (level: GeoLevel): FanCounts => ({
      casual: Math.round(mine.pops[level] * mine.fans[level].casualFanPct),
      dieHard: Math.round(mine.pops[level] * mine.fans[level].dieHardFanPct),
    })
    out.push({ year: rec.year, counts: { metro: count('metro'), market: count('market'), national: count('national') } })
  }
  const now = franchiseFanCounts(w, team)
  out.push({ year: currentYear, counts: { metro: now.metro, market: now.market, national: now.national } })
  return out
}
