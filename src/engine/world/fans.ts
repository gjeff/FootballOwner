import type { Franchise } from '@/types/game'
import type { FanDemographics, FranchiseDemographics, GeoGroup, WorldState } from '@/types/world'

// Derived demographics: inclusive and exclusive populations, fan counts, and competition for
// fans. Nothing here is saved; it's all worked out from the world and the franchises' fan
// percentages, so population growth grows fan bases without touching the percentages.

export type GeoLevel = keyof FranchiseDemographics // 'metro' | 'market' | 'national'

export interface GroupEntry {
  key: string
  /** Set for a city's group; null for the rest of a market or nation. */
  cityId: string | null
  /** Null for the rest of a nation. */
  marketId: string | null
  nationId: string
  group: GeoGroup
}

/** Every non-overlapping population group. Keys: city id, `market:<id>`, `nation:<id>`. */
export function groupEntries(w: WorldState): GroupEntry[] {
  const out: GroupEntry[] = []
  for (const [id, c] of Object.entries(w.cities)) {
    out.push({ key: id, cityId: id, marketId: c.marketId, nationId: w.markets[c.marketId]!.nationId, group: c.group })
  }
  for (const [id, m] of Object.entries(w.markets)) out.push({ key: `market:${id}`, cityId: null, marketId: id, nationId: m.nationId, group: m.rest })
  for (const [id, n] of Object.entries(w.nations)) out.push({ key: `nation:${id}`, cityId: null, marketId: null, nationId: id, group: n.rest })
  return out
}

export function groupsOf(w: WorldState, cityId: string): { marketId: string; nationId: string } {
  const city = w.cities[cityId]
  if (!city) throw new Error(`No world data for city ${cityId}`)
  return { marketId: city.marketId, nationId: w.markets[city.marketId]!.nationId }
}

export const cityPopulation = (w: WorldState, cityId: string) => w.cities[cityId]?.group.population ?? 0

export function marketPopulation(w: WorldState, marketId: string): number {
  const rest = w.markets[marketId]?.rest.population ?? 0
  return Object.values(w.cities).reduce((t, c) => t + (c.marketId === marketId ? c.group.population : 0), rest)
}

export function nationPopulation(w: WorldState, nationId: string): number {
  const rest = w.nations[nationId]?.rest.population ?? 0
  return Object.entries(w.markets).reduce((t, [id, m]) => t + (m.nationId === nationId ? marketPopulation(w, id) : 0), rest)
}

/** The populations a franchise's metro, market and national percentages apply to (Demographics §8.2). */
export function exclusivePopulations(w: WorldState, cityId: string): Record<GeoLevel, number> {
  const { marketId, nationId } = groupsOf(w, cityId)
  const metro = cityPopulation(w, cityId)
  const market = marketPopulation(w, marketId)
  return { metro, market: market - metro, national: nationPopulation(w, nationId) - market }
}

/** Groups at each level relative to a city: its own metro, the rest of its market, the rest of its nation. */
export function groupsByLevel(w: WorldState, cityId: string): Record<GeoLevel, GroupEntry[]> {
  const { marketId, nationId } = groupsOf(w, cityId)
  const out: Record<GeoLevel, GroupEntry[]> = { metro: [], market: [], national: [] }
  for (const e of groupEntries(w)) {
    if (e.cityId === cityId) out.metro.push(e)
    else if (e.marketId === marketId) out.market.push(e)
    else if (e.nationId === nationId) out.national.push(e)
  }
  return out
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
export function levelFor(w: WorldState, team: Pick<Franchise, 'cityId'>, entry: GroupEntry): GeoLevel | null {
  const { marketId, nationId } = groupsOf(w, team.cityId)
  if (entry.cityId === team.cityId) return 'metro'
  if (entry.marketId === marketId) return 'market'
  if (entry.nationId === nationId) return 'national'
  return null
}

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
  const { marketId, nationId } = groupsOf(w, team.cityId)
  const inMarket = (key: string) => key === `market:${marketId}` || w.cities[key]?.marketId === marketId
  const inNation = (key: string) =>
    key === `nation:${nationId}` ||
    (key.startsWith('market:') ? w.markets[key.slice(7)]?.nationId === nationId : w.markets[w.cities[key]?.marketId ?? '']?.nationId === nationId)
  const out: FanHistoryPoint[] = []
  for (const rec of w.history) {
    if (rec.year >= currentYear || rec.year < currentYear - years + 1) continue
    const mine = rec.franchises.find((f) => f.franchiseId === team.id)
    if (!mine) continue
    let metro = 0
    let market = 0
    let nation = 0
    for (const [key, row] of Object.entries(rec.groups)) {
      const pop = row[0] ?? 0
      if (key === team.cityId) metro += pop
      if (inMarket(key)) market += pop
      if (inNation(key)) nation += pop
    }
    const pops: Record<GeoLevel, number> = { metro, market: market - metro, national: nation - market }
    const count = (level: GeoLevel): FanCounts => ({
      casual: Math.round(pops[level] * mine.fans[level].casualFanPct),
      dieHard: Math.round(pops[level] * mine.fans[level].dieHardFanPct),
    })
    out.push({ year: rec.year, counts: { metro: count('metro'), market: count('market'), national: count('national') } })
  }
  const now = franchiseFanCounts(w, team)
  out.push({ year: currentYear, counts: { metro: now.metro, market: now.market, national: now.national } })
  return out
}
