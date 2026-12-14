import { getCity } from '@/data/cities'
import { ALIGNMENT } from '@/data/schedule'
import type { Alignment, Franchise } from '@/types/game'
import { distanceMiles } from './geo'

// League alignment (DIVISION_STRUCTURE; Schedule Generation §3; review Dec 13 §1-§6): two
// conferences when enabled, geographic divisions, generated automatically and never set by hand.
// A league's first alignment is generated from scratch; afterwards `realign` keeps the existing
// groups and moves only the teams needed to rebalance, choosing the moves that add the least
// distance. Realignment runs only in the New Year processing (after expansion, contraction or a
// structure change), never after a relocation (the relocation design will add that option).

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

/**
 * Divisions per group of `n` teams (review §6): about four teams each, at most four divisions
 * (the compass names); past that divisions grow, and another is added only when a division would
 * go over ALIGNMENT.maxDivisionTeams. 32 teams: 4 of 4 per conference; 25: 4 of 6-7; 50 in one
 * group: 5 of 10.
 */
export function divisionCount(n: number): number {
  let d = Math.max(1, Math.min(ALIGNMENT.maxDivisionsPerGroup, Math.floor(n / 4)))
  while (Math.ceil(n / d) > ALIGNMENT.maxDivisionTeams) d++
  return d
}

const hasConferences = (structure: string) => structure === 'Conferences' || structure === 'Conferences & Divisions'
const hasDivisions = (structure: string) => structure === 'Divisions' || structure === 'Conferences & Divisions'

/**
 * Whether a league of `teams` can use a structure (review §3): every division at least
 * ALIGNMENT.minDivisionTeams with at least two divisions per group, every conference at least
 * ALIGNMENT.minConferenceTeams. Divisions need 8 teams, Conferences 8, Conferences & Divisions 16.
 */
export function structureFits(structure: string, teams: number): boolean {
  if (structure === 'Single League') return true
  const groups = hasConferences(structure) ? [Math.floor(teams / 2), Math.ceil(teams / 2)] : [teams]
  if (hasConferences(structure) && groups[0]! < ALIGNMENT.minConferenceTeams) return false
  if (!hasDivisions(structure)) return true
  return groups.every((n) => divisionCount(n) >= 2 && Math.floor(n / divisionCount(n)) >= ALIGNMENT.minDivisionTeams)
}

/** The next simpler structure, for a league contracted below its structure's minimum (review §3). */
export function simplerStructure(structure: string, teams: number): string {
  const chain = structure === 'Conferences & Divisions' ? ['Conferences & Divisions', 'Conferences', 'Single League'] : [structure, 'Single League']
  return chain.find((x) => structureFits(x, teams)) ?? 'Single League'
}

/** One group holding the whole league (Single League). */
export const singleLeague = (teamIds: string[]): Alignment => ({
  conferences: [{ id: 'c1', name: '', divisions: [{ id: 'c1d1', name: '', teamIds }] }],
})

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
  if (structure === 'Single League') return singleLeague(ids(points))
  const conferences = hasConferences(structure)
  const divisions = hasDivisions(structure)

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

// ---- Realignment (review §1) ----

/** The structure an alignment has: two named conferences, named divisions, both or neither. */
export function alignmentStructure(a: Alignment): string {
  const conferences = a.conferences.length > 1
  const divisions = a.conferences.some((c) => c.divisions.length > 1)
  return conferences && divisions ? 'Conferences & Divisions' : conferences ? 'Conferences' : divisions ? 'Divisions' : 'Single League'
}

/**
 * Move teams from groups above their target size to groups below it, one at a time, each time
 * the move that adds the least distance (to the receiving group's centre, less to its own).
 */
function rebalance(groups: Point[][], targets: number[]): Point[][] {
  const out = groups.map((g) => [...g])
  for (let guard = 0; guard < 500; guard++) {
    const over = out.map((g, i) => g.length - targets[i]!)
    if (over.every((x) => x === 0)) break
    let best: { from: number; to: number; p: Point; cost: number } | null = null
    for (let from = 0; from < out.length; from++) {
      if (over[from]! <= 0) continue
      const own = centroid(out[from]!)
      for (let to = 0; to < out.length; to++) {
        if (over[to]! >= 0) continue
        const there = out[to]!.length ? centroid(out[to]!) : own
        for (const p of out[from]!) {
          const cost = distanceMiles(p, there) - distanceMiles(p, own)
          if (!best || cost < best.cost - 1e-9 || (Math.abs(cost - best.cost) <= 1e-9 && p.id < best.p.id)) best = { from, to, p, cost }
        }
      }
    }
    if (!best) break
    out[best.from] = out[best.from]!.filter((p) => p !== best.p)
    out[best.to]!.push(best.p)
  }
  return out
}

/** Place teams new to the alignment in the nearest group. */
function placeNew(groups: Point[][], fresh: Point[]): Point[][] {
  const out = groups.map((g) => [...g])
  for (const p of fresh) {
    const nearest = out.reduce((bi, g, i) => (g.length && distanceMiles(p, centroid(g)) < distanceMiles(p, centroid(out[bi]!.length ? out[bi]! : g)) ? i : bi), 0)
    out[nearest]!.push(p)
  }
  return out
}

/**
 * This League Year's alignment (New Year processing only): the previous one kept where it still
 * fits. A changed structure is generated afresh, as are a conference's divisions when their count
 * no longer fits its teams (then `divisionCount` decides);
 * otherwise teams that left are dropped, new teams go to the nearest group, and the groups are
 * rebalanced with the fewest, shortest moves. Names are kept; regenerated divisions are renamed.
 */
export function realign(prev: Alignment, teams: Team[], structure: string): Alignment {
  if (alignmentStructure(prev) !== structure) return generateAlignment(teams, structure)
  if (structure === 'Single League') return singleLeague(teams.map((t) => t.id))
  const byId = new Map(teams.map((t) => [t.id, pointOf(t)]))
  const placed = new Set(prev.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teamIds)).filter((id) => byId.has(id)))
  const fresh = teams.filter((t) => !placed.has(t.id)).map((t) => byId.get(t.id)!)
  const keep = (ids: string[]) => ids.filter((id) => byId.has(id)).map((id) => byId.get(id)!)

  // Conferences first (when there are two), then each conference's divisions.
  let confPoints = prev.conferences.map((c) => keep(c.divisions.flatMap((d) => d.teamIds)))
  confPoints = placeNew(confPoints, fresh)
  if (confPoints.length > 1) {
    const total = confPoints.reduce((t, g) => t + g.length, 0)
    const [big, small] = sizes(total, 2)
    // The bigger target goes to the bigger conference, so the fewest teams move.
    const targets = confPoints[0]!.length >= confPoints[1]!.length ? [big!, small!] : [small!, big!]
    confPoints = rebalance(confPoints, targets)
  }

  return {
    conferences: prev.conferences.map((conf, ci) => {
      const points = confPoints[ci]!
      // Keep the conference's division count while it still fits (at least the minimum, at most
      // the maximum teams a division); the sizing rule decides only when it doesn't.
      const kept = conf.divisions.length
      const fits = kept >= 2 && Math.floor(points.length / kept) >= ALIGNMENT.minDivisionTeams && Math.ceil(points.length / kept) <= ALIGNMENT.maxDivisionTeams
      const want = hasDivisions(structure) ? (fits ? kept : divisionCount(points.length)) : 1
      if (want !== conf.divisions.length) {
        const groups = want > 1 ? cluster(points, sizes(points.length, want)) : [points]
        const names = want > 1 ? divisionNames(groups) : ['']
        return { ...conf, divisions: groups.map((g, di) => ({ id: `${conf.id}d${di + 1}`, name: names[di]!, teamIds: ids(g) })) }
      }
      const inConf = new Set(points.map((p) => p.id))
      let divs = conf.divisions.map((d) => keep(d.teamIds).filter((p) => inConf.has(p.id)))
      const already = new Set(divs.flat().map((p) => p.id))
      divs = placeNew(divs, points.filter((p) => !already.has(p.id)))
      const target = sizes(points.length, divs.length)
      // Largest targets to the largest divisions.
      const order = divs.map((_, i) => i).sort((a, b) => divs[b]!.length - divs[a]!.length || a - b)
      const targets: number[] = []
      order.forEach((di, k) => (targets[di] = target[k]!))
      divs = rebalance(divs, targets)
      return { ...conf, divisions: conf.divisions.map((d, di) => ({ ...d, teamIds: ids(divs[di]!) })) }
    }),
  }
}

const ids = (ps: Point[]) => ps.map((p) => p.id)
