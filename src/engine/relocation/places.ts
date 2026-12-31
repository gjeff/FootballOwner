import { CITIES, getCity } from '@/data/cities'
import type { Franchise, GameState } from '@/types/game'
import type { WorldState } from '@/types/world'
import { distanceMiles } from '../league/geo'
import { areaPull, cityGeo, cityPopulation, metroGroup } from '../world/fans'
import { populationsAgo, YEARS_KEPT } from '../world/past'

// What a city is like right now, as far as anyone living then could know (Jeff, Dec 31).

export interface Growth { now: number; added: number; pct: number }
export interface NearClub { team: Franchise; miles: number }

export interface Place {
  cityId: string
  /** The city (its home county) and everyone in its market, the city included. */
  city: Growth
  market: Growth
  football: { city: number; market: number; cityPct: number; marketPct: number }
  league: { city: number; market: number }
  strength: number
  /** Clubs playing here, clubs whose home is in this market, and the nearest one. */
  here: NearClub[]
  inMarket: NearClub[]
  nearest: NearClub | null
  /** How far the area looks to this town and not a bigger one near it, 0 to 1, and that bigger one. */
  pull: number
  bigger: string | null
  /** Average miles to the other clubs. */
  toLeague: number
}

const growth = (now: number, then: number): Growth => ({ now: Math.round(now), added: Math.round(now - then), pct: then > 0 ? now / then - 1 : 0 })

/** The biggest listed city in the area, when it is bigger than this one. */
function biggerNeighbor(w: WorldState, cityId: string): string | null {
  const near = new Set(cityGeo(w, cityId).market)
  const mine = cityPopulation(w, cityId)
  let best: { id: string; people: number } | null = null
  for (const c of CITIES) {
    const metro = w.cities[c.id]?.metro
    if (!metro || !near.has(metro)) continue
    const people = cityPopulation(w, c.id)
    if (people > mine && (!best || people > best.people)) best = { id: c.id, people }
  }
  return best?.id ?? null
}

/** `leaving`: a club to leave out, because it is the one that might move. */
export function placeOf(s: GameState, cityId: string, leaving?: string): Place {
  const w = s.world
  const city = cityGeo(w, cityId)
  const ago = populationsAgo(w, YEARS_KEPT)
  const keys = [city.metro, ...city.market].filter((k) => w.counties[k])
  const sum = (ks: string[], f: (k: string) => number) => ks.reduce((t, k) => t + f(k), 0)
  const g = (k: string) => w.counties[k]!.group
  const home = metroGroup(w, cityId)!
  const total = sum(keys, (k) => g(k).population)
  const football = sum(keys, (k) => g(k).population * g(k).footballFanPct)
  const at = getCity(cityId)
  const others = s.franchises.filter((f) => f.id !== leaving).map((team) => ({ team, miles: distanceMiles(at, getCity(team.cityId)) })).sort((a, b) => a.miles - b.miles)
  const homeOf = (f: Franchise) => w.cities[f.cityId]?.metro ?? ''
  const near = new Set(city.market)
  return {
    cityId,
    city: growth(home.population, ago.get(city.metro) ?? home.population),
    market: growth(total, sum(keys, (k) => ago.get(k) ?? g(k).population)),
    football: { city: home.population * home.footballFanPct, market: football, cityPct: home.footballFanPct, marketPct: total > 0 ? football / total : 0 },
    league: { city: home.population * home.leagueFanPct, market: sum(keys, (k) => g(k).population * g(k).leagueFanPct) },
    strength: home.economicStrength,
    here: others.filter((o) => homeOf(o.team) === city.metro),
    inMarket: others.filter((o) => near.has(homeOf(o.team))),
    nearest: others[0] ?? null,
    pull: areaPull(w, cityId, 0),
    bigger: biggerNeighbor(w, cityId),
    toLeague: others.length ? others.reduce((t, o) => t + o.miles, 0) / others.length : 0,
  }
}

/** Every city a club could play in: the catalog's, once per home county (Massillon is Canton). */
export function openCities(s: GameState): string[] {
  const seen = new Set<string>()
  const taken = new Map(s.franchises.map((f) => [s.world.cities[f.cityId]?.metro, f.cityId]))
  const out: string[] = []
  // The league's own names for its cities come first, so a club's home is never listed under a neighbor's name.
  for (const id of [...taken.values(), ...CITIES.map((c) => c.id)]) {
    const metro = s.world.cities[id]?.metro
    if (!metro || seen.has(metro)) continue
    seen.add(metro)
    out.push(id)
  }
  return out
}

export const cityLabel = (cityId: string) => {
  const c = getCity(cityId)
  return `${c.name}, ${c.state}`
}
