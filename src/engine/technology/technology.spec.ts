import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { finishYear } from '../testSupport'
import { EVENT_CATALOG } from '@/data/events'
import { FAN_TRAVEL_LIMITS } from '@/data/technology'
import type { CompletionRecord } from '@/types/events'
import type { TechnologyState } from '@/types/technology'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import {
  broadcastReach,
  exclusiveReach,
  mediumAccessibility,
  newspaperAccess,
  noAccess,
} from './media'
import {
  attendancePropensity,
  fanTravelAccess,
  innovationTravelCost,
  travelCostIndexFor,
} from './transport'
import { initTechnology, startTechnologyYear, stepAccess } from './yearStart'

const start = (seed = 42) =>
  createNewGame(
    {
      startYear: 1890,
      cityId: 'canton-oh',
      teamLocationName: 'Canton',
      leagueName: 'The League',
      teamCount: 6,
      options: { ...buildOptions('normal', getEra(1890)), events: 'real' },
    },
    seed,
  )


/** Every innovation done at its real-world year, as a game starting in `year` would begin. */
function historyTo(year: number) {
  const completed: Record<string, CompletionRecord> = {}
  for (const d of EVENT_CATALOG.definitions) {
    if (d.historicalYear !== undefined && d.historicalYear <= year) {
      completed[d.id] = {
        occurrenceCount: 1,
        firstOccurrenceYear: d.historicalYear,
        lastOccurrenceYear: d.historicalYear,
      }
    }
  }
  return { clock: { leagueYear: year }, events: { completed } }
}

const tech = (
  access: Partial<TechnologyState['access']>,
  year = 1960,
): { technology: TechnologyState } => ({
  technology: {
    year,
    travelCostIndex: 100,
    efficiency: 1,
    access: { ...noAccess(), ...access },
    history: [],
  },
})

describe('transportation', () => {
  it('makes the market and the nation steadily easier to reach, never past the practical limits', () => {
    const years = [1890, 1920, 1950, 1983, 2026]
    const access = years.map((y) => fanTravelAccess(historyTo(y), y))
    for (let i = 1; i < access.length; i++) {
      expect(access[i]!.market).toBeGreaterThanOrEqual(access[i - 1]!.market)
      expect(access[i]!.national).toBeGreaterThanOrEqual(access[i - 1]!.national)
    }
    for (const a of access) {
      expect(a.national).toBeLessThan(a.market)
      expect(a.market).toBeLessThan(a.metro)
      expect(a.metro).toBeLessThanOrEqual(FAN_TRAVEL_LIMITS.metro)
      expect(a.national).toBeLessThanOrEqual(FAN_TRAVEL_LIMITS.national)
    }
    // Roughly the calibration examples in T&I §4.8.
    expect(access[0]!.market).toBeCloseTo(0.08, 1)
    expect(access[4]!.market).toBeGreaterThan(0.75)
  })

  it('brings the Travel Cost Index down to about 100 by 2000', () => {
    expect(innovationTravelCost(historyTo(1890), 1890)).toBeGreaterThan(250)
    expect(innovationTravelCost(historyTo(2000), 2000)).toBeCloseTo(100, -1)
    expect(innovationTravelCost(historyTo(1960), 1960)).toBeLessThan(
      innovationTravelCost(historyTo(1920), 1920),
    )
  })

  it('raises the attendance propensity of distant fans as transport improves', () => {
    const early = attendancePropensity(historyTo(1890), 1890)
    const late = attendancePropensity(historyTo(1983), 1983)
    expect(late.franchise.market.dieHard).toBeGreaterThan(early.franchise.market.dieHard * 5)
    expect(late.franchise.national.casual).toBeGreaterThan(early.franchise.national.casual)
    expect(late.unaffiliated.national.football).toBe(0)
  })
})

describe('media accessibility', () => {
  it('follows the newspaper era curve and carries it on past the timeline', () => {
    expect(newspaperAccess(1890)).toBeCloseTo(0.6)
    expect(newspaperAccess(1935)).toBeCloseTo(0.85)
    expect(newspaperAccess(2040)).toBeLessThan(newspaperAccess(2026))
    expect(newspaperAccess(2200)).toBeGreaterThan(0)
  })

  it('starts a medium at its seed the year it arrives, then grows it toward saturation', () => {
    const s = historyTo(1960)
    let access = noAccess()
    access = stepAccess(access, s, 1919, 1)
    expect(access.radio).toBe(0)
    access = stepAccess(access, s, 1920, 1)
    const seed = access.radio
    expect(seed).toBeGreaterThan(0)
    for (let y = 1921; y <= 1960; y++) access = stepAccess(access, s, y, 1)
    expect(access.radio).toBeGreaterThan(0.9)
    expect(access.radio).toBeLessThan(1)
    expect(access.television).toBeGreaterThan(0.8)
    expect(access.internet).toBe(0)
  })

  it('grows faster in a strong economy', () => {
    const s = historyTo(1930)
    const after = (pace: number) => {
      let a = noAccess()
      for (let y = 1920; y <= 1928; y++) a = stepAccess(a, s, y, pace)
      return a.radio
    }
    expect(after(1.3)).toBeGreaterThan(after(0.7))
  })

  it('maps every agreement type to an accessibility', () => {
    const t = tech({ radio: 0.4, internet: 0.7 })
    expect(mediumAccessibility(t, 'radio', 1960)).toBe(0.4)
    expect(mediumAccessibility(t, 'streaming', 1960)).toBe(0.7)
    expect(mediumAccessibility(t, 'newspaper', 1960)).toBeCloseTo(newspaperAccess(1960))
  })

  // Agreement exposure scaled by accessibility is tested with popularity (step 6).
})

describe('non-overlapping media reach', () => {
  it('counts each person once, in their preferred medium (T&I §5.11 example)', () => {
    const { exclusive, total } = exclusiveReach([
      { id: 'internet', reach: 0.3 },
      { id: 'television', reach: 0.8 },
      { id: 'radio', reach: 0.95 },
    ])
    expect(exclusive.internet).toBeCloseTo(0.3)
    expect(exclusive.television).toBeCloseTo(0.5)
    expect(exclusive.radio).toBeCloseTo(0.15)
    expect(total).toBeCloseTo(0.95)
  })

  it("doesn't assume the reaches come in any order", () => {
    const { exclusive, total } = exclusiveReach([
      { id: 'internet', reach: 0.9 },
      { id: 'television', reach: 0.8 },
    ])
    expect(exclusive.television).toBe(0)
    expect(total).toBeCloseTo(0.9)
  })

  it('works tier by tier: a local deal only reaches the metro, and two deals on one medium never add up', () => {
    const t = tech({ television: 0.8, radio: 0.95 })
    const local = broadcastReach(t, [{ category: 'television', reach: 'local' }], 1960)
    expect(local.metro.total).toBeCloseTo(0.8)
    expect(local.market.total).toBe(0)
    const both = broadcastReach(
      t,
      [
        { category: 'television', reach: 'local' },
        { category: 'television', reach: 'national' },
        { category: 'radio', reach: 'regional' },
      ],
      1960,
    )
    expect(both.metro.total).toBeCloseTo(0.95)
    expect(both.metro.byMedium.television).toBeCloseTo(0.8)
    expect(both.national.total).toBeCloseTo(0.8)
  })
})

describe('background processing', () => {
  it('starts a game with the technology already in place for its era', () => {
    const early = initTechnology(historyTo(1890))
    expect(early.access.radio).toBe(0)
    expect(early.history).toHaveLength(1)
    const late = initTechnology(historyTo(1965))
    expect(late.access.radio).toBeGreaterThan(0.9)
    expect(late.access.television).toBeGreaterThan(0.9)
    expect(late.travelCostIndex).toBeLessThan(early.travelCostIndex)
  })

  it('advances once a year, keeps a record per year, and is safe to run twice', () => {
    let s = start()
    expect(s.technology.year).toBe(1890)
    s = finishYear(s)
    expect(s.technology.year).toBe(1891)
    expect(s.technology.history.map((r) => r.year)).toEqual([1890, 1891])
    expect(startTechnologyYear(s)).toBe(s)
    expect(travelCostIndexFor(s.technology, 1890)).toBe(s.technology.history[0]!.travelCostIndex)
  })

  it('raises travel costs while event-driven inflation lasts', () => {
    const s = start()
    const next = { ...s, clock: { ...s.clock, leagueYear: 1891 } }
    const calm = startTechnologyYear(next).technology.travelCostIndex
    const shocked = startTechnologyYear({
      ...next,
      economy: {
        ...s.economy,
        actual: { ...s.economy.actual, inflation: s.economy.underlying.inflation + 0.05 },
      },
    }).technology.travelCostIndex
    expect(shocked).toBeGreaterThan(calm)
  })
})
