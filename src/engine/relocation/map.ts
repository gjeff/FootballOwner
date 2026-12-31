import { CITIES, getCity } from '@/data/cities'
import { getCountyData } from '@/data/world'
import usMap from '@/data/world/usMap.json'
import type { GameState } from '@/types/game'
import { populationAt } from '../world/demographics'
import { project } from '../world/map'
import { populationsAgo, YEARS_KEPT } from '../world/past'
import { isPlanned } from '../expansion/plan'
import { openCities } from './places'

// What the Relocation map shows (Jeff, Dec 31): a bubble for every county, sized by people or by
// football fans. Places too far from any listed city are only counted together in the game, so the
// "rest of the nation" is spread over them the way the census of the day did.

export interface MapDot { x: number; y: number; people: number; growth: number; fans: number; fanPct: number }

const cache = new WeakMap<GameState['world'], MapDot[]>()

export function mapDots(s: Pick<GameState, 'world'>): MapDot[] {
  const w = s.world
  const hit = cache.get(w)
  if (hit) return hit
  const ago = populationsAgo(w)
  const out: MapDot[] = []
  const add = (x: number, y: number, people: number, then: number, fanPct: number) => {
    if (people > 0) out.push({ x, y, people, growth: then > 0 ? people / then - 1 : 0, fans: people * fanPct, fanPct })
  }
  const spots = usMap.counties as unknown as Record<string, [number, number] | undefined>
  for (const [fips, c] of Object.entries(w.counties)) {
    const at = spots[fips]
    if (at) add(at[0], at[1], c.group.population, ago.get(fips) ?? c.group.population, c.group.footballFanPct)
  }
  const { decades } = getCountyData()
  const rural = usMap.rural as unknown as [number, number, number[]][]
  const rest = w.nations.usa?.rest
  if (rest) {
    const share = (year: number) => {
      const at = rural.map((r) => populationAt(r[2], decades, Math.max(decades[0]!, year)))
      const total = at.reduce((a, b) => a + b, 0)
      return at.map((v) => (total > 0 ? v / total : 0))
    }
    const [now, before] = [share(w.year), share(w.year - YEARS_KEPT)]
    const then = ago.get('nation:usa') ?? rest.population
    rural.forEach((r, i) => add(r[0], r[1], rest.population * now[i]!, then * before[i]!, rest.footballFanPct))
  }
  // The biggest first, so small places next to them stay visible.
  out.sort((a, b) => b.people - a.people)
  cache.set(w, out)
  return out
}

export type MarkerKind = 'home' | 'club' | 'suggest' | 'picked' | 'town'
export interface MapMarker { id: string; x: number; y: number; kind: MarkerKind; label: string }

/** The cities on the map: the club's own, the other clubs', the suggestions, the one being looked at, and every other place a club could go. */
export function mapMarkers(s: GameState, teamId: string | null, suggested: string[], picked: string | null): MapMarker[] {
  const metro = (id: string) => s.world.cities[id]?.metro ?? id
  const seen = new Set<string>()
  const out: MapMarker[] = []
  const add = (id: string, kind: MarkerKind) => {
    if (seen.has(metro(id))) return
    seen.add(metro(id))
    const c = getCity(id)
    out.push({ id, kind, label: c.name, ...project(c.lat, c.lon) })
  }
  // The club that might move, or the new clubs already placed.
  for (const f of s.franchises) if (teamId ? f.id === teamId : isPlanned(f)) add(f.cityId, 'home')
  if (picked) add(picked, 'picked')
  for (const id of suggested) add(id, 'suggest')
  for (const f of s.franchises) add(f.cityId, 'club')
  for (const id of openCities(s)) add(id, 'town')
  return out
}

/** The search box's list: every city by name, with the ones that are the same place as another leading to it. */
export const searchCities = (s: GameState) => CITIES.filter((c) => s.world.cities[c.id]).map((c) => ({ value: c.id, label: `${c.name}, ${c.state}` })).sort((a, b) => a.label.localeCompare(b.label))

export const MAP_LINES = { land: usMap.land as number[][], borders: usMap.borders as number[][] }
