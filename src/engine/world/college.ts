import { COLLEGE_INTEREST, collegePrograms, type CollegeProgram } from '@/data/collegeFootball'
import usMap from '@/data/world/usMap.json'
import type { WorldState } from '@/types/world'
import { project } from './map'

// College football as a guide to where people already care about the game (Jeff, Dec 31). It moves
// football interest between counties only: each nation's total stays what its start year says.

const dots = usMap.counties as unknown as Record<string, [number, number] | undefined>

/** How much of a football country a spot is, 0 to 1: every program's pull, halving each `reach` miles, combined with diminishing returns. */
export function collegePull(x: number, y: number, programs: (CollegeProgram & { x: number; y: number })[], reach: number): number {
  let missing = 1
  for (const p of programs) {
    const miles = Math.hypot(p.x - x, p.y - y) * MILES_PER_UNIT
    if (miles < reach * 7) missing *= 1 - p.following * 0.5 ** (miles / reach)
  }
  return 1 - missing
}
/** The map is drawn flat, so distances on it are close to true. */
export const MILES_PER_UNIT = 3958.8 / 1300

const settingsFor = (year: number) => COLLEGE_INTEREST.filter((c) => c.from <= year).at(-1) ?? COLLEGE_INTEREST[0]!

/**
 * A game from before the colleges counted (Jeff, Dec 31): places no club has touched yet get their
 * local interest now; the clubs' own towns and markets stay as they have become. Done once.
 */
export function catchUpCollege(w: WorldState, clubCities: string[]): WorldState {
  if (w.college || w.standard) return w
  const touched = new Set(clubCities.flatMap((id) => { const c = w.cities[id]; return c ? [c.metro, ...c.market] : [] }))
  return { ...withCollegeInterest(w, w.year, (fips) => (touched.has(fips) ? 0 : 1)), college: true }
}

/**
 * Each county's football interest moved by the colleges around it. `share` is how much of the effect
 * a county takes (0 to 1). Interest lost in one place is gained in another.
 */
export function withCollegeInterest(w: WorldState, year: number, share: (fips: string, listed: number) => number): WorldState {
  const c = settingsFor(year)
  const programs = collegePrograms(year).map((p) => ({ ...p, ...project(p.lat, p.lon) }))
  const factor = new Map<string, number>()
  let before = 0
  let after = 0
  for (const [fips, county] of Object.entries(w.counties)) {
    const at = dots[fips]
    const s = share(fips, c.listed)
    if (!at || s <= 0) continue
    const f = (c.least + (c.most - c.least) * collegePull(at[0], at[1], programs, c.reach)) ** s
    factor.set(fips, f)
    const fans = county.group.population * county.group.footballFanPct
    before += fans
    after += fans * f
  }
  if (after <= 0) return w
  const even = before / after
  const counties = { ...w.counties }
  for (const [fips, f] of factor) {
    const g = counties[fips]!.group
    const football = Math.min(g.sportsFanPct, g.footballFanPct * f * even)
    const k = g.footballFanPct > 0 ? football / g.footballFanPct : 1
    // The league's own fans there go with the game.
    counties[fips] = { ...counties[fips]!, group: { ...g, footballFanPct: football, leagueFanPct: Math.min(football, g.leagueFanPct * k), footballBias: g.footballBias * k } }
  }
  return { ...w, counties }
}
