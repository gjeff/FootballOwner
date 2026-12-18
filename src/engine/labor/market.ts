import { COMPARABLES } from '@/data/acquisition'
import { MARKET_VALUE, POSITION_PAY } from '@/data/labor'
import { optionRule } from '../rules/rules'
import type { GameState } from '@/types/game'
import type { SalaryReference } from '@/types/league'
import type { Player } from '@/types/people'
import { playerSalary, relativePlayerValue } from '../finance/estimators'
import { estimateLeagueYear, franchiseEstimates } from '../finance/league/projection'
import { projectConsolidated } from './consolidated'
import { leagueReferenceCapability } from '../league/universe/ratings'

// Individual salary expectations (Labor Relations §9). The league's financial strength sets the
// level; comparable pay only nudges it, so a league that underpays everyone can't make low pay
// look normal. Pay is each player's contract (Player Acquisition §3).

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
  /** What each position pays, relative to the others (1 everywhere in one-platoon football). */
  positionScale: Record<string, number>
}

/**
 * What each position pays relative to the others (Jeff, Dec 18): POSITION_PAY once football is
 * two-platoon, normalized so the league's roster template averages 1; 1 everywhere before that.
 */
export function positionPay(s: GameState): Record<string, number> {
  const roster = s.league.universe.roster as Record<string, number | undefined>
  if (optionRule(s, 'SUBSTITUTION_RULE', 'No Re-entry') !== 'Unlimited') return Object.fromEntries(Object.keys(roster).map((k) => [k, 1]))
  let weight = 0
  let total = 0
  for (const [pos, n] of Object.entries(roster)) {
    weight += n ?? 0
    total += (n ?? 0) * (POSITION_PAY[pos] ?? 1)
  }
  const norm = weight > 0 && total > 0 ? weight / total : 1
  return Object.fromEntries(Object.keys({ ...POSITION_PAY, ...roster }).map((k) => [k, (POSITION_PAY[k] ?? 1) * norm]))
}

/** Relative value for pay: his quality against the league's standard, by what his position pays. */
export const payValue = (p: Pick<Player, 'position' | 'attributes'>, ctx: Pick<MarketContext, 'reference' | 'positionScale'>) =>
  relativePlayerValue(p, ctx.reference) * (ctx.positionScale[p.position] ?? 1)

export function marketContext(s: GameState): MarketContext {
  const contracted = s.players.filter((p) => p.teamId)
  const reference = leagueReferenceCapability(s)
  const positionScale = positionPay(s)
  const meanValue = contracted.length ? contracted.reduce((t, p) => t + payValue(p, { reference, positionScale }), 0) / contracted.length : 1
  const policies = s.franchises.map((t) => s.finances[t.id]?.policies.playerCompensation).filter((v) => v !== undefined)
  const averageCompensation = policies.length ? policies.reduce((t, v) => t + v, 0) / policies.length : 50
  return { referenceSalary: s.leagueFinances?.labor.salaryReference?.averageSalary ?? 0, reference, meanValue: meanValue || 1, averageCompensation, positionScale }
}

/** Financially derived value: his normalized slice of the Expected League Salary Pool (§9.6). */
export const referenceMarketValue = (p: Player, ctx: MarketContext) => (ctx.referenceSalary * payValue(p, ctx)) / ctx.meanValue

/** Per players array and league reference (a market run may price with an earlier context). */
const comparableRates = new WeakMap<readonly Player[], Map<number, number | null>>()
/**
 * What recent contracts paid per unit of relative value (§9.7): the median salary ÷ relative
 * value of contracts signed in the last COMPARABLES.years League Years. Null with too few.
 */
function comparableRate(s: GameState, ctx: MarketContext): number | null {
  const byReference = comparableRates.get(s.players) ?? new Map<number, number | null>()
  comparableRates.set(s.players, byReference)
  const cached = byReference.get(ctx.reference)
  if (cached !== undefined) return cached
  const since = s.clock.leagueYear - COMPARABLES.years + 1
  const rates = s.players
    .filter((p) => p.teamId && p.contract && p.contract.startYear >= since && p.contract.endYear >= s.clock.leagueYear)
    .map((p) => p.contract!.salary / Math.max(0.05, payValue(p, ctx)))
    .sort((a, b) => a - b)
  const rate = rates.length >= COMPARABLES.minimum ? rates[Math.floor(rates.length / 2)]! : null
  byReference.set(ctx.reference, rate)
  return rate
}

/**
 * What players like him have recently signed for (§9.7). Before enough contracts exist (a new
 * league), the typical pay level stands in.
 */
export function comparableMarketValue(s: GameState, p: Player, ctx: MarketContext): number {
  const rate = comparableRate(s, ctx)
  return rate === null ? playerSalary(s, p, ctx.averageCompensation) * (ctx.positionScale[p.position] ?? 1) : rate * payValue(p, ctx)
}

/** What he believes he's worth (§9.8). Bargaining Power doesn't lower it; it limits what he gets. */
export function perceivedMarketValue(s: GameState, p: Player, ctx: MarketContext): number {
  return MARKET_VALUE.referenceWeight * referenceMarketValue(p, ctx) + MARKET_VALUE.comparableWeight * comparableMarketValue(s, p, ctx)
}

/** This year's pay from his franchise: his contract. Null for a player without one. */
export function currentSalary(s: GameState, p: Player): number | null {
  if (!p.teamId) return null
  const c = p.contract
  if (c && c.startYear <= s.clock.leagueYear && s.clock.leagueYear <= c.endYear) return c.salary
  // An expired contract waiting on Free Agency: what he'd earn at his franchise's pay level.
  const fin = s.finances[p.teamId]
  return fin ? playerSalary(s, p, fin.policies.playerCompensation) * (positionPay(s)[p.position] ?? 1) : null
}

/** Pay against perceived value; 1 = paid what he thinks he's worth. */
export function salaryRatio(s: GameState, p: Player, ctx: MarketContext): number | null {
  const salary = currentSalary(s, p)
  const value = perceivedMarketValue(s, p, ctx)
  return salary === null || value <= 0 ? null : salary / value
}