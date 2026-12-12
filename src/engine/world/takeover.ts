import { TAKEOVER_FAN_SHARES } from '@/data/popularity'
import type { Franchise } from '@/types/game'
import type { FranchiseDemographics, WorldState } from '@/types/world'
import { groupsByLevel, groupsOf, reconcileFans, type GeoLevel, type GroupEntry } from './fans'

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
  const marketOf = (t: T) => groupsOf(w, t.cityId).marketId
  // Market shares split by metro population; two franchises in one metro each count its population.
  const marketWeight = (t: T) => {
    const mine = teams.filter((o) => marketOf(o) === marketOf(t))
    const total = mine.reduce((sum, o) => sum + (w.cities[o.cityId]?.group.population ?? 0), 0)
    return total > 0 ? (w.cities[t.cityId]?.group.population ?? 0) / total : 1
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
