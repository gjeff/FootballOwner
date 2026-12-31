import { getCountyData } from '@/data/world'
import type { WorldState } from '@/types/world'
import { populationAt } from './demographics'
import { groupEntries } from './fans'

// How places have grown lately (Jeff, Dec 31: "the past 10 years, don't look into the future"). The
// world keeps the last ten years of every area's population; before the game began, the census
// says. Nothing here looks past the current year.

export const YEARS_KEPT = 10

/** This year's populations set aside before they grow. */
export function rememberPopulations(w: WorldState): WorldState {
  const past = [...(w.past ?? []).filter((p) => p.year > w.year - YEARS_KEPT && p.year < w.year), { year: w.year, pops: groupEntries(w).map((e) => e.group.population) }]
  return { ...w, past }
}

/** A census series, carried back before its first count at that decade's own pace. */
function census(series: number[], decades: number[], year: number): number {
  const first = decades[0]!
  if (year >= first) return populationAt(series, decades, year)
  const [a, b] = [series[0] ?? 0, series[1] ?? 0]
  return a > 0 && b > 0 ? a * (a / b) ** ((first - year) / (decades[1]! - first)) : a
}

const cache = new WeakMap<WorldState, Map<number, Map<string, number>>>()

/** Every area's population `years` ago, by group key. */
export function populationsAgo(w: WorldState, years = YEARS_KEPT): Map<string, number> {
  const mine = cache.get(w) ?? new Map<number, Map<string, number>>()
  cache.set(w, mine)
  const hit = mine.get(years)
  if (hit) return hit
  const then = w.year - years
  const kept = w.past?.find((p) => p.year === then)
  const start = w.history[0]?.year ?? w.year
  const geo = getCountyData()
  const out = new Map<string, number>()
  groupEntries(w).forEach((e, i) => {
    if (kept) return void out.set(e.key, kept.pops[i] ?? e.group.population)
    const series = geo.counties[e.key]?.pop ?? (e.key.startsWith('nation:') ? geo.rest[e.nationId] : undefined)
    const now = e.group.population
    // A made-up (standardized) area has no census: its own current pace stands in.
    if (!series || w.standard) return void out.set(e.key, now / (1 + e.group.growth) ** years)
    if (then <= start) return void out.set(e.key, Math.round(census(series, geo.decades, then)))
    // A save from before these were kept: a steady path from the start year to now.
    const from = census(series, geo.decades, start)
    out.set(e.key, from > 0 && w.year > start ? Math.round(from * (now / from) ** ((then - start) / (w.year - start))) : now)
  })
  mine.set(years, out)
  return out
}
