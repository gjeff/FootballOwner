import type { GameState } from '@/types/game'
import type { DistributionMethod, LeagueFinances } from '@/types/league'
import { sum } from '../projection'

/** The DISTRIBUTION_METHOD rule's options as the books know them. */
export const METHODS: Record<string, DistributionMethod> = {
  Equal: 'equal',
  Revenue: 'revenue',
  Wins: 'wins',
  // The least valuable teams get the most, like Financial Assistance (Jeff, Dec 30; it was the reverse).
  Value: 'inverseValue',
  // Both use separate weights for a surplus and a loss (settlementShares). PROVISIONAL: the design's bounded
  // formula is still to calibrate, so the weights are plain revenue and its inverse.
  'Financial Assistance': 'inverseRevenue',
}

/** Wins last season; ties count half. Null before a team's first season. */
function lastWins(s: GameState, teamId: string): number | null {
  const r = s.franchises.find((t) => t.id === teamId)?.seasons.at(-1)
  return r ? r.wins + 0.5 * r.ties : null
}

/** A franchise's weight for a method from last year's record. Null when there's no history. */
function rawWeight(s: GameState, teamId: string, method: DistributionMethod): number | null {
  if (method === 'wins') return lastWins(s, teamId)
  if (method === 'inverseWins') {
    const w = lastWins(s, teamId)
    return w === null ? null : 1 / (1 + w)
  }
  const last = s.finances[teamId]?.history.at(-1)
  if (!last) return null
  // Operating revenue: league money is a result of the distribution, not an input to it.
  const revenue = sum(last.revenue) - last.revenue.league
  switch (method) {
    case 'revenue':
      return Math.max(0, revenue)
    case 'inverseRevenue':
      return revenue > 0 ? 1 / revenue : null
    case 'value':
      return Math.max(0, last.franchiseValue)
    case 'inverseValue':
      return last.franchiseValue > 0 ? 1 / last.franchiseValue : null
    case 'equal':
      return 1
  }
}

/**
 * Each franchise's fixed share of the year-end result, totalling 1.
 * New franchises get the average weight of the others. If the method can't produce usable
 * weights (first year, no results, all zero), everyone shares equally.
 */
export function computeShares(s: GameState, method: DistributionMethod): Record<string, number> {
  const ids = s.franchises.map((t) => t.id)
  const equal = Object.fromEntries(ids.map((id) => [id, 1 / ids.length]))
  if (!ids.length || method === 'equal') return equal

  const raw = ids.map((id) => [id, rawWeight(s, id, method)] as const)
  const known = raw.filter(([, w]) => w !== null).map(([, w]) => w as number)
  if (!known.length) return equal
  const average = known.reduce((a, b) => a + b, 0) / known.length
  const weights = raw.map(([id, w]) => [id, w ?? average] as const)
  const total = weights.reduce((t, [, w]) => t + w, 0)
  if (!(total > 0)) return equal
  return Object.fromEntries(weights.map(([id, w]) => [id, w / total]))
}

/** The weights a method uses for a loss: the teams it helps least with a surplus (highest revenue or value) pay most. */
export const lossMethod = (method: DistributionMethod): DistributionMethod => (method === 'inverseRevenue' ? 'revenue' : method === 'inverseValue' ? 'value' : method)

/**
 * The shares a year-end result of this size is split by. Both sets are fixed for the year: they
 * come from last year's record, which doesn't change until this year's books are closed.
 */
export function settlementShares(s: GameState, lf: LeagueFinances, amount: number): Record<string, number> {
  const method = lossMethod(lf.distributionMethod)
  return amount < 0 && method !== lf.distributionMethod ? computeShares(s, method) : lf.shares
}

/** Split an amount by shares, putting rounding leftovers on the largest share so it totals exactly. */
export function allocate(amount: number, shares: Record<string, number>): Record<string, number> {
  const ids = Object.keys(shares)
  const out: Record<string, number> = {}
  let given = 0
  for (const id of ids) {
    out[id] = Math.round(amount * (shares[id] ?? 0))
    given += out[id]
  }
  const largest = ids.reduce<string | null>((best, id) => (best === null || (shares[id] ?? 0) > (shares[best] ?? 0) ? id : best), null)
  if (largest !== null) out[largest] = (out[largest] ?? 0) + (amount - given)
  return out
}
