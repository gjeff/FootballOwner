import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { initWorld, growWorld } from './demographics'
import { groupEntries, marketPopulation } from './fans'
import { createRng } from '../util/rng'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { estimateTravel } from '../finance/estimators'

// Standardized City Populations (Jeff, Dec 14).

const total = (w: ReturnType<typeof initWorld>) => groupEntries(w).reduce((t, e) => t + e.group.population, 0)

describe('standardized city populations', () => {
  it('gives every city the same population and interest, every market the same size, and keeps the nation total', () => {
    for (const year of [1890, 2026]) {
      const real = initWorld(year)
      const w = initWorld(year, true)
      const cities = Object.values(w.cities).map((c) => c.group)
      expect(new Set(cities.map((g) => Math.round(g.population))).size).toBe(1)
      expect(new Set(cities.map((g) => g.leagueFanPct.toFixed(6))).size).toBe(1)
      const markets = Object.keys(w.markets).map((id) => Math.round(marketPopulation(w, id)))
      expect(Math.max(...markets) - Math.min(...markets)).toBeLessThanOrEqual(2)
      // The nation's total is kept (the rest of the nation outside its markets makes up the difference).
      expect(Math.abs(total(w) - total(real)) / total(real)).toBeLessThan(0.001)
    }
  })

  it('stays even as the years go by', () => {
    let w = initWorld(1890, true)
    const rng = createRng(9)
    for (let y = 1891; y <= 1900; y++) w = growWorld(w, y, rng)
    const pops = Object.values(w.cities).map((c) => c.group.population)
    expect(Math.max(...pops) - Math.min(...pops)).toBeLessThanOrEqual(1)
  })

  it('charges every club the same travel', () => {
    const options = { ...buildOptions('normal', getEra(1890)), standardCities: true }
    const s = createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options }, 5)
    const costs = s.franchises.map((f) => estimateTravel(s, f.id))
    expect(Math.max(...costs) - Math.min(...costs)).toBeLessThanOrEqual(1)
  }, 120000)
})
