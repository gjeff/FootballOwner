import { INVESTMENT_RETURN_FACTOR } from '@/data/finance'
import type { GameState } from '@/types/game'
import {
  EXPENSE_CATEGORIES,
  REVENUE_CATEGORIES,
  type FinanceProjection,
  type FinancialPolicies,
  type FranchiseFinances,
} from '@/types/finance'
import { rateCredit, stepRating } from './credit'
import { estimateYear } from './estimators'
import { operatingValue } from './valuation'
import { lines, remainingFraction, seasonPlayed, sum, toDate } from './ledger'
import { payLoans } from '../stadium/loans'
import type { LeagueProjection } from '@/types/league'
import { projectLeague } from './league/projection'

export { sum, remainingFraction } from './ledger'

export const zeroRevenue = () => ({ tickets: 0, media: 0, league: 0, other: 0 })
export const zeroExpenses = () => ({ players: 0, staff: 0, facilities: 0, other: 0 })

/**
 * Where the year is heading: Actual YTD + Forecast Remaining, plus year-end interest (or
 * investment income) and the
 * credit rating that would result. Derived from current state, so it is always up to date.
 * Pass `policies` to preview a change without applying it. Pass `league` (projected once
 * for the whole league) when projecting many franchises; it's computed here otherwise.
 *
 * The League line is the revenue-sharing contribution (spread over the season) plus this
 * franchise's share of the league's year-end result (booked all at once at year end).
 */
export function projectFinances(
  s: GameState,
  teamId: string,
  policies?: FinancialPolicies,
  league?: LeagueProjection | null,
): FinanceProjection | null {
  const fin = s.finances[teamId]
  const estimate = estimateYear(s, teamId, policies)
  if (!fin || !estimate) return null

  const fraction = remainingFraction(s, fin)
  const played = seasonPlayed(s)
  const booked = lines(REVENUE_CATEGORIES, estimate.revenue, fin.actual.revenue, fin.expected?.revenue, fraction)
  const revenue = toDate(booked, played)
  // A policy preview changes this franchise's contribution, so the league has to be re-projected.
  const leagueProj = policies || league === undefined ? projectLeague(s, policies ? { teamId, policies } : undefined) : league
  const projectedDistribution = fin.closed ? 0 : (leagueProj?.distributions[teamId] ?? 0)
  revenue.league = {
    ...revenue.league,
    forecastRemaining: revenue.league.forecastRemaining + projectedDistribution,
    projected: revenue.league.projected + projectedDistribution,
  }
  const bookedExpenses = lines(EXPENSE_CATEGORIES, estimate.expenses, fin.actual.expenses, fin.expected?.expenses, fraction)
  const expenses = toDate(bookedExpenses, played)
  // Cash with the games played so far in it. League money and interest only come at year end.
  const cashToDate =
    fin.cash +
    REVENUE_CATEGORIES.reduce((t, k) => t + revenue[k].actualYtd - booked[k].actualYtd, 0) -
    EXPENSE_CATEGORIES.reduce((t, k) => t + expenses[k].actualYtd - bookedExpenses[k].actualYtd, 0)

  const remainingNet =
    REVENUE_CATEGORIES.reduce((t, k) => t + revenue[k].forecastRemaining, 0) -
    EXPENSE_CATEGORIES.reduce((t, k) => t + expenses[k].forecastRemaining, 0)
  // Stadium loans are paid first, then ordinary interest falls on whatever is short.
  const loan = fin.closed ? { loans: fin.stadiumLoans ?? [], interest: 0, principal: 0 } : payLoans(fin)
  const debtAfter = loan.loans.reduce((t, l) => t + l.balance, 0)
  const cashBeforeInterest = cashToDate + remainingNet - loan.interest - loan.principal
  const interest = fin.closed ? 0 : cashBeforeInterest < 0 ? Math.round(-cashBeforeInterest * fin.borrowingRate) : 0
  expenses.other = { ...expenses.other, forecastRemaining: expenses.other.forecastRemaining + interest + loan.interest, projected: expenses.other.projected + interest + loan.interest }
  const investmentIncome = fin.closed ? 0 : cashBeforeInterest > 0 ? Math.round(cashBeforeInterest * fin.borrowingRate * INVESTMENT_RETURN_FACTOR) : 0
  revenue.other = { ...revenue.other, forecastRemaining: revenue.other.forecastRemaining + investmentIncome, projected: revenue.other.projected + investmentIncome }

  const totalRevenue = REVENUE_CATEGORIES.reduce((t, k) => t + revenue[k].projected, 0)
  const totalExpenses = EXPENSE_CATEGORIES.reduce((t, k) => t + expenses[k].projected, 0)
  const profit = totalRevenue - totalExpenses
  const projectedCash = cashBeforeInterest - interest + investmentIncome

  const expectedProfit = fin.expected ? sum(fin.expected.revenue) - sum(fin.expected.expenses) : null
  const margins = [totalRevenue > 0 ? (profit + loan.interest - oneTimeOf(fin)) / totalRevenue : -1, ...fin.history.slice().reverse().map(marginOf)]
  const projectedRating = stepRating(
    fin.creditRating,
    rateCredit({
      cash: projectedCash,
      operatingValue: operatingValue(s, fin.stadium, fin.history),
      annualExpenses: totalExpenses,
      stadiumDebt: debtAfter,
      margins,
    }),
  )

  return {
    revenue,
    expenses,
    totals: { revenue: totalRevenue, expenses: totalExpenses, profit, expectedProfit },
    interest,
    stadium: { payment: loan.interest + loan.principal, interest: loan.interest, debtAfter },
    investmentIncome,
    cashToDate,
    projectedCash,
    projectedRating,
    projectedDistribution,
    estimate,
  }
}

/** What a move this year added to, or took from, the year's profit. */
export const oneTimeOf = (fin: Pick<FranchiseFinances, 'relocation' | 'year'>): number => (fin.relocation?.year === fin.year ? fin.relocation.income - fin.relocation.cost : 0)

/** Profit as a share of revenue, the way lenders see it: before stadium loan interest. */
export function marginOf(r: { revenue: Record<string, number>; profit: number; stadiumInterest?: number; oneTime?: number }): number {
  const rev = sum(r.revenue)
  return rev > 0 ? (r.profit + (r.stadiumInterest ?? 0) - (r.oneTime ?? 0)) / rev : -1
}
