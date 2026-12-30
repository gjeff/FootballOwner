import { stadiumDebt } from './loans'
import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { DRIFT } from '@/data/stadium'
import type { GameState } from '@/types/game'
import type { Stadium } from '@/types/finance'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { estimateYear } from '../finance/estimators'
import { operatingValue } from '../finance/valuation'
import {
  applyProject, driftStadium, foundingOptions, namingOffer, OUTSIDE_WINDOW, projectBlocked, quoteProject, sellNamingRights,
} from './stadium'

// Stadium & Facilities (Detail - Stadium and Facilities, Draft 1; review decisions).

const game = (startYear: number, cityId = startYear < 1933 ? 'canton-oh' : 'chicago-il', stadiumOption?: string) =>
  createNewGame({ startYear, cityId, teamLocationName: 'Home', leagueName: 'L', teamCount: getEra(startYear).teams.default, options: { ...buildOptions('normal', getEra(startYear)), stadiumOption } }, 7)
const mine = (s: GameState) => s.finances[s.userFranchiseId]!

describe('initial venues (§5)', () => {
  it('offers a new franchise cheap local grounds, a larger rental and its own grounds', () => {
    const s = game(1890)
    const team = s.franchises.find((f) => f.id === s.userFranchiseId)!
    const options = foundingOptions(s, team, 1890, 2000)
    expect(options.map((o) => o.id)).toEqual(['local', 'larger', 'build'])
    expect(options[0]!.stadium.ownership).toBe('rented')
    expect(options[0]!.stadium.annualRent).toBeGreaterThan(0)
    expect(options[0]!.cost).toBe(0)
    const build = options.at(-1)!
    expect(build.stadium.ownership).toBe('owned')
    expect(build.cost).toBeGreaterThan(options[0]!.stadium.annualRent * 20)
    expect(build.stadium.capacity).toBeGreaterThan(options[0]!.stadium.capacity)
  })

  it('gives the player the local grounds unless he chose otherwise, and charges a build to his starting money', () => {
    expect(mine(game(1890)).stadium.ownership).toBe('rented')
    const built = mine(game(1890, 'canton-oh', 'build'))
    expect(built.stadium.ownership).toBe('owned')
    expect(built.capitalInvestments).toBeGreaterThan(0)
    expect(built.cash).toBe(built.beginningCash - built.capitalInvestments)
  })

  it('inherits established venues at a takeover start, owned or leased, with the era\'s technology', () => {
    const s = game(2026)
    const venues = s.franchises.map((f) => s.finances[f.id]!.stadium)
    expect(venues.some((v) => v.ownership === 'owned')).toBe(true)
    expect(venues.some((v) => v.ownership === 'rented')).toBe(true)
    for (const v of venues) {
      expect(v.lights).toBe(true)
      expect(v.condition).toBeGreaterThan(0)
      if (v.ownership === 'rented') expect(v.annualRent).toBeGreaterThan(0)
      else expect(v.annualRent).toBe(0)
      if (v.roof !== 'outdoor') expect(v.surface).toBe('turf')
    }
    expect(game(1933).franchises.every((f) => game(1933).finances[f.id]!.stadium.surface === 'grass')).toBe(true)
  })
})

describe('condition and quality (§3)', () => {
  const venue = (o: Partial<Stadium>): Stadium => ({
    name: 'X Field', yearBuilt: 1890, ownership: 'owned', capacity: 2000, condition: 60, quality: 50, roof: 'outdoor', surface: 'grass', lights: false, annualRent: 0, ...o,
  })
  it('moves condition with spending, and quality falls behind unless the venue is well kept and spending is up', () => {
    expect(driftStadium(venue({}), -5).condition).toBe(55)
    expect(driftStadium(venue({}), 0).quality).toBe(50 - DRIFT.obsolescence)
    expect(driftStadium(venue({ condition: 80 }), 6).quality).toBeGreaterThan(50)
    expect(driftStadium(venue({ condition: 40 }), 6).quality).toBeLessThan(50)
  })
  it("keeps a rented venue's condition inside the tenant's band", () => {
    const [lo, hi] = DRIFT.rentedBand
    expect(driftStadium(venue({ ownership: 'rented', condition: hi }), 6).condition).toBe(hi)
    expect(driftStadium(venue({ ownership: 'rented', condition: lo }), -5).condition).toBe(lo)
  })
})

describe('projects (§4, §6)', () => {
  it('are only allowed at the Start of League Year, and rented venues can only be replaced', () => {
    const s = game(1890)
    expect(projectBlocked(s, s.userFranchiseId, { kind: 'renovate', level: 'minor' })).toMatch(/Rented/)
    const owned = game(1890, 'canton-oh', 'build')
    expect(projectBlocked(owned, owned.userFranchiseId, { kind: 'expand', step: 0.25 })).toBeNull()
    const later = { ...owned, clock: { ...owned.clock, phase: 'RegularSeason' as const } }
    expect(projectBlocked(later, later.userFranchiseId, { kind: 'expand', step: 0.25 })).toBe(OUTSIDE_WINDOW)
  })

  it("won't install technology that hasn't been invented", () => {
    const s = game(1890, 'canton-oh', 'build')
    expect(projectBlocked(s, s.userFranchiseId, { kind: 'renovate', level: 'minor', change: { roof: 'enclosed' } })).toMatch(/not been invented/)
  })

  it('takes effect at once, paid once as a capital investment, never an operating expense', () => {
    const s = game(1890, 'canton-oh', 'build')
    const before = mine(s)
    const p = { kind: 'expand' as const, step: 0.25 }
    const q = quoteProject(s, s.userFranchiseId, p)
    const after = applyProject(s, s.userFranchiseId, p)
    expect(mine(after).stadium.capacity).toBe(q.stadium.capacity)
    expect(mine(after).stadium.capacity).toBeGreaterThan(before.stadium.capacity)
    // What cash can't cover is a stadium loan (Jeff, Dec 30).
    expect(mine(after).cash - stadiumDebt(mine(after))).toBe(before.cash - stadiumDebt(before) - q.cost)
    expect(mine(after).cash).toBeGreaterThanOrEqual(0)
    expect(mine(after).capitalInvestments).toBe(before.capitalInvestments + q.cost)
    expect(estimateYear(after, after.userFranchiseId)!.expenses.facilities).toBeGreaterThan(estimateYear(s, s.userFranchiseId)!.expenses.facilities)
  })
})

describe('value and naming rights', () => {
  it("gives a renting franchise's business a floor of a few years' rent", () => {
    const s = game(1890)
    expect(operatingValue(s, mine(s).stadium, [{ profit: -500 }])).toBeGreaterThan(0)
  })

  it('sells naming rights once advertising rules allow them: a new name and Other revenue', () => {
    expect(namingOffer(game(1890), game(1890).userFranchiseId)).toBeNull()
    const s = game(1983)
    const offer = namingOffer(s, s.userFranchiseId)
    expect(offer).not.toBeNull()
    const before = estimateYear(s, s.userFranchiseId)!.revenue.other
    const sold = sellNamingRights(s, s.userFranchiseId)
    expect(mine(sold).stadium.name.startsWith(offer!.company)).toBe(true)
    expect(estimateYear(sold, sold.userFranchiseId)!.revenue.other).toBe(before + offer!.annualAmount)
    // No company names two stadiums at once.
    const other = sold.franchises.find((f) => f.id !== sold.userFranchiseId)!
    expect(namingOffer(sold, other.id)?.company).not.toBe(offer!.company)
  })
})
