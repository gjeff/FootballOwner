import { regularSeasonGames } from '@/engine/rules/competition'
import type { GameState } from '@/types/game'
import type { AnnualEstimate } from '@/types/finance'
import { LEAGUE_EXPENSE_CATEGORIES, LEAGUE_REVENUE_CATEGORIES, type LeagueFinances } from '@/types/league'
import { isInsolvent } from '../credit'
import { priceLevel } from '../economy'
import { remainingFraction, sum } from '../ledger'
import { estimateLeagueYear } from './projection'
import { allocate, settlementShares } from './shares'
import { consolidateYear, shareOf } from '../../labor/consolidated'
import { laborSnapshot } from '../../labor/yearSteps'

/**
 * Book the rest of the league's year and split its balance among the franchises.
 * Contributions come from what the franchises actually paid, so the two books agree exactly.
 * The league carries no interest: a deficit is simply passed on.
 */
export function settleLeague(
  s: GameState,
  estimates: Record<string, AnnualEstimate>,
  contributed: Record<string, number>,
): { league: LeagueFinances | null; distributions: Record<string, number> } {
  const lf = s.leagueFinances
  if (!lf || lf.closed || lf.year !== s.clock.leagueYear) return { league: null, distributions: {} }

  const annual = estimateLeagueYear(s, lf, estimates)
  const fraction = remainingFraction(s, lf)
  const revenue = { ...lf.actual.revenue }
  const expenses = { ...lf.actual.expenses }
  let cash = lf.cash
  for (const k of LEAGUE_REVENUE_CATEGORIES) {
    if (k === 'contributions') continue
    const v = Math.round(annual.revenue[k] * fraction)
    revenue[k] += v
    cash += v
  }
  const paid = sum(contributed)
  revenue.contributions += paid
  cash += paid
  for (const k of LEAGUE_EXPENSE_CATEGORIES) {
    const v = Math.round(annual.expenses[k] * fraction)
    expenses[k] = (expenses[k] ?? 0) + v
    cash -= v
  }

  const distributions = allocate(cash, settlementShares(s, lf, cash))
  return {
    league: { ...lf, cash: 0, actual: { revenue, expenses }, gamesProcessed: regularSeasonGames(s) },
    distributions,
  }
}

/**
 * After the franchises are finalized: labor metrics, the annual record, and the
 * list of failed AI franchises for the player to resolve next year.
 */
export function closeLeagueYear(s: GameState, lf: LeagueFinances, distributions: Record<string, number>): GameState {
  const teams = s.franchises.map((t) => s.finances[t.id]).filter((f) => f !== undefined)
  const combinedValue = teams.reduce((t, f) => t + f.franchiseValue, 0)

  const archived = teams.flatMap((f) => f.history.filter((r) => r.year === s.clock.leagueYear))
  const consolidated = consolidateYear(archived, lf.actual)

  const net = sum(lf.actual.revenue) - sum(lf.actual.expenses)

  const failures = s.options.allowTeamsToFold
    ? s.franchises.filter((t) => t.id !== s.userFranchiseId && !!s.finances[t.id] && isInsolvent(s.finances[t.id]!)).map((t) => t.id)
    : []

  const closed: LeagueFinances = {
    ...lf,
    closed: true,
    failures,
    history: [
      ...lf.history,
      {
        year: s.clock.leagueYear,
        revenue: lf.actual.revenue,
        expenses: lf.actual.expenses,
        net,
        franchises: teams.length,
        combinedValue,
        averageValue: teams.length ? Math.round(combinedValue / teams.length) : 0,
        priceLevel: priceLevel(s, s.clock.leagueYear),
        playerSalaries: consolidated.playerSalaries,
        consolidatedRevenue: consolidated.revenue,
        consolidatedExpenses: consolidated.expenses,
        playerRevenueShare: shareOf(consolidated),
        // Provisional: the end-of-year labor step replaces it once players have reacted.
        labor: laborSnapshot(s, lf.labor),
        revenueSharing: lf.revenueSharing,
        distributionMethod: lf.distributionMethod,
        distributions,
      },
    ],
  }
  return { ...s, leagueFinances: closed }
}
