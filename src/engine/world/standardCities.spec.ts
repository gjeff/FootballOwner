import { describe, expect, it } from 'vitest'
import { CITIES } from '@/data/cities'
import { getEra } from '@/data/eras'
import { canFoundIn } from '../league/franchiseCities'
import { initWorld, growWorld } from './demographics'
import { getWorldData } from '@/data/world'
import { cityPopulation, groupEntries, marketPopulation, metroGroup } from './fans'
import { createRng } from '../util/rng'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { estimateTravel } from '../finance/estimators'

// Standardized City Populations (Jeff, Dec 14).

const total = (w: ReturnType<typeof initWorld>) => groupEntries(w).reduce((t, e) => t + e.group.population, 0)
const league = (year: number) => getWorldData(year).cities.map((c) => c.id)
const metros = (w: ReturnType<typeof initWorld>) => Object.keys(w.cities).map((id) => metroGroup(w, id)!)
const markets = (w: ReturnType<typeof initWorld>) => Object.keys(w.cities).map((id) => Math.round(marketPopulation(w, id) - cityPopulation(w, id)))

describe('standardized city populations', () => {
  it('gives every league city the same population and interest, every market the same size, and keeps the nation total', () => {
    for (const year of [1890, 2026]) {
      const real = initWorld(year)
      const w = initWorld(year, true, league(year))
      const cities = metros(w)
      expect(cities.length).toBe(league(year).length)
      expect(new Set(cities.map((g) => Math.round(g.population))).size).toBe(1)
      expect(new Set(cities.map((g) => g.leagueFanPct.toFixed(6))).size).toBe(1)
      const m = markets(w)
      expect(Math.max(...m) - Math.min(...m)).toBeLessThanOrEqual(2)
      // Markets no longer overlap: each club's is its own.
      expect(new Set(Object.values(w.cities).flatMap((c) => c.market)).size).toBe(cities.length)
      // The nation's total is kept (the rest of the nation outside its markets makes up the difference).
      expect(Math.abs(total(w) - total(real)) / total(real)).toBeLessThan(0.001)
    }
  })

  it('stays even as the years go by', () => {
    let w = initWorld(1890, true, league(1890))
    const rng = createRng(9)
    for (let y = 1891; y <= 1900; y++) w = growWorld(w, y, rng)
    const pops = metros(w).map((g) => g.population)
    expect(Math.max(...pops) - Math.min(...pops)).toBeLessThanOrEqual(1)
  })

  it('charges every club the same travel', () => {
    const options = { ...buildOptions('normal', getEra(1890)), standardCities: true }
    const s = createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options }, 5)
    const costs = s.franchises.map((f) => estimateTravel(s, f.id))
    expect(Math.max(...costs) - Math.min(...costs)).toBeLessThanOrEqual(1)
  }, 120000)

  it('lets a club start in any city, with or without data for the year, on the same terms', () => {
    const start = (year: number, cityId: string) => {
      const era = getEra(year)
      const options = { ...buildOptions('normal', era), standardCities: true }
      return createNewGame({ startYear: year, cityId, teamLocationName: 'Here', leagueName: 'L', teamCount: era.teams.default, leagueType: 'new', options }, 5)
    }
    const s = start(1890, 'el-paso-tx')
    expect(new Set(metros(s.world).map((g) => Math.round(g.population))).size).toBe(1)
    const m = markets(s.world)
    expect(Math.max(...m) - Math.min(...m)).toBeLessThanOrEqual(2)
    expect(Math.abs(total(s.world) - total(initWorld(1890))) / total(initWorld(1890))).toBeLessThan(0.001)
    expect(s.world.cities['el-paso-tx']!.climateType).toBeDefined()
    // Every city in the list, in every era that can be picked.
    for (const year of [1890, 1920, 1933, 1966, 1983, 2026]) {
      for (const c of CITIES) expect(initWorld(year, true, [c.id]).cities[c.id], `${c.id} ${year}`).toBeDefined()
    }
  }, 120000)

  it('without it, offers only cities the year has data for', () => {
    expect(canFoundIn(1890, 'el-paso-tx', false)).toBe(false)
    expect(canFoundIn(1890, 'el-paso-tx', true)).toBe(true)
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length)
  })
})
