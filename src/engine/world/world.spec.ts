import { describe, expect, it } from 'vitest'
import { playTo, SUPPORTED } from '../testSupport'
import { POPULATION } from '@/data/economy'
import { getEra } from '@/data/eras'
import { getCountyData, getWorldData, getWorldEvents, validateWorldData, validateWorldEvents } from '@/data/world'
import type { EventSource } from '@/types/game'
import type { WorldData } from '@/types/world'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { createRng } from '../util/rng'
import { censusTrend, initWorld, populationAt } from './demographics'
import { advanceEconomy, deriveCondition } from './economy'
import { adjustmentFor, buildProfile, isActive } from './events'
import {
  cityPopulation,
  exclusivePopulations,
  franchiseFanCounts,
  groupEntries,
  marketPopulation,
  nationPopulation,
  reconcileFans,
} from './fans'
import { startWorldYear } from './yearStart'

const start = (seed = 42, events: EventSource = 'real') =>
  createNewGame(
    {
      startYear: 1890,
      cityId: 'canton-oh',
      teamLocationName: 'Canton',
      leagueName: 'The League',
      teamCount: 6,
      options: { ...buildOptions('normal', getEra(1890)), events },
    },
    seed,
  )


describe('world data', () => {
  it('bundled files are valid', () => {
    expect(validateWorldData(getWorldData(1890))).toEqual([])
    expect(validateWorldEvents(getWorldEvents())).toEqual([])
  })

  it('every playable 1890 city has world data', () => {
    const cities = new Set(getWorldData(1890).cities.map((c) => c.id))
    for (const id of getEra(1890).cityIds) expect(cities.has(id)).toBe(true)
  })

  it('catches areas that do not fit inside their parent', () => {
    const d: WorldData = structuredClone(getWorldData(1890))
    d.cities[0]!.population = 10_000_000
    d.cities.push({ ...d.cities[1]! })
    d.cities[2]!.footballFanPct = 0.9
    const problems = validateWorldData(d).join('\n')
    expect(problems).toMatch(/subordinate populations exceed/)
    expect(problems).toMatch(/listed twice/)
    expect(problems).toMatch(/league <= football <= sports/)
  })
})

describe('founding', () => {
  it('starts the economy and world exactly from the data file', () => {
    const s = start()
    const d = getWorldData(1890)
    expect(s.economy.year).toBe(1890)
    expect(s.economy.priceIndex).toBe(d.economy.priceIndex)
    expect(s.economy.actual.baseRate).toBe(d.economy.baseRate)
    expect(s.world.year).toBe(1890)
    expect(s.world.history).toHaveLength(1)
    // Populations come from the county census data (Jeff, Dec 19), the 1890 census here.
    const geo = getCountyData()
    const census = Object.values(geo.counties).reduce((t, c) => t + c.pop[0]!, geo.rest.usa![0]!)
    expect(nationPopulation(s.world, 'usa')).toBe(census)
  })

  it('gives founding franchises the start year fans: none in 1890', () => {
    for (const t of start().franchises) {
      expect(t.fans).toEqual(getWorldData(1890).franchiseFans)
      expect(franchiseFanCounts(start().world, t).total).toEqual({ casual: 0, dieHard: 0 })
    }
  })

  it('weights Relative Economic Strength to 100 nationally', () => {
    const w = start().world
    const groups = groupEntries(w).map((e) => e.group)
    const pop = groups.reduce((t, g) => t + g.population, 0)
    const avg = groups.reduce((t, g) => t + g.population * g.economicStrength, 0) / pop
    expect(avg).toBeCloseTo(100, 0)
  })

  it("keeps each nation's interest at the data file's, county by county", () => {
    for (const year of [1890, 1966, 2026]) {
      const w = initWorld(year)
      const n = getWorldData(year).nations[0]!
      const groups = groupEntries(w).map((e) => e.group)
      const pop = groups.reduce((t, g) => t + g.population, 0)
      const share = (f: (g: (typeof groups)[number]) => number) => groups.reduce((t, g) => t + g.population * f(g), 0) / pop
      expect(share((g) => g.sportsFanPct)).toBeCloseTo(n.sportsFanPct, 3)
      expect(share((g) => g.footballFanPct)).toBeCloseTo(n.footballFanPct, 3)
    }
  })

  it('Start of League Year is idempotent', () => {
    const s = start()
    expect(startWorldYear(s)).toBe(s)
  })
})

describe('economy', () => {
  it('compounds the indices with actual rates and keeps a record per year', () => {
    let s = playTo(start(), 1895, SUPPORTED)
    const h = s.economy.history
    expect(h.map((r) => r.year)).toEqual([1890, 1891, 1892, 1893, 1894, 1895])
    for (let i = 1; i < h.length; i++) {
      expect(h[i]!.priceIndex).toBeCloseTo(h[i - 1]!.priceIndex * (1 + h[i]!.actual.inflation), 1)
      expect(h[i]!.growthIndex).toBeCloseTo(h[i - 1]!.growthIndex * (1 + h[i]!.actual.growth), 1)
    }
    s = startWorldYear(s)
    expect(s.economy.history).toHaveLength(6)
  })

  it('applies events on top of the underlying economy without feeding them back', () => {
    const s = playTo(start(), 1894, SUPPORTED)
    const panic = s.economy.history.find((r) => r.year === 1893)!
    expect(panic.events).toContain('panic-1893')
    const adj = adjustmentFor(s.worldEvents.schedule, 1893)
    expect(panic.actual.growth).toBeCloseTo(panic.underlying.growth + adj.growth, 4)
    expect(panic.actual.growth).toBeLessThan(panic.underlying.growth)
  })

  it('moves back toward the long-run average without events', () => {
    const g = start(1, 'none')
    let next = { ...g.economy, underlying: { inflation: 0.2, growth: -0.1, baseRate: 0.15 } }
    let world = g.worldEvents
    const rng = createRng(5)
    for (let y = 1891; y <= 1910; y++) ({ economy: next, world } = advanceEconomy(next, world, y, rng))
    expect(Math.abs(next.actual.inflation)).toBeLessThan(0.1)
    expect(next.actual.growth).toBeGreaterThan(-0.05)
  })

  it('derives a condition from current and recent growth', () => {
    expect(deriveCondition({ inflation: 0.02, growth: 0.02, baseRate: 0.05 }, [])).toBe('Normal Growth')
    expect(deriveCondition({ inflation: 0.02, growth: -0.08, baseRate: 0.05 }, [])).toBe('Depression')
    expect(deriveCondition({ inflation: 0.02, growth: -0.02, baseRate: 0.05 }, [])).toBe('Recession')
    expect(deriveCondition({ inflation: 0.09, growth: 0.02, baseRate: 0.05 }, [])).toBe('High Inflation')
  })
})

describe('world events', () => {
  it('follows the Events setting', () => {
    const schedule = (src: 'real' | 'made-up' | 'none') => ({ events: start(3, src).worldEvents.schedule })
    const real = schedule('real')
    const madeUp = schedule('made-up')
    const none = schedule('none')
    // No Major Events: no wars or depressions, but sports and cultural shifts still happen.
    const types = new Map(getWorldEvents().types.map((t) => [t.id, t]))
    expect(none.events.length).toBeGreaterThan(0)
    expect(none.events.every((e) => types.get(e.type)?.major === false)).toBe(true)
    expect(none.events.some((e) => e.id === 'world-war-1')).toBe(false)
    expect(real.events.some((e) => e.id === 'world-war-1')).toBe(true)
    expect(real.events.every((e) => e.source === 'historical')).toBe(true) // fictional only after the timeline
    expect(madeUp.events.length).toBeGreaterThan(0)
    expect(madeUp.events.every((e) => e.source === 'fictional')).toBe(true)
  })

  it('generates fictional events after the real timeline ends, ahead of time', () => {
    const s = playTo(start(3, 'real'), 2000, SUPPORTED)
    const end = getWorldEvents().historical.timelineEnd
    const fictional = s.worldEvents.schedule.filter((e) => e.source === 'fictional')
    expect(s.worldEvents.scheduledThrough).toBe(2030)
    expect(fictional.every((e) => e.startYear > end)).toBe(true)
  }, 900_000) // plays many simulated seasons (Free Agency each year adds some time)

  it('is the same schedule for the same seed', () => {
    expect(start(9, 'made-up').worldEvents.schedule).toEqual(start(9, 'made-up').worldEvents.schedule)
  })

  it('builds profiles that start worst for crises and peak in the middle for wars', () => {
    const types = new Map(getWorldEvents().types.map((t) => [t.id, t]))
    const crisis = buildProfile(types.get('financialCrisis')!, 3, 1)
    expect(crisis[0]!.growth).toBeLessThan(crisis[2]!.growth)
    const war = buildProfile(types.get('majorWar')!, 5, 1)
    expect(war[2]!.inflation).toBeGreaterThan(war[0]!.inflation)
    expect(isActive({ id: 'x', type: 'boom', name: '', description: '', source: 'fictional', startYear: 1900, profile: war }, 1904)).toBe(true)
  })
})

describe('population', () => {
  it('grows every area, franchise or not, and keeps the hierarchy consistent', () => {
    const s = playTo(start(), 1900, SUPPORTED)
    const nation = nationPopulation(s.world, 'usa')
    expect(nation).toBeGreaterThan(getWorldData(1890).nations[0]!.population)
    expect(cityPopulation(s.world, 'new-york-ny')).toBeGreaterThan(cityPopulation(initWorld(1890), 'new-york-ny') * 0.95) // no franchise there
    const total = groupEntries(s.world).reduce((t, e) => t + e.group.population, 0)
    expect(total).toBe(nation)
    for (const e of groupEntries(s.world)) expect(e.group.population).toBeGreaterThanOrEqual(0)
  }, 900_000) // plays ten seasons

  it('switches every area to the common baseline after the last census, keeping populations', () => {
    expect(initWorld(1890).counties['39151']!.group.baselineGrowth).not.toBe(POPULATION.commonBaselineGrowth)
    const s = playTo(start(), 2021, SUPPORTED)
    for (const e of groupEntries(s.world)) expect(e.group.baselineGrowth).toBe(POPULATION.commonBaselineGrowth)
  }, 900_000) // plays many simulated seasons (Free Agency each year adds some time)

  it('keeps only nation totals and franchise fans in the yearly history, no county rows', () => {
    const s = playTo(start(), 1892, SUPPORTED)
    const rec = s.world.history.at(-1)!
    expect(rec.year).toBe(1892)
    expect(rec.nations.usa!.population).toBe(Math.round(nationPopulation(s.world, 'usa')))
    const mine = rec.franchises.find((f) => f.franchiseId === s.userFranchiseId)!
    expect(mine.cityId).toBe('canton-oh')
    expect(mine.pops.metro).toBe(Math.round(cityPopulation(s.world, 'canton-oh')))
    expect(Object.keys(rec)).not.toContain('groups')
  })

  it('reaches the 2020 census from any start year, on the census trend alone', () => {
    const geo = getCountyData()
    const stark = geo.counties['39151']!.pop
    for (const year of [1890, 1920, 1966]) {
      const p = populationAt(stark, geo.decades, year) * (1 + censusTrend(stark, geo.decades, year)) ** (2020 - year)
      expect(p).toBeCloseTo(stark.at(-1)!, -1)
    }
    // Between censuses, the decade's own trend; after the last, the last decade's.
    expect(populationAt([100, 200], [1890, 1900], 1895)).toBeCloseTo(141.42, 1)
    expect(populationAt([0, 200], [1890, 1900], 1895)).toBe(0) // not yet a county
  })
})

describe('fans', () => {
  it('splits a franchise into exclusive metro, market and national populations', () => {
    const w = initWorld(1890)
    const p = exclusivePopulations(w, 'canton-oh')
    expect(p.metro + p.market + p.national).toBe(nationPopulation(w, 'usa'))
    expect(p.market).toBe(marketPopulation(w, 'canton-oh') - cityPopulation(w, 'canton-oh'))
  })

  it('makes the home county the metro and every county within 50 miles the market, overlapping between cities', () => {
    const w = initWorld(2026)
    expect(w.cities['canton-oh']!.metro).toBe('39151') // Stark County
    expect(w.cities['princeton-nj']!.metro).toBe('34021') // Mercer County
    expect(w.cities['princeton-nj']!.market).toContain('36061') // New York County, 39.9 miles
    expect(w.cities['new-york-ny']!.market).toContain('34021')
    expect(marketPopulation(w, 'princeton-nj')).toBeGreaterThan(15_000_000)
    // Shared counties are one population each: the groups still add up to the nation.
    expect(groupEntries(w).reduce((t, e) => t + e.group.population, 0)).toBe(nationPopulation(w, 'usa'))
  })

  it('counts fans from percentages, so population growth grows them', () => {
    const w = initWorld(1890)
    const team = { cityId: 'canton-oh', fans: { metro: { casualFanPct: 0.1, dieHardFanPct: 0.05 }, market: { casualFanPct: 0, dieHardFanPct: 0 }, national: { casualFanPct: 0, dieHardFanPct: 0 } } }
    const metro = cityPopulation(w, 'canton-oh')
    expect(franchiseFanCounts(w, team).metro).toEqual({ casual: Math.round(metro * 0.1), dieHard: Math.round(metro * 0.05) })
  })

  it('scales franchises back when they claim more fans than a group has league fans', () => {
    const w = initWorld(1890)
    w.counties[w.cities['cleveland-oh']!.metro]!.group.leagueFanPct = 0.1
    const fans = (m: number) => ({ metro: { casualFanPct: m, dieHardFanPct: 0 }, market: { casualFanPct: 0, dieHardFanPct: 0 }, national: { casualFanPct: 0, dieHardFanPct: 0 } })
    const teams = reconcileFans(w, [{ cityId: 'cleveland-oh', fans: fans(0.08) }, { cityId: 'cleveland-oh', fans: fans(0.08) }])
    const total = teams.reduce((t, x) => t + x.fans.metro.casualFanPct, 0)
    expect(total).toBeCloseTo(0.1, 6)
  })
})

describe('historical world events (Draft 14)', () => {
  const data = getWorldEvents()
  const types = new Map(data.types.map((t) => [t.id, t]))
  const moves = (id: string) => Object.values(types.get(id)!.impact).some((v) => v !== 0)

  it('moves the economy only for the catalog World Events', () => {
    const economic = data.historical.events.filter((e) => moves(e.type)).map((e) => e.catalogId)
    expect(economic.sort()).toEqual(
      ['BOOM_1920', 'COVID', 'DEPRESSION', 'DOTCOM', 'FINANCIAL_CRISIS', 'FLU', 'OIL_CRISIS', 'PANIC_1893', 'PANIC_1907', 'POSTWAR_BOOM', 'STAGFLATION', 'WWI', 'WWII'].sort(),
    )
    for (const id of ['spanish-american-war', 'vietnam-war', 'postwar-recession-1920', 'crash-1987', 'tech-boom']) {
      expect(moves(data.historical.events.find((e) => e.id === id)!.type)).toBe(false)
    }
  })

  it('opens a dialog for wars, depressions, pandemics and the Panic of 1893 only', () => {
    const popup = (id: string) => {
      const e = data.historical.events.find((x) => x.id === id)!
      return e.popup ?? types.get(e.type)!.popup ?? false
    }
    for (const id of ['panic-1893', 'world-war-1', 'flu-1918', 'great-depression', 'world-war-2', 'covid-19']) expect(popup(id)).toBe(true)
    for (const id of ['panic-1907', 'boom-1920s', 'oil-crisis', 'dotcom-bust', 'global-financial-crisis', 'vietnam-war']) expect(popup(id)).toBe(false)
  })
})
