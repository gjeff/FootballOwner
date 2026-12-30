import type { GameState } from '@/types/game'
import type { DistributionMethod } from '@/types/league'
import { sum } from '../projection'

/** The DISTRIBUTION_METHOD rule's options as the books know them. */
export const METHODS: Record<string, DistributionMethod> = {
  Equal: 'equal',
  Revenue: 'revenue',
  Wins: 'wins',
  Value: 'value',
  // STAND-IN: the catalog's Financial Assistance (separate surplus and deficit weights, bounded
  // formula still to calibrate) isn't built; the closest existing method stands in.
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
