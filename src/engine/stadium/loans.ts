import { RISK_PREMIUM, STADIUM_LOAN } from '@/data/finance'
import type { FranchiseFinances, StadiumLoan } from '@/types/finance'
import type { GameState } from '@/types/game'
import { baseRate } from '../finance/economy'

// Stadium loans (Jeff, Dec 30). A stadium used to go on the same account as everything else, so
// one big project dragged the credit rating down a step a year, and every step raised the interest
// on all of it. Now what cash can't cover of a project is a loan of its own: a rate fixed on the
// day, equal payments for 30 years, and little weight in the credit rating. Running out of money
// day to day is still ordinary debt, with everything that comes with it.

type Loans = Pick<FranchiseFinances, 'stadiumLoans'>
export const stadiumDebt = (fin: Loans): number => (fin.stadiumLoans ?? []).reduce((t, l) => t + l.balance, 0)
export const stadiumPayment = (fin: Loans): number => (fin.stadiumLoans ?? []).reduce((t, l) => t + Math.min(l.payment, Math.round(l.balance * (1 + l.rate))), 0)

/** Today's rate for this franchise. */
export function stadiumLoanRate(s: GameState, fin: Pick<FranchiseFinances, 'creditRating'>): number {
  return baseRate(s) + Math.min(STADIUM_LOAN.maxPremium, RISK_PREMIUM[fin.creditRating] * STADIUM_LOAN.premiumShare)
}

/** The equal yearly payment that clears a balance in this many years. */
export const levelPayment = (balance: number, rate: number, years: number): number =>
  Math.ceil(rate > 0 ? (balance * rate) / (1 - (1 + rate) ** -years) : balance / years)

export function newLoan(s: GameState, fin: Pick<FranchiseFinances, 'creditRating' | 'stadiumLoans'>, amount: number): StadiumLoan {
  const rate = stadiumLoanRate(s, fin)
  const year = s.clock.leagueYear
  return {
    id: `loan-${year}-${(fin.stadiumLoans ?? []).length}`, year, amount, balance: amount, rate,
    payment: levelPayment(amount, rate, STADIUM_LOAN.years), endYear: year + STADIUM_LOAN.years - 1,
  }
}

/** How a project's cost is met: cash on hand first, then a loan. */
export function financing(fin: Pick<FranchiseFinances, 'cash'>, cost: number): { cash: number; loan: number } {
  const cash = Math.min(cost, Math.max(0, fin.cash))
  return { cash, loan: cost - cash }
}

export function payForStadium(s: GameState, fin: FranchiseFinances, cost: number): FranchiseFinances {
  const { cash, loan } = financing(fin, cost)
  return {
    ...fin,
    cash: fin.cash - cash,
    capitalInvestments: fin.capitalInvestments + cost,
    ...(loan > 0 ? { stadiumLoans: [...(fin.stadiumLoans ?? []), newLoan(s, fin, loan)] } : {}),
  }
}

/** Year end: this year's payments. Interest is an expense; paying back what was borrowed isn't. */
export function payLoans(fin: Loans): { loans: StadiumLoan[]; interest: number; principal: number } {
  let interest = 0
  let principal = 0
  const loans = (fin.stadiumLoans ?? []).flatMap((l) => {
    const due = Math.round(l.balance * l.rate)
    const paid = Math.min(l.balance, Math.max(0, l.payment - due))
    interest += due
    principal += paid
    return l.balance > paid ? [{ ...l, balance: l.balance - paid }] : []
  })
  return { loans, interest, principal }
}

/**
 * Ordinary debt that could be moved to a stadium loan: no more than was spent on the stadium in the
 * last 30 years and never borrowed for as such. It's how a stadium bought before these loans
 * existed, or paid for in cash that was missed later, gets the same terms.
 */
export function refinanceable(s: GameState, fin: FranchiseFinances): number {
  if (fin.closed || fin.cash >= 0) return 0
  const since = s.clock.leagueYear - STADIUM_LOAN.years
  const spent = fin.capitalInvestments + fin.history.reduce((t, h) => t + (h.year > since ? h.capitalInvestments : 0), 0)
  const borrowed = (fin.stadiumLoans ?? []).reduce((t, l) => t + (l.year > since ? l.amount : 0), 0)
  return Math.max(0, Math.min(-fin.cash, spent - borrowed))
}

const edit = (s: GameState, teamId: string, change: (fin: FranchiseFinances) => FranchiseFinances): GameState => {
  const fin = s.finances[teamId]
  return fin ? { ...s, finances: { ...s.finances, [teamId]: change(fin) } } : s
}

export function refinanceStadium(s: GameState, teamId: string): GameState {
  return edit(s, teamId, (fin) => {
    const amount = refinanceable(s, fin)
    return amount > 0 ? { ...fin, cash: fin.cash + amount, stadiumLoans: [...(fin.stadiumLoans ?? []), newLoan(s, fin, amount)] } : fin
  })
}

/** The most that can be paid ahead now. */
export const canPayDown = (fin: FranchiseFinances): number => (fin.closed ? 0 : Math.max(0, Math.min(fin.cash, stadiumDebt(fin))))

/** Pay ahead, the dearest loan first. The end year stays, so the yearly payment comes down. */
export function payDownStadium(s: GameState, teamId: string, wanted: number): GameState {
  return edit(s, teamId, (fin) => {
    let left = Math.round(Math.min(wanted, canPayDown(fin)))
    if (left <= 0) return fin
    const paid = left
    const order = [...fin.stadiumLoans!].sort((a, b) => b.rate - a.rate)
    const after = new Map<string, StadiumLoan>()
    for (const l of order) {
      const off = Math.min(left, l.balance)
      left -= off
      const balance = l.balance - off
      after.set(l.id, off ? { ...l, balance, payment: levelPayment(balance, l.rate, Math.max(1, l.endYear - s.clock.leagueYear + 1)) } : l)
    }
    return { ...fin, cash: fin.cash - paid, stadiumLoans: fin.stadiumLoans!.map((l) => after.get(l.id)!).filter((l) => l.balance > 0) }
  })
}
