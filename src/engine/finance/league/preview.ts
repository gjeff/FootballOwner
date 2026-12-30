import type { GameState } from '@/types/game'
import { sum } from '../projection'
import { franchiseEstimates, projectLeague } from './projection'
import { computeShares, METHODS } from './shares'

// What the league money rules would mean for one franchise, in this year's dollars (Jeff, Dec 29:
// the rules never said how revenue sharing works). For League Rules' About text; changes nothing.

export interface SharingPreview {
  /** What he'd pay in, and what he'd get back out of that shared money. */
  pays: number
  back: number
}
export interface MethodPreview {
  option: string
  /** His part of whatever the league has left, 0 to 1, and what it comes to this year. */
  share: number
  amount: number
}

/** The year's estimates once, for any number of previews. */
export function leagueMoney(s: GameState, teamId: string) {
  const own = Object.entries(franchiseEstimates(s)).map(([id, e]) => [id, sum(e.revenue) - e.revenue.league] as const)
  const mine = own.find(([id]) => id === teamId)?.[1] ?? 0
  const all = own.reduce((t, [, v]) => t + v, 0)
  const net = projectLeague(s)?.totals.net ?? 0
  // The league's result before any sharing: the rest moves with the percentage.
  const other = net - all * (s.leagueFinances?.revenueSharing ?? 0)
  const shares = new Map(Object.entries(METHODS).map(([option, m]) => [option, computeShares(s, m)[teamId] ?? 0]))
  return {
    sharing: (percent: number, option: string): SharingPreview => ({ pays: (mine * percent) / 100, back: ((all * percent) / 100) * (shares.get(option) ?? 0) }),
    methods: (percent: number): MethodPreview[] => [...shares].map(([option, share]) => ({ option, share, amount: (other + (all * percent) / 100) * share })),
  }
}
