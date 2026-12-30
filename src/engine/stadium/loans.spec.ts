import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { STADIUM_LOAN } from '@/data/finance'
import type { FranchiseFinances } from '@/types/finance'
import type { GameState } from '@/types/game'
import { creditScore } from '../finance/credit'
import { projectFinances } from '../finance/projection'
import { closeFinancialYear } from '../finance/yearEnd'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { canPayDown, levelPayment, payDownStadium, payLoans, refinanceable, refinanceStadium, stadiumDebt, stadiumLoanRate } from './loans'
import { applyProject, newVenueOptions } from './stadium'

const start = () => createNewGame({ startYear: 2026, cityId: 'chicago-il', teamLocationName: 'Chicago', leagueName: 'The League', teamCount: 8, options: buildOptions('normal', getEra(2026)) }, 7)
const me = (s: GameState) => s.finances[s.userFranchiseId]!
const withFin = (s: GameState, f: Partial<FranchiseFinances>): GameState => ({ ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...me(s), ...f } } })
const build = (s: GameState) => {
  const option = newVenueOptions(s, s.franchises.find((f) => f.id === s.userFranchiseId)!, 60_000)[0]!
  return { cost: option.cost, after: applyProject(s, s.userFranchiseId, { kind: 'replace', option }) }
}

describe('stadium loans (Jeff, Dec 30)', () => {
  it('cover what cash can\'t, at a fixed rate below ordinary borrowing', () => {
    const s = withFin(start(), { cash: 50_000_000, stadiumLoans: [] })
    const { cost, after } = build(s)
    expect(me(after).cash).toBe(0)
    expect(stadiumDebt(me(after))).toBe(cost - 50_000_000)
    expect(me(after).stadiumLoans![0]!.rate).toBeLessThan(me(after).borrowingRate + 1e-9)
    // The worst rating costs no more than the cap.
    expect(stadiumLoanRate(s, { creditRating: 'D' }) - stadiumLoanRate(s, { creditRating: 'AAA' })).toBeLessThan(STADIUM_LOAN.maxPremium)
  })

  it('are paid off in equal payments over the term', () => {
    const payment = levelPayment(1_000_000, 0.06, 30)
    let fin = { stadiumLoans: [{ id: 'a', year: 2026, amount: 1_000_000, balance: 1_000_000, rate: 0.06, payment, endYear: 2055 }] }
    let years = 0
    while (stadiumDebt(fin) > 0 && years < 40) {
      const p = payLoans(fin)
      expect(p.interest + p.principal).toBeLessThanOrEqual(payment)
      fin = { stadiumLoans: p.loans }
      years++
    }
    expect(years).toBe(30)
  })

  it('count for little against the credit rating', () => {
    const base = { cash: 0, operatingValue: 1000, annualExpenses: 500, margins: [0.05] }
    const loan = creditScore({ ...base, stadiumDebt: 800 })
    expect(loan).toBeLessThan(creditScore(base))
    expect(loan).toBeGreaterThan(creditScore({ ...base, cash: -800 }))
  })

  it('are paid at year end, as the projection says', () => {
    const s = build(withFin(start(), { cash: 0, stadiumLoans: [] })).after
    const p = projectFinances(s, s.userFranchiseId)!
    const rec = me(closeFinancialYear(s)).history.at(-1)!
    expect(p.stadium.payment).toBeGreaterThan(p.stadium.interest)
    expect(rec.stadiumInterest).toBe(p.stadium.interest)
    expect(rec.stadiumDebt).toBe(p.stadium.debtAfter)
    // Paying back what was borrowed is cash out, but not an expense.
    expect(rec.beginningCash + rec.profit - rec.endingCash).toBeGreaterThan(p.stadium.payment - p.stadium.interest - 5)
  })

  it('can take over ordinary debt, up to what was spent on the stadium', () => {
    const s = withFin(start(), { cash: -900, capitalInvestments: 600, stadiumLoans: [], creditRating: 'CCC' })
    expect(refinanceable(s, me(s))).toBe(600)
    const after = refinanceStadium(s, s.userFranchiseId)
    expect(me(after).cash).toBe(-300)
    expect(stadiumDebt(me(after))).toBe(600)
    expect(refinanceable(after, me(after))).toBe(0)
  })

  it('can be paid ahead with cash on hand, which lowers the payment', () => {
    const built = build(withFin(start(), { cash: 0, stadiumLoans: [] })).after
    const s = withFin(built, { cash: 10_000_000 })
    expect(canPayDown(me(s))).toBe(10_000_000)
    const after = me(payDownStadium(s, s.userFranchiseId, 99_000_000_000))
    expect(after.cash).toBe(0)
    expect(stadiumDebt(after)).toBe(stadiumDebt(me(s)) - 10_000_000)
    expect(after.stadiumLoans![0]!.payment).toBeLessThan(me(s).stadiumLoans![0]!.payment)
  })
})
