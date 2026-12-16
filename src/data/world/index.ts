import { CITIES } from '../cities'
import type { GeoDemographicsData, WorldData, WorldEventsData } from '@/types/world'
import world1890 from './1890.json'
import world1920 from './1920.json'
import world1933 from './1933.json'
import world1966 from './1966.json'
import world1983 from './1983.json'
import world2026 from './2026.json'
import worldEvents from './events.json'

// The one way the engine reads world data. Everything comes from the bundled JSON today.
// Later, a web service can fetch newer files at app start and pass them to the set*
// functions before any game is created; the getters stay synchronous and nothing else changes.
// A game copies what it needs into its save, so updates only ever affect new games.

export const WORLD_SCHEMA_VERSION = 1

const worlds = new Map<number, WorldData>([
  [1890, world1890 as WorldData],
  [1920, world1920 as WorldData],
  [1933, world1933 as WorldData],
  [1966, world1966 as WorldData],
  [1983, world1983 as WorldData],
  [2026, world2026 as WorldData],
])
let events = worldEvents as WorldEventsData

export const hasWorldData = (startYear: number) => worlds.has(startYear)

export function getWorldData(startYear: number): WorldData {
  const data = worlds.get(startYear)
  if (!data) throw new Error(`No world data for ${startYear}`)
  return data
}

/** Every start year's data file, for facts that don't change with the year (a city's climate). */
export const allWorldData = (): WorldData[] => [...worlds.values()]

export const getWorldEvents = (): WorldEventsData => events

/** Replace a start year's world, e.g. from a downloaded update. Throws if it's invalid. */
export function setWorldData(data: WorldData) {
  const problems = validateWorldData(data)
  if (problems.length) throw new Error(`Invalid world data for ${data.startYear}:\n${problems.join('\n')}`)
  worlds.set(data.startYear, data)
}

export function setWorldEvents(data: WorldEventsData) {
  const problems = validateWorldEvents(data)
  if (problems.length) throw new Error(`Invalid world events:\n${problems.join('\n')}`)
  events = data
}

const pctOk = (d: GeoDemographicsData) =>
  d.leagueFanPct >= 0 && d.leagueFanPct <= d.footballFanPct && d.footballFanPct <= d.sportsFanPct && d.sportsFanPct <= 1

/** Hierarchy and range checks. Returns a list of problems; empty means valid. */
export function validateWorldData(d: WorldData): string[] {
  const out: string[] = []
  if (d.schemaVersion !== WORLD_SCHEMA_VERSION) out.push(`schemaVersion ${d.schemaVersion}, expected ${WORLD_SCHEMA_VERSION}`)
  const known = new Set(CITIES.map((c) => c.id))
  const nations = new Map(d.nations.map((n) => [n.id, n]))
  const markets = new Map(d.markets.map((m) => [m.id, m]))
  const seen = new Set<string>()

  const check = (label: string, g: GeoDemographicsData) => {
    if (!(g.population > 0)) out.push(`${label}: population must be positive`)
    if (!(g.economicStrength > 0)) out.push(`${label}: economicStrength must be positive`)
    if (!pctOk(g)) out.push(`${label}: needs 0 <= league <= football <= sports <= 1`)
  }

  if (!(d.economy.nationalEarnings > 0)) out.push('economy: nationalEarnings must be positive')
  for (const n of d.nations) check(`nation ${n.id}`, n)
  for (const m of d.markets) {
    check(`market ${m.id}`, m)
    if (!nations.has(m.nationId)) out.push(`market ${m.id}: unknown nation ${m.nationId}`)
  }
  for (const c of d.cities) {
    check(`city ${c.id}`, c)
    if (seen.has(c.id)) out.push(`city ${c.id}: listed twice`)
    seen.add(c.id)
    if (!known.has(c.id)) out.push(`city ${c.id}: not in data/cities.ts`)
    if (!markets.has(c.marketId)) out.push(`city ${c.id}: unknown market ${c.marketId}`)
  }

  // Subordinate areas must fit inside their parent, people and fans alike.
  const within = (label: string, parent: GeoDemographicsData, children: GeoDemographicsData[]) => {
    const sum = (f: (g: GeoDemographicsData) => number) => children.reduce((t, g) => t + g.population * f(g), 0)
    if (sum(() => 1) > parent.population) out.push(`${label}: subordinate populations exceed it`)
    for (const k of ['sportsFanPct', 'footballFanPct', 'leagueFanPct'] as const) {
      if (sum((g) => g[k]) > parent.population * parent[k] + 1) out.push(`${label}: subordinate ${k} fans exceed it`)
    }
  }
  for (const m of d.markets) within(`market ${m.id}`, m, d.cities.filter((c) => c.marketId === m.id))
  for (const n of d.nations) within(`nation ${n.id}`, n, d.markets.filter((m) => m.nationId === n.id))
  return out
}

export function validateWorldEvents(d: WorldEventsData): string[] {
  const out: string[] = []
  if (d.schemaVersion !== WORLD_SCHEMA_VERSION) out.push(`schemaVersion ${d.schemaVersion}, expected ${WORLD_SCHEMA_VERSION}`)
  const types = new Set(d.types.map((t) => t.id))
  const ids = new Set<string>()
  for (const e of d.historical.events) {
    if (ids.has(e.id)) out.push(`event ${e.id}: listed twice`)
    ids.add(e.id)
    if (!types.has(e.type)) out.push(`event ${e.id}: unknown type ${e.type}`)
    if (!(e.duration >= 1)) out.push(`event ${e.id}: duration must be at least 1`)
    if (e.profile && e.profile.length !== e.duration) out.push(`event ${e.id}: profile length must equal duration`)
  }
  return out
}
