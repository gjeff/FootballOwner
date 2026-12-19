import { TAKEOVER_FAN_SHARES } from '@/data/popularity'
import type { Franchise } from '@/types/game'
import type { FranchiseDemographics, WorldState } from '@/types/world'
import { cityPopulation, groupsByLevel, reconcileFans, type GeoLevel, type GroupEntry } from './fans'

// An established league's fans at New Game (Into the Future §5, Option B): each franchise's
// casual and die-hard shares come from the league fans around it, by population and regional
// interest, not from real team histories. A start-up league uses the world file's founding fans.

const r6 = (v: number) => Math.round(v * 1_000_000) / 1_000_000

/** Population-weighted league interest across groups. */
function leaguePct(entries: GroupEntry[]): number {
  const pop = entries.reduce((t, e) => t + e.group.population, 0)
  return pop > 0 ? entries.reduce((t, e) => t + e.group.population * e.group.leagueFanPct, 0) / pop : 0
}

export function takeoverFans<T extends Pick<Franchise, 'id' | 'cityId' | 'fans'>>(w: WorldState, teams: T[]): T[] {
  const S = TAKEOVER_FAN_SHARES
  const sameCity = (t: T) => teams.filter((o) => o.cityId === t.cityId).length
  // Market shares split by metro population among the franchises whose home county is within
  // reach (Jeff, Dec 19: overlapping county markets); two franchises in one metro each count it.
  const within = (t: T, o: T) => {
    const city = w.cities[t.cityId]
    const home = w.cities[o.cityId]?.metro
    return !!city && !!home && (home === city.metro || city.market.includes(home))
  }
  const marketWeight = (t: T) => {
    const total = teams.filter((o) => within(t, o)).reduce((sum, o) => sum + cityPopulation(w, o.cityId), 0)
    return total > 0 ? cityPopulation(w, t.cityId) / total : 1
  }

  const seeded = teams.map((t) => {
    const levels = groupsByLevel(w, t.cityId)
    const split: Record<GeoLevel, number> = { metro: 1 / sameCity(t), market: marketWeight(t), national: 1 }
    const fans = {} as FranchiseDemographics
    for (const level of ['metro', 'market', 'national'] as GeoLevel[]) {
      const pct = leaguePct(levels[level]) * split[level]
      fans[level] = { casualFanPct: r6(S[level].casual * pct), dieHardFanPct: r6(S[level].dieHard * pct) }
    }
    return { ...t, fans }
  })
  // Never more franchise fans than league fans anywhere (Popularity §20.4).
  return reconcileFans(w, seeded)
}
