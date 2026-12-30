import type { AnnualEstimate, AnnualFinancialRecord, Ledger } from '@/types/finance'
import type { GameState } from '@/types/game'
import type { LeagueAnnualRecord, LeagueLedger } from '@/types/league'

// Consolidated league-wide money (Labor Relations §7): every franchise plus the league, as one
// business. Internal transfers (revenue sharing, distributions, expansion incentives), expansion
// fees and capital spending are left out. Franchise investment income and interest are in.
// Used for the compensation share, profitability and the salary reference alike.

export interface Consolidated {
  revenue: number
  expenses: number
  playerSalaries: number
}

/** Franchise operating revenue. The League line is internal and stays out; `other` carries investment income. */
const franchiseRevenue = (l: Ledger) => l.revenue.tickets + l.revenue.media + l.revenue.other
/** Every franchise expense; `other` carries interest. Capital investments are kept apart already. */
const franchiseExpenses = (l: Ledger) => l.expenses.players + l.expenses.staff + l.expenses.facilities + l.expenses.other
const leagueRevenue = (l: LeagueLedger) => l.revenue.media + l.revenue.sponsorship + l.revenue.other
const leagueExpenses = (l: LeagueLedger) => l.expenses.marketing + l.expenses.officiating + l.expenses.administration + (l.expenses.pensions ?? 0) + l.expenses.other

/** A completed year, from the franchises' archived records and the league's actual books. */
export function consolidateYear(franchises: AnnualFinancialRecord[], league: LeagueLedger): Consolidated {
  const out = { revenue: leagueRevenue(league), expenses: leagueExpenses(league), playerSalaries: 0 }
  for (const r of franchises) {
    out.revenue += franchiseRevenue(r)
    out.expenses += franchiseExpenses(r)
    out.playerSalaries += r.expenses.players
  }
  return out
}

/**
 * The current year from full-year estimates. Estimates don't include year-end investment income
 * or interest, and those depend on payroll, so last year's actual amounts stand in for them.
 * That keeps the salary reference from depending on the salaries it sets (§9.14).
 */
export function projectConsolidated(s: GameState, estimates: Record<string, AnnualEstimate>, league: LeagueLedger): Consolidated {
  const out = { revenue: leagueRevenue(league), expenses: leagueExpenses(league), playerSalaries: 0 }
  for (const [teamId, e] of Object.entries(estimates)) {
    const last = s.finances[teamId]?.history.find((r) => r.year === s.clock.leagueYear - 1)
    out.revenue += franchiseRevenue(e) + (last?.investmentIncome ?? 0)
    out.expenses += franchiseExpenses(e) + (last?.interestExpense ?? 0)
    out.playerSalaries += e.expenses.players
  }
  return out
}

export const shareOf = (c: Pick<Consolidated, 'revenue' | 'playerSalaries'>) => (c.revenue > 0 ? c.playerSalaries / c.revenue : null)

/**
 * Completed years that count for labor purposes, newest last. The founding year is left out:
 * a start-up league's first season says nothing about what players should expect.
 */
export function laborHistory(s: GameState, window: number): LeagueAnnualRecord[] {
  const founded = s.league.foundedYear
  return (s.leagueFinances?.history ?? []).filter((r) => r.year !== founded).slice(-window)
}

/** Pooled over the window, so a big year counts for more than a small one. */
export function pooled(records: LeagueAnnualRecord[]) {
  const revenue = records.reduce((t, r) => t + r.consolidatedRevenue, 0)
  const expenses = records.reduce((t, r) => t + r.consolidatedExpenses, 0)
  const salaries = records.reduce((t, r) => t + r.playerSalaries, 0)
  return {
    share: revenue > 0 ? salaries / revenue : null,
    margin: revenue > 0 ? (revenue - expenses) / revenue : null,
  }
}
