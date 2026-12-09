import { EXPECTED_SHARE, LABOR_RELATIONS } from '@/data/labor'
import type { GameState } from '@/types/game'
import type { LaborState } from '@/types/league'
import { laborHistory, pooled } from './consolidated'
import { averageHappiness } from './happiness'
import { marketContext, salaryRatio } from './market'
import { lostTrustPenalty, ruleConditions } from './conditions'

// League Labor Relations (§6) and Expected Compensation Share (§8).

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places

/**
 * One year's evolution of what players think is fair, from completed results only:
 * profitability pushes it, the pay players actually got pulls it (fast up, slow down),
 * leverage nudges it up, and upward moves fade near the ceiling. Unchanged with no history.
 */
export function evolveExpectedShare(s: GameState, labor: LaborState): number {
  const E = EXPECTED_SHARE
  const { share, margin } = pooled(laborHistory(s, E.window))
  if (share === null || margin === null) return labor.expectedShare
  const current = labor.expectedShare
  let delta =
    E.profitSensitivity * clamp(margin - E.normalMargin, -E.marginLimit, E.marginLimit) +
    (share > current ? E.catchUp : E.acceptance) * (share - current) +
    (E.bargainingDrift * labor.bargainingPower) / 100
  if (delta > 0) delta *= Math.max(0, 1 - current / E.ceiling)
  delta = clamp(delta, -E.maxChangePerYear, E.maxChangePerYear)
  return round(clamp(current + delta, E.floor, E.ceiling), 4)
}

/** Recent pay against expectations; 1 = exactly what players think is fair. 1 with no history. */
export function compensationRatio(s: GameState): number {
  const labor = s.leagueFinances?.labor
  const { share } = pooled(laborHistory(s, LABOR_RELATIONS.window))
  if (!labor || share === null || labor.expectedShare <= 0) return 1
  return share / labor.expectedShare
}

export interface TargetBreakdown {
  compensation: number
  happiness: number
  conditions: number
  target: number
}

/** Where Labor Relations is heading under current conditions. Calculated, never stored. */
export function targetRelations(s: GameState): TargetBreakdown {
  const L = LABOR_RELATIONS
  const compensation = clamp(L.contentScore + L.pointsPerRatio * (compensationRatio(s) - 1), 0, 100)
  const happiness = averageHappiness(s.players)
  // Employment rights, pay rules and safety from the rulebook (§6.5); neutral under the 1890 rules.
  const conditions = clamp(L.neutralConditions + ruleConditions(s), 0, 100)
  const trust = s.leagueFinances ? lostTrustPenalty(s.leagueFinances.labor) : 0
  const target = clamp(L.weights.compensation * compensation + L.weights.happiness * happiness + L.weights.conditions * conditions - trust, 0, 100)
  return { compensation, happiness, conditions, target: round(target, 1) }
}

/** Gradual: the gap between current and target is the league's memory of how players were treated. */
export const stepRelations = (current: number, target: number) => round(current + (target - current) * LABOR_RELATIONS.adjustment, 1)

export type LaborConcern = 'payBelowExpectations' | 'payBehindProfits' | 'salariesBehindMarket' | 'playerDissatisfaction'

/** The main reasons players are unhappy, worst first, for the League Finances screen (§28.7). */
export function laborConcerns(s: GameState): LaborConcern[] {
  const out: LaborConcern[] = []
  const ratio = compensationRatio(s)
  const { margin } = pooled(laborHistory(s, EXPECTED_SHARE.window))
  if (ratio < 0.9) out.push('payBelowExpectations')
  if (margin !== null && margin > EXPECTED_SHARE.normalMargin + 0.05 && ratio < 1) out.push('payBehindProfits')

  const ctx = marketContext(s)
  const ratios = s.players.map((p) => salaryRatio(s, p, ctx)).filter((r) => r !== null)
  if (ratios.length && ratios.reduce((t, r) => t + r, 0) / ratios.length < 0.9) out.push('salariesBehindMarket')
  if (averageHappiness(s.players) < 40) out.push('playerDissatisfaction')
  return out
}
