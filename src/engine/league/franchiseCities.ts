import type { Era } from '@/data/eras'
import { MARKET_SHARING_FACTOR } from '@/data/league'
import { getWorldData } from '@/data/world'

// Which metros hold the league's franchises at New Game (Into the Future §2.1). A founding era
// takes its cities in priority order. A takeover era starts from the established league's slots:
// below the slot count the weakest slots drop out, above it the strongest candidates join, one
// at a time and recalculated after each change, so teams spread across markets instead of piling
// into one. The owner's city is always in.

export interface FranchiseCities {
  /** One entry per franchise; a metro may appear more than once. */
  cityIds: string[]
  /** Index of the owner's franchise in cityIds. */
  userIndex: number
}

/**
 * Whether a club can start in this city: the start year's world data has it, or cities are
 * standardized and need no data of their own.
 */
export const canFoundIn = (year: number, cityId: string, standardCities: boolean): boolean =>
  standardCities || getWorldData(year).cities.some((c) => c.id === cityId)

type Metro = { marketId: string; leagueFans: number }

function metros(year: number): Map<string, Metro> {
  const d = getWorldData(year)
  return new Map(d.cities.map((c) => [c.id, { marketId: c.marketId, leagueFans: c.population * c.leagueFanPct }]))
}

/** A metro's score with `others` franchises already in its market. */
export const metroScore = (leagueFans: number, others: number) => leagueFans * MARKET_SHARING_FACTOR ** others

function inMarket(list: string[], marketId: string, info: Map<string, Metro>) {
  return list.filter((id) => info.get(id)?.marketId === marketId).length
}

/** The takeover league's franchise metros for `count` teams, keeping `keep` (the owner's city) in. */
export function takeoverCities(era: Era, count: number, keep: string | null = null): string[] {
  const setup = era.takeover
  if (!setup) throw new Error(`Era ${era.year} is not a takeover era`)
  const info = metros(era.year)
  const list = [...setup.slots]
  if (keep && !list.includes(keep)) list.push(keep)
  const score = (i: number) => {
    const m = info.get(list[i]!)!
    return metroScore(m.leagueFans, inMarket(list, m.marketId, info) - 1)
  }

  while (list.length > count) {
    let worst = -1
    for (let i = 0; i < list.length; i++) {
      // The owner's franchise stays (its first slot, if its metro has two).
      if (list[i] === keep && list.indexOf(keep) === i) continue
      if (worst < 0 || score(i) < score(worst)) worst = i
    }
    if (worst < 0) break
    list.splice(worst, 1)
  }

  while (list.length < count) {
    let best: string | null = null
    let bestScore = -Infinity
    for (const id of setup.candidates) {
      if (list.includes(id)) continue
      const m = info.get(id)
      if (!m) continue
      const sc = metroScore(m.leagueFans, inMarket(list, m.marketId, info))
      if (sc > bestScore) [best, bestScore] = [id, sc]
    }
    if (!best) break
    list.push(best)
  }
  return list
}

/** The metros the owner can pick from for a league of `count` teams (each once). */
export function franchiseCityOptions(era: Era, count: number): string[] {
  return era.takeover ? [...new Set(takeoverCities(era, count))] : era.cityIds
}

/** Every franchise's metro for a new league, the owner's last (as founding has always done). */
export function franchiseCities(era: Era, userCityId: string, count: number): FranchiseCities {
  if (!era.takeover) {
    const ai = era.cityIds.filter((id) => id !== userCityId).slice(0, count - 1)
    return { cityIds: [...ai, userCityId], userIndex: ai.length }
  }
  const list = takeoverCities(era, count, userCityId)
  const i = list.indexOf(userCityId)
  const ai = [...list.slice(0, i), ...list.slice(i + 1)]
  return { cityIds: [...ai, userCityId], userIndex: ai.length }
}
