import { getCity } from '@/data/cities'
import type { Alignment, Franchise } from '@/types/game'
import { distanceMiles } from './geo'

// Generated league alignment (DIVISION_STRUCTURE; Rules catalog: two conferences when enabled,
// target 4–6 teams per division, generated automatically, never set by hand). Used at New Game
// for a league that starts with conferences or divisions (Into the Future). STAND-IN until the
// Schedule Generation design adds realignment after expansion, contraction or a structure change.

type Team = Pick<Franchise, 'id' | 'cityId'>
type Point = { id: string; lat: number; lon: number }

const pointOf = (t: Team): Point => {
  const c = getCity(t.cityId)
  return { id: t.id, lat: c.lat, lon: c.lon }
}

const centroid = (ps: Point[]) => ({
  lat: ps.reduce((t, p) => t + p.lat, 0) / Math.max(1, ps.length),
  lon: ps.reduce((t, p) => t + p.lon, 0) / Math.max(1, ps.length),
})

/** Group sizes as even as possible, larger groups first. */
function sizes(total: number, groups: number): number[] {
  const base = Math.floor(total / groups)
  const extra = total % groups
  return Array.from({ length: groups }, (_, i) => base + (i < extra ? 1 : 0))
}

/** Divisions per group of `n` teams: about four teams each, never fewer than one division. */
export const divisionCount = (n: number) => Math.max(1, Math.floor(n / 4))

/**
 * Geographic clusters: repeatedly take the remaining team farthest from the others' centre and
 * the teams nearest it, so each division is a compact region.
 */
function cluster(points: Point[], groupSizes: number[]): Point[][] {
  const left = [...points]
  const out: Point[][] = []
  for (const size of groupSizes) {
    if (!left.length) break
    const c = centroid(left)
    left.sort((a, b) => distanceMiles(b, c) - distanceMiles(a, c) || a.id.localeCompare(b.id))
    const seed = left[0]!
    const group = [...left].sort((a, b) => distanceMiles(a, seed) - distanceMiles(b, seed) || a.id.localeCompare(b.id)).slice(0, size)
    out.push(group)
    for (const p of group) left.splice(left.indexOf(p), 1)
  }
  return out
}

const COMPASS: Record<string, { lat: number; lon: number }> = {
  North: { lat: 1, lon: 0 },
  South: { lat: -1, lon: 0 },
  East: { lat: 0, lon: 1 },
  West: { lat: 0, lon: -1 },
}

/** Every ordering of `items` (four names at most: 24). */
const permutations = <T>(items: T[]): T[][] =>
  items.length <= 1 ? [items] : items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]))

/**
 * Compass names from each division's centre against its conference's centre: the assignment of
 * North/South/East/West that fits best overall. A fifth or sixth division is Central.
 */
function divisionNames(groups: Point[][]): string[] {
  if (groups.length === 1) return ['']
  const all = centroid(groups.flat())
  const dirs = groups.map((g) => {
    const c = centroid(g)
    const lat = c.lat - all.lat
    const lon = (c.lon - all.lon) * Math.cos((all.lat * Math.PI) / 180)
    const len = Math.hypot(lat, lon) || 1
    return { lat: lat / len, lon: lon / len }
  })
  const names = Object.keys(COMPASS)
  const ranked = groups.map((_, i) => i).sort((a, b) => Math.hypot(dirs[b]!.lat, dirs[b]!.lon) - Math.hypot(dirs[a]!.lat, dirs[a]!.lon))
  const named = ranked.slice(0, names.length)
  let best: string[] = []
  let bestFit = -Infinity
  for (const order of permutations(names).map((p) => p.slice(0, named.length))) {
    const fit = named.reduce((t, gi, k) => t + dirs[gi]!.lat * COMPASS[order[k]!]!.lat + dirs[gi]!.lon * COMPASS[order[k]!]!.lon, 0)
    if (fit > bestFit) [best, bestFit] = [order, fit]
  }
  const out = groups.map(() => 'Central')
  named.forEach((gi, k) => (out[gi] = best[k]!))
  let central = 0
  return out.map((n) => (n === 'Central' && groups.length > 5 ? `Central ${++central}` : n))
}

/** The alignment for a DIVISION_STRUCTURE option. */
export function generateAlignment(teams: Team[], structure: string): Alignment {
  const points = teams.map(pointOf)
  const ids = (ps: Point[]) => ps.map((p) => p.id)
  const conferences = structure === 'Conferences' || structure === 'Conferences & Divisions'
  const divisions = structure === 'Divisions' || structure === 'Conferences & Divisions'

  // Two conferences split east and west by longitude.
  const confGroups: { name: string; points: Point[] }[] = []
  if (conferences && points.length >= 4) {
    const byLon = [...points].sort((a, b) => a.lon - b.lon || a.id.localeCompare(b.id))
    const [westSize] = sizes(points.length, 2)
    confGroups.push({ name: 'Eastern Conference', points: byLon.slice(westSize) })
    confGroups.push({ name: 'Western Conference', points: byLon.slice(0, westSize) })
  } else confGroups.push({ name: '', points })

  return {
    conferences: confGroups.map((conf, ci) => {
      const groups = divisions ? cluster(conf.points, sizes(conf.points.length, divisionCount(conf.points.length))) : [conf.points]
      const names = divisions ? divisionNames(groups) : ['']
      return {
        id: `c${ci + 1}`,
        name: conf.name,
        divisions: groups.map((g, di) => ({ id: `c${ci + 1}d${di + 1}`, name: names[di]!, teamIds: ids(g) })),
      }
    }),
  }
}
