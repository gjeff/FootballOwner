import type { GameState } from '@/types/game'
import { sum } from '../projection'
import { franchiseEstimates, leaguePensions, projectLeague } from './projection'
import { computeShares, lossMethod, METHODS } from './shares'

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
  const estimates = franchiseEstimates(s)
  const lf = s.leagueFinances
  const own = Object.entries(estimates).map(([id, e]) => [id, sum(e.revenue) - e.revenue.league] as const)
  const mine = own.find(([id]) => id === teamId)?.[1] ?? 0
  const all = own.reduce((t, [, v]) => t + v, 0)
  const net = projectLeague(s)?.totals.net ?? 0
  // The league's result before any sharing: the rest moves with the percentage.
  const other = net - all * (s.leagueFinances?.revenueSharing ?? 0)
  const shares = new Map(Object.entries(METHODS).map(([option, m]) => [option, { gain: computeShares(s, m)[teamId] ?? 0, loss: computeShares(s, lossMethod(m))[teamId] ?? 0 }]))
  const result = (percent: number) => other + (all * percent) / 100
  const shareOf = (option: string, percent: number) => shares.get(option)?.[result(percent) < 0 ? 'loss' : 'gain'] ?? 0
  return {
    sharing: (percent: number, option: string): SharingPreview => ({ pays: (mine * percent) / 100, back: ((all * percent) / 100) * shareOf(option, percent) }),
    methods: (percent: number): MethodPreview[] => [...shares.keys()].map((option) => ({ option, share: shareOf(option, percent), amount: result(percent) * shareOf(option, percent) })),
    /** What the league would pay in pensions at a percentage, and this team's part of it. */
    pension: (percent: number, option: string, sharing: number) => {
      const total = lf ? leaguePensions(s, lf, estimates, percent) : 0
      return { total, mine: total * shareOf(option, sharing) }
    },
  }
}
