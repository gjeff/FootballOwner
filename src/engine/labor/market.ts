import { MARKET_VALUE } from '@/data/labor'
import type { GameState } from '@/types/game'
import type { SalaryReference } from '@/types/league'
import type { Player } from '@/types/people'
import { playerSalary, relativePlayerValue } from '../finance/estimators'
import { estimateLeagueYear, franchiseEstimates } from '../finance/league/projection'
import { projectConsolidated } from './consolidated'
import { leagueReferenceCapability } from '../league/universe/ratings'

// Individual salary expectations (Labor Relations §9). The league's financial strength sets the
// level; comparable pay only nudges it, so a league that underpays everyone can't make low pay
// look normal. Salaries themselves stay the Franchise Finances stub until Player Contracts.

/** Normal compensated roster spots across the league, from franchises and roster rules (§9.3). */
export function compensatedPlayers(s: GameState): number {
  const perTeam = Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0)
  return s.franchises.length * perTeam
}

/** The year's baseline: projected consolidated revenue × Expected Compensation Share / spots. */
export function computeSalaryReference(s: GameState, expectedShare: number): SalaryReference | null {
  const lf = s.leagueFinances
  if (!lf) return null
  const estimates = franchiseEstimates(s)
  const projectedRevenue = Math.round(projectConsolidated(s, estimates, estimateLeagueYear(s, lf, estimates)).revenue)
  const spots = compensatedPlayers(s)
  return {
    year: s.clock.leagueYear,
    projectedRevenue,
    expectedShare,
    compensatedPlayers: spots,
    averageSalary: spots > 0 ? Math.round((projectedRevenue * expectedShare) / spots) : 0,
  }
}

/** What every valuation this year shares. Build it once, then value as many players as needed. */
export interface MarketContext {
  referenceSalary: number
  /** The league's average contracted overall, which relative values are measured against. */
  reference: number
  /** Mean relative value of the representative (contracted) population, for normalizing. */
  meanValue: number
  /** League-average compensation philosophy, for what comparable players are paid. */
  averageCompensation: number
}

export function marketContext(s: GameState): MarketContext {
  const contracted = s.players.filter((p) => p.teamId)
  const reference = leagueReferenceCapability(s)
  const meanValue = contracted.length ? contracted.reduce((t, p) => t + relativePlayerValue(p, reference), 0) / contracted.length : 1
  const policies = s.franchises.map((t) => s.finances[t.id]?.policies.playerCompensation).filter((v) => v !== undefined)
  const averageCompensation = policies.length ? policies.reduce((t, v) => t + v, 0) / policies.length : 50
  return { referenceSalary: s.leagueFinances?.labor.salaryReference?.averageSalary ?? 0, reference, meanValue: meanValue || 1, averageCompensation }
}

/** Financially derived value: his normalized slice of the Expected League Salary Pool (§9.6). */
export const referenceMarketValue = (p: Player, ctx: MarketContext) => (ctx.referenceSalary * relativePlayerValue(p, ctx.reference)) / ctx.meanValue

/** STUB until contracts exist: what a player like him earns at the league's typical pay level. */
export const comparableMarketValue = (s: GameState, p: Player, ctx: MarketContext) => playerSalary(s, p, ctx.averageCompensation)

/** What he believes he's worth (§9.8). Bargaining Power doesn't lower it; it limits what he gets. */
export function perceivedMarketValue(s: GameState, p: Player, ctx: MarketContext): number {
  return MARKET_VALUE.referenceWeight * referenceMarketValue(p, ctx) + MARKET_VALUE.comparableWeight * comparableMarketValue(s, p, ctx)
}

/** This year's pay from his franchise. Null for a player without one. */
export function currentSalary(s: GameState, p: Player): number | null {
  const fin = p.teamId ? s.finances[p.teamId] : undefined
  return fin ? playerSalary(s, p, fin.policies.playerCompensation) : null
}

/** Pay against perceived value; 1 = paid what he thinks he's worth. */
export function salaryRatio(s: GameState, p: Player, ctx: MarketContext): number | null {
  const salary = currentSalary(s, p)
  const value = perceivedMarketValue(s, p, ctx)
  return salary === null || value <= 0 ? null : salary / value
}
