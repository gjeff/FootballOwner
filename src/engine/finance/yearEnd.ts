import { regularSeasonGames } from '@/engine/rules/competition'
import { INVESTMENT_RETURN_FACTOR } from '@/data/finance'
import type { GameState } from '@/types/game'
import { EXPENSE_CATEGORIES, REVENUE_CATEGORIES, type AnnualEstimate, type FranchiseFinances } from '@/types/finance'
import { isInsolvent, rateCredit, stepRating } from './credit'
import { estimateYear } from './estimators'
import { marginOf, oneTimeOf, remainingFraction, sum } from './projection'
import { franchiseValueOf, operatingValue } from './valuation'
import { closeLeagueYear, settleLeague } from './league/yearEnd'
import { driftStadium } from '../stadium/stadium'
import { age, bookOf } from '../stadium/value'
import { payLoans } from '../stadium/loans'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Step 1 for one franchise: recognize whatever is left of the year. Until Game Week processing
 * exists, that is the whole year, so this is where the season's money changes hands.
 * Returns the revenue-sharing paid to the league along the way.
 */
export function bookRemaining(s: GameState, fin: FranchiseFinances, estimate: AnnualEstimate): { fin: FranchiseFinances; contributed: number } {
  const fraction = remainingFraction(s, fin)
  const revenue = { ...fin.actual.revenue }
  const expenses = { ...fin.actual.expenses }
  let cash = fin.cash
  for (const k of REVENUE_CATEGORIES) {
    const v = Math.round(estimate.revenue[k] * fraction)
    revenue[k] += v
    cash += v
  }
  for (const k of EXPENSE_CATEGORIES) {
    const v = Math.round(estimate.expenses[k] * fraction)
    expenses[k] += v
    cash -= v
  }
  // The League line holds only (negative) contributions until the settlement is added.
  const contributed = -Math.round(estimate.revenue.league * fraction)
  return { fin: { ...fin, cash, actual: { revenue, expenses }, gamesProcessed: regularSeasonGames(s) }, contributed }
}

/**
 * The rest of year-end for one franchise, after the league settlement is booked, in the
 * design doc's order: interest or investment income, profit and cash, facility quality, valuation, credit, archive.
 */
export function finalizeFranchise(s: GameState, fin: FranchiseFinances, estimate: AnnualEstimate): FranchiseFinances {
  const revenue = { ...fin.actual.revenue }
  const expenses = { ...fin.actual.expenses }
  let cash = fin.cash

  // 2a. The year's stadium loan payments (Jeff, Dec 30).
  const loan = payLoans(fin)
  const stadiumDebt = loan.loans.reduce((t, l) => t + l.balance, 0)
  expenses.other += loan.interest
  cash -= loan.interest + loan.principal

  // 2b. Interest, only on debt still owed at year end (a league assessment included); or
  //    investment income on cash left over, at a fraction of the borrowing rate.
  const interestExpense = cash < 0 ? Math.round(-cash * fin.borrowingRate) : 0
  expenses.other += interestExpense
  cash -= interestExpense
  const investmentIncome = cash > 0 ? Math.round(cash * fin.borrowingRate * INVESTMENT_RETURN_FACTOR) : 0
  revenue.other += investmentIncome
  cash += investmentIncome

  // 3. Annual profit (capital investments are not operating expenses).
  const profit = sum(revenue) - sum(expenses)

  // 4. The venue's condition moves with the spending philosophy and its quality falls behind
  //    contemporary standards unless it is kept up (Stadium & Facilities §3).
  const { qualityTrend } = estimate.facilities
  const year = s.clock.leagueYear
  const kept = driftStadium(fin.stadium, qualityTrend)
  const stadium = kept.ownership === 'owned' ? { ...kept, book: age(s, year, bookOf(s, fin.stadium, year), qualityTrend) } : kept

  // 5-6. Value and credit, judged on the completed year plus history.
  const oneTime = oneTimeOf(fin)
  const record = { year: s.clock.leagueYear, revenue, profit, ...(oneTime ? { oneTime } : {}), ...(loan.interest ? { stadiumInterest: loan.interest } : {}) }
  const history = [...fin.history]
  const operating = operatingValue(s, stadium, [...history, record])
  const creditRating = stepRating(
    fin.creditRating,
    rateCredit({
      cash,
      operatingValue: operating,
      annualExpenses: sum(expenses),
      stadiumDebt,
      margins: [marginOf(record), ...history.slice().reverse().map(marginOf)],
    }),
  )
  const franchiseValue = franchiseValueOf(operating, cash, stadiumDebt)

  // 8. Archive.
  history.push({
    year: s.clock.leagueYear,
    beginningCash: fin.beginningCash,
    endingCash: cash,
    revenue,
    expenses,
    profit,
    capitalInvestments: fin.capitalInvestments,
    interestExpense: interestExpense + loan.interest,
    investmentIncome,
    franchiseValue,
    creditRating,
    ...(oneTime ? { oneTime } : {}),
    ...(loan.interest ? { stadiumInterest: loan.interest, stadiumDebt } : {}),
  })

  return {
    ...fin,
    cash,
    ...(fin.stadiumLoans ? { stadiumLoans: loan.loans } : {}),
    actual: { revenue, expenses },
    stadium,
    franchiseValue,
    creditRating,
    closed: true,
    history,
  }
}

/**
 * End-of-year step, run while still in the old year. Idempotent: each book is closed once.
 *  1. Every franchise books the rest of its season, paying revenue sharing to the league.
 *  2. The league books the rest of its year; its balance, surplus or deficit, is split among
 *     the franchises by their fixed shares and booked to their League line.
 *  3. Only then does each franchise pay interest and get valued and rated, so a league
 *     assessment counts against it this year.
 *  4. The player at the lowest rating loses the franchise. AI franchises there await the
 *     player's decision at the next Start of League Year (if teams may fold).
 */
export function closeFinancialYear(state: GameState): GameState {
  const open = (f: FranchiseFinances) => !f.closed && f.year === state.clock.leagueYear
  const estimates: Record<string, AnnualEstimate> = {}
  for (const [id, fin] of Object.entries(state.finances)) {
    if (!open(fin)) continue
    const e = estimateYear(state, id)
    // Striking players weren't paid for the weeks they sat out (Labor §20.1).
    const withheld = Math.round(state.leagueFinances?.labor.withheldPay?.[id] ?? 0)
    if (e) estimates[id] = withheld ? { ...e, expenses: { ...e.expenses, players: Math.max(0, e.expenses.players - withheld) } } : e
  }

  // 1.
  const finances: Record<string, FranchiseFinances> = { ...state.finances }
  const contributed: Record<string, number> = {}
  for (const [id, e] of Object.entries(estimates)) {
    const booked = bookRemaining(state, finances[id]!, e)
    finances[id] = booked.fin
    contributed[id] = booked.contributed
  }

  // 2.
  const settled = settleLeague(state, estimates, contributed)
  for (const [id, amount] of Object.entries(settled.distributions)) {
    const fin = finances[id]
    if (!fin || !estimates[id]) continue
    finances[id] = {
      ...fin,
      cash: fin.cash + amount,
      actual: { ...fin.actual, revenue: { ...fin.actual.revenue, league: fin.actual.revenue.league + amount } },
    }
  }

  // 3.
  for (const [id, e] of Object.entries(estimates)) finances[id] = finalizeFranchise(state, finances[id]!, e)

  let next: GameState = { ...state, finances }
  if (settled.league) next = closeLeagueYear(next, settled.league, settled.distributions)

  // 4.
  const user = finances[state.userFranchiseId]
  const bankrupt = !!user && isInsolvent(user)
  return {
    ...next,
    gameOver: bankrupt ? { leagueYear: state.clock.leagueYear, reason: 'bankruptcy' } : state.gameOver,
  }
}
