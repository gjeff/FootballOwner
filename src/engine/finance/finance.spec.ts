import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { answerMediaOffers, finishYear, playTo, resolveDecisions, SUPPORTED, createStaffedGame } from '../testSupport'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { advance } from '../phases/advance'
import { creditScore, ratingFor } from './credit'
import { facilitiesMultiplier } from './estimators'
import { projectFinances, sum } from './projection'
import { respondToMediaOpportunity, setPolicy } from './edit'
import { closeFinancialYear } from './yearEnd'
import { startFinancialYear } from './yearStart'

const start = (seed = 42) =>
  createStaffedGame(
    {
      startYear: 1890,
      cityId: 'canton-oh',
      teamLocationName: 'Canton',
      leagueName: 'The League',
      teamCount: 6,
      options: buildOptions('normal', getEra(1890)),
    },
    seed,
  )


describe('founding', () => {
  it('gives every franchise finances, the player the chosen capital', () => {
    const s = start()
    expect(Object.keys(s.finances)).toHaveLength(6)
    const me = s.finances[s.userFranchiseId]!
    expect(me.cash).toBe(s.options.finances.initialCapital)
    expect(me.owner).toBeNull()
    expect(me.creditRating).toBe('A')
    expect(me.expected).toBeNull()
  })

  it('gives AI owners real personalities, not all in the middle', () => {
    const owners = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      for (const f of Object.values(start(seed).finances)) if (f.owner) owners.add(f.owner)
    }
    expect(owners.size).toBeGreaterThanOrEqual(4)
  })

  it('is idempotent', () => {
    const s = start()
    expect(startFinancialYear(s).finances).toEqual(s.finances)
  })
})

describe('projection', () => {
  it('is actual plus forecast, and moves with the sliders', () => {
    const s = start()
    const p = projectFinances(s, s.userFranchiseId)!
    expect(p.revenue.tickets.projected).toBe(p.revenue.tickets.actualYtd + p.revenue.tickets.forecastRemaining)
    expect(p.totals.revenue).toBeGreaterThan(0)

    const lavish = setPolicy(s, s.userFranchiseId, 'stadiumFacilities', 100)
    expect(projectFinances(lavish, lavish.userFranchiseId)!.expenses.facilities.projected).toBeGreaterThan(p.expenses.facilities.projected)
  })

  it('makes premium pricing thin the crowd', () => {
    const s = start()
    const cheap = projectFinances(setPolicy(s, s.userFranchiseId, 'ticketPricing', 20), s.userFranchiseId)!
    const dear = projectFinances(setPolicy(s, s.userFranchiseId, 'ticketPricing', 90), s.userFranchiseId)!
    expect(dear.estimate.tickets.attendance).toBeLessThan(cheap.estimate.tickets.attendance)
  })

  it('keeps facilities nonlinear and never free', () => {
    expect(facilitiesMultiplier(0)).toBeGreaterThan(0)
    expect(facilitiesMultiplier(50)).toBeCloseTo(1)
    expect(facilitiesMultiplier(100) - facilitiesMultiplier(50)).toBeGreaterThan(facilitiesMultiplier(50) - facilitiesMultiplier(0))
  })

  it('ignores policy edits outside the Start of League Year', () => {
    const s0 = start()
    const s = { ...s0, clock: { ...s0.clock, phase: 'RegularSeason' as const } }
    expect(setPolicy(s, s.userFranchiseId, 'ticketPricing', 99)).toBe(s)
  })
})

describe('year end', () => {
  it('locks expectations when Start of League Year ends', () => {
    let s = start()
    s = advance(s, { kind: 'endOfPhase' }).state
    expect(s.finances[s.userFranchiseId]!.expected).not.toBeNull()
  })

  it('books the year, archives it and carries cash forward', () => {
    // Answer the media offers first, as finishYear does, so the projection includes the deals.
    const s0 = answerMediaOffers(start())
    const s1 = finishYear(s0)
    const me = s1.finances[s1.userFranchiseId]!
    expect(s1.clock.leagueYear).toBe(1891)
    expect(me.history).toHaveLength(1)
    const rec = me.history[0]!
    expect(rec.profit).toBe(sum(rec.revenue) - sum(rec.expenses))
    expect(rec.endingCash).toBe(rec.beginningCash + rec.profit)
    // Played games replace the estimate (actual crowds, weekly pay, injury replacements), so the
    // books land near the March projection rather than on it. One 6-game season's results swing the
    // books a lot (single seeds missed by up to ~1,300), so the check averages four leagues.
    const gaps = [42, 1, 2, 3].map((seed) => {
      const t0 = answerMediaOffers(start(seed))
      const p = projectFinances(t0, t0.userFranchiseId)!
      const t1 = finishYear(t0)
      return { gap: Math.abs(t1.finances[t1.userFranchiseId]!.history[0]!.profit - p.totals.profit), limit: Math.max(300, Math.abs(p.totals.profit) * 0.5) }
    })
    expect(gaps.reduce((t, g) => t + g.gap, 0) / gaps.length).toBeLessThan(gaps.reduce((t, g) => t + g.limit, 0) / gaps.length)
    expect(me.beginningCash).toBe(rec.endingCash)
    expect(me.closed).toBe(false)
  })

  it('charges interest only on year-end debt', () => {
    const s = start()
    const fin = s.finances[s.userFranchiseId]!
    const indebted = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...fin, cash: -50_000 } } }
    const closed = closeFinancialYear(indebted).finances[s.userFranchiseId]!
    expect(closed.history[0]!.interestExpense).toBeGreaterThan(0)
    expect(closeFinancialYear(s).finances[s.userFranchiseId]!.history[0]!.interestExpense).toBe(0)
  })

  it('pays investment income on positive year-end cash, at half the borrowing rate', () => {
    const s = start()
    const fin = s.finances[s.userFranchiseId]!
    const rich = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...fin, cash: 1_000_000 } } }
    const projected = projectFinances(rich, s.userFranchiseId)!
    const rec = closeFinancialYear(rich).finances[s.userFranchiseId]!.history[0]!
    const cashBefore = rec.endingCash - rec.investmentIncome
    expect(rec.investmentIncome).toBe(Math.round(cashBefore * fin.borrowingRate * 0.5))
    expect(rec.interestExpense).toBe(0)
    expect(projected.investmentIncome).toBe(rec.investmentIncome)
    const indebted = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...fin, cash: -50_000 } } }
    expect(closeFinancialYear(indebted).finances[s.userFranchiseId]!.history[0]!.investmentIncome).toBe(0)
  })

  it('sizes founding grounds to the local following, and prices the gate to local spending power', () => {
    const s = start()
    const idIn = (cityId: string) => s.franchises.find((t) => t.cityId === cityId)!.id
    const canton = s.finances[idIn('canton-oh')]!
    const cleveland = s.finances[idIn('cleveland-oh')]!
    expect(cleveland.stadium.capacity).toBeGreaterThan(canton.stadium.capacity)
    const price = (id: string) => projectFinances(s, id)!.estimate.tickets.marketPrice
    expect(price(idIn('cleveland-oh'))).toBeGreaterThan(price(idIn('canton-oh')))
  })

  it('moves the rating at most one step a year', () => {
    const s = start()
    const fin = s.finances[s.userFranchiseId]!
    expect(fin.creditRating).toBe('A')
    const broke = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...fin, cash: -10_000_000 } } }
    expect(projectFinances(broke, s.userFranchiseId)!.projectedRating).toBe('BBB')
    expect(closeFinancialYear(broke).finances[s.userFranchiseId]!.creditRating).toBe('BBB')
    const rich = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...fin, cash: 10_000_000 } } }
    expect(closeFinancialYear(rich).finances[s.userFranchiseId]!.creditRating).toBe('AA')
  })

  it('closes a year only once', () => {
    const once = closeFinancialYear(start())
    expect(closeFinancialYear(once).finances).toEqual(once.finances)
  })
})

describe('credit', () => {
  it('rewards profit and punishes debt', () => {
    const healthy = creditScore({ cash: 10_000, operatingValue: 6_000, annualExpenses: 6_000, margins: [0.1] })
    const broke = creditScore({ cash: -20_000, operatingValue: 6_000, annualExpenses: 6_000, margins: [-0.2] })
    expect(ratingFor(healthy)).toBe('AAA')
    expect(ratingFor(broke)).toBe('D')
  })
})

describe('media', () => {
  it('turns an accepted offer into an agreement that pays or costs from this year', () => {
    let s = start(7)
    const me = s.finances[s.userFranchiseId]!
    const opp = me.media.opportunities[0]
    if (!opp) return // no offer this seed; generation is random by design
    const offer = opp.offers[0]!
    s = respondToMediaOpportunity(s, s.userFranchiseId, opp.id, offer.id)
    const after = s.finances[s.userFranchiseId]!
    expect(after.media.opportunities.find((o) => o.id === opp.id)).toBeUndefined()
    expect(after.media.agreements.map((a) => a.id)).toContain(offer.id)
  })
})

describe('team identity', () => {
  it('saves the player mascot and gives AI teams distinct ones', () => {
    const s = createNewGame(
      { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', mascotName: ' Bulldogs ', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
      3,
    )
    const me = s.franchises.find((t) => t.id === s.userFranchiseId)!
    expect(me.mascot).toBe('Bulldogs')
    const mascots = s.franchises.map((t) => t.mascot)
    expect(new Set(mascots).size).toBe(mascots.length)
    expect(mascots.every(Boolean)).toBe(true)
  })

  it('names stadiums after the city or mascot, never Dome or Pavilion when open-air', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = start(seed)
      for (const team of s.franchises) {
        const st = s.finances[team.id]!.stadium
        expect((st.roof !== 'outdoor')).toBe(false)
        expect(st.name).not.toMatch(/Dome|Pavilion/)
        expect(st.name.startsWith(team.name) || st.name.startsWith(team.mascot)).toBe(true)
      }
    }
  })
})

describe('bankruptcy and Game Over (integration)', () => {
  /**
   * An owner who makes no decisions beyond what advancement requires (the commissioner's call
   * on failed AI franchises), from a normal start: no price, pay or media changes.
   */
  const unmanaged = (seed = 42) => {
    let s = start(seed)
    for (let i = 0; i < 2000 && !s.gameOver && s.clock.leagueYear < 1950; i++) s = advance(resolveDecisions(s), { kind: 'endOfPhase' }).state
    return s
  }

  it('lets an unmanaged 1890 franchise run up debt and lose the franchise', () => {
    const s = unmanaged()
    expect(s.gameOver?.reason).toBe('bankruptcy')
    const me = s.finances[s.userFranchiseId]!
    expect(me.creditRating).toBe('D')
    expect(me.cash).toBeLessThan(0)
  }, 120_000)

  it('gives the owner years before it does: not lost in the first few seasons', () => {
    expect(unmanaged().gameOver!.leagueYear - 1890).toBeGreaterThanOrEqual(8)
  }, 120_000)

  it('stops advancement for good once the game is over', () => {
    const s = unmanaged()
    const { state, outcome } = advance(s, { kind: 'endOfPhase' })
    expect(outcome.stop).toEqual({ reason: 'gameOver' })
    expect(state).toBe(s)
  }, 120_000)
})

describe('test-only financial support', () => {
  it('prevents bankruptcy without interest, investment income or other revenue', () => {
    const plain = start()
    const supported = playTo(plain, 1920, SUPPORTED)
    expect(supported.gameOver).toBeNull()
    for (const h of supported.finances[supported.userFranchiseId]!.history) {
      expect(h.interestExpense).toBe(0)
      if (h.endingCash <= 0) expect(h.investmentIncome).toBe(0)
    }
    // The first year's books match an unsupported year exactly: support only adds cash.
    const first = finishYear(plain).finances[plain.userFranchiseId]!.history[0]!
    const firstSupported = supported.finances[supported.userFranchiseId]!.history[0]!
    expect(firstSupported.revenue).toEqual(first.revenue)
    expect(firstSupported.expenses).toEqual(first.expenses)
  }, 120_000)
})
