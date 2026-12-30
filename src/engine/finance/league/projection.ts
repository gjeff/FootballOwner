import { spendingCurve } from '@/data/finance'
import { LEAGUE_BASE } from '@/data/league'
import { competitionRules, regularSeasonGames } from '@/engine/rules/competition'
import type { GameState } from '@/types/game'
import type { AnnualEstimate, FinancialPolicies } from '@/types/finance'
import {
  LEAGUE_EXPENSE_CATEGORIES,
  LEAGUE_REVENUE_CATEGORIES,
  type LeagueFinances,
  type LeagueLedger,
  type LeagueProjection,
} from '@/types/league'
import { eraOverhead, nationalAudience, nominal, spendingFactor, wageFactor } from '../economy'
import { estimateYear, marketingStrength, spendingMultiplier } from '../estimators'
import { leaguePopularity } from '../../world/popularity'
import { lines, remainingFraction, seasonPlayed, toDate } from '../ledger'
import { numberRule } from '../../rules/rules'
import { activeLeagueAgreements, leagueAppeal } from './media'
import { allocate, settlementShares } from './shares'
import { projectConsolidated, shareOf } from '../../labor/consolidated'

// Full-year league estimates. STUBS throughout: each stands in for a later system (League
// Rules for officiating and season structure, a commercial model for sponsorship).

export const zeroLeagueRevenue = () => ({ media: 0, sponsorship: 0, contributions: 0, expansionFees: 0, other: 0 })
export const zeroLeagueExpenses = () => ({ marketing: 0, education: 0, officiating: 0, administration: 0, pensions: 0, expansionIncentives: 0, other: 0 })


/** Officials per game, weighted by what full-time officials cost (Gameplay Baselines §11.4). */
function officialsCost(s: GameState): number {
  return competitionRules(s).officialsPerGame
}

export function leagueMarketing(s: GameState, lf: LeagueFinances, spending = lf.marketing) {
  const teams = s.franchises.length
  const perTeam = nominal(s, s.clock.leagueYear, LEAGUE_BASE.marketingPerTeam * nationalAudience(s), spendingFactor(s, 100))
  const recommended = Math.round(perTeam * teams * (0.8 + 0.4 * leaguePopularity(s.world)))
  const multiplier = spendingMultiplier(spending)
  return { recommended, multiplier, annualCost: Math.round(recommended * multiplier), strength: marketingStrength(spending) }
}

/**
 * Football Education's annual cost: league-wide (independent of franchise count, audience and
 * revenue), on the shared spending curve, priced by inflation and prosperity. Effects deferred.
 */
export function leagueEducation(s: GameState, lf: LeagueFinances, spending = lf.footballEducation) {
  return Math.round(nominal(s, s.clock.leagueYear, LEAGUE_BASE.footballEducationMax * spendingCurve(spending), wageFactor(s)))
}

/** Every franchise's full-year estimate, one of them optionally at previewed policies. */
export function franchiseEstimates(s: GameState, override?: { teamId: string; policies: FinancialPolicies }): Record<string, AnnualEstimate> {
  const out: Record<string, AnnualEstimate> = {}
  for (const t of s.franchises) {
    const e = estimateYear(s, t.id, override?.teamId === t.id ? override.policies : undefined)
    if (e) out[t.id] = e
  }
  return out
}

/**
 * Player pensions (Jeff, Dec 30; League Finances, Pension expense): last year's payroll across the
 * league times PLAYER_PENSION_CONTRIBUTION. An expense of the league, never counted as salary. A
 * league with no completed year goes by this year's payroll.
 */
export function leaguePensions(s: GameState, lf: LeagueFinances, estimates: Record<string, AnnualEstimate>, percent = numberRule(s, 'PLAYER_PENSION_CONTRIBUTION', 0)): number {
  const payroll = lf.history.at(-1)?.playerSalaries ?? Object.values(estimates).reduce((t, e) => t + e.expenses.players, 0)
  return Math.round((payroll * percent) / 100)
}

/** The league's own full-year revenue and expenses. */
export function estimateLeagueYear(s: GameState, lf: LeagueFinances, estimates: Record<string, AnnualEstimate>): LeagueLedger {
  const teams = s.franchises.length
  const audience = nationalAudience(s)
  const spending = spendingFactor(s, 100)
  const games = (teams * regularSeasonGames(s)) / 2
  const contributions = Object.values(estimates).reduce((t, e) => t + e.contributions, 0)
  return {
    revenue: {
      media: activeLeagueAgreements(lf, s.clock.leagueYear).reduce((t, a) => t + a.annualAmount, 0),
      sponsorship: Math.round(nominal(s, s.clock.leagueYear, LEAGUE_BASE.sponsorshipPerTeam * audience, spending) * teams * leagueAppeal(s)),
      contributions,
      expansionFees: 0, // STUB: Expansion
      other: 0,
    },
    expenses: {
      marketing: leagueMarketing(s, lf).annualCost,
      education: leagueEducation(s, lf),
      officiating: Math.round(nominal(s, s.clock.leagueYear, LEAGUE_BASE.officiatingPerGame, wageFactor(s)) * games * officialsCost(s)),
      administration: Math.round(nominal(s, s.clock.leagueYear, LEAGUE_BASE.administrationPerTeam, wageFactor(s) * eraOverhead(s.clock.leagueYear)) * teams),
      pensions: leaguePensions(s, lf, estimates),
      expansionIncentives: 0, // STUB: Expansion
      other: 0,
    },
  }
}

/** Salaries against consolidated league-wide revenue (Labor Relations §7). */
export function laborMetrics(s: GameState, estimates: Record<string, AnnualEstimate>, league: LeagueLedger) {
  const c = projectConsolidated(s, estimates, league)
  return { playerSalaries: c.playerSalaries, consolidatedRevenue: c.revenue, playerRevenueShare: shareOf(c) }
}

/**
 * Where the league's year is heading, and what each franchise will get (or owe) at year end.
 * Pass `override` to preview one franchise at different policies.
 */
export function projectLeague(s: GameState, override?: { teamId: string; policies: FinancialPolicies }): LeagueProjection | null {
  const lf = s.leagueFinances
  if (!lf) return null
  const estimates = franchiseEstimates(s, override)
  const annual = estimateLeagueYear(s, lf, estimates)
  const fraction = remainingFraction(s, lf)
  const revenue = lines(LEAGUE_REVENUE_CATEGORIES, annual.revenue, lf.actual.revenue, lf.expected?.revenue, fraction)
  const expenses = lines(LEAGUE_EXPENSE_CATEGORIES, annual.expenses, lf.actual.expenses, lf.expected?.expenses, fraction)

  const totalRevenue = LEAGUE_REVENUE_CATEGORIES.reduce((t, k) => t + revenue[k].projected, 0)
  const totalExpenses = LEAGUE_EXPENSE_CATEGORIES.reduce((t, k) => t + expenses[k].projected, 0)
  const remaining =
    LEAGUE_REVENUE_CATEGORIES.reduce((t, k) => t + revenue[k].forecastRemaining, 0) -
    LEAGUE_EXPENSE_CATEGORIES.reduce((t, k) => t + expenses[k].forecastRemaining, 0)
  const settlement = lf.closed ? 0 : lf.cash + remaining

  const soFar = { revenue: toDate(revenue, seasonPlayed(s)), expenses: toDate(expenses, seasonPlayed(s)) }
  const revenueToDate = LEAGUE_REVENUE_CATEGORIES.reduce((t, k) => t + soFar.revenue[k].actualYtd, 0)
  const expensesToDate = LEAGUE_EXPENSE_CATEGORIES.reduce((t, k) => t + soFar.expenses[k].actualYtd, 0)

  return {
    ...soFar,
    toDate: { revenue: revenueToDate, expenses: expensesToDate, net: revenueToDate - expensesToDate },
    totals: { revenue: totalRevenue, expenses: totalExpenses, net: totalRevenue - totalExpenses },
    distributions: allocate(settlement, settlementShares(s, lf, settlement)),
    contributions: Object.fromEntries(Object.entries(estimates).map(([id, e]) => [id, e.contributions])),
    marketing: leagueMarketing(s, lf),
    education: { annualCost: leagueEducation(s, lf), revenueShare: totalRevenue > 0 ? leagueEducation(s, lf) / totalRevenue : 0 },
    labor: laborMetrics(s, estimates, annual),
  }
}
