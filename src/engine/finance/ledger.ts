import { regularSeasonGames } from '@/engine/rules/competition'
import type { GameState } from '@/types/game'
import type { Amounts, CategoryLine } from '@/types/finance'

// Small helpers shared by franchise and league accounting.

export const sum = (a: Record<string, number>) => Object.values(a).reduce((t, v) => t + v, 0)

/** Share of the year's recurring revenue and expenses still to be recognized. */
export function remainingFraction(s: GameState, book: { closed: boolean; gamesProcessed: number }): number {
  const games = regularSeasonGames(s)
  if (book.closed || games <= 0) return 0
  return Math.max(0, 1 - book.gamesProcessed / games)
}

/**
 * How much of the regular season has been played, 0 to 1. The books are settled in one go at year
 * end; until then this says how much of a year's estimate has come in (Jeff, Dec 29: the league
 * showed $0 all season, and his own cash never moved). Display only: decisions and the year-end
 * settlement use the books themselves.
 */
export function seasonPlayed(s: GameState): number {
  if (s.season?.year !== s.clock.leagueYear) return 0
  const games = s.season.games.filter((g) => g.phase === 'RegularSeason')
  return games.length ? games.filter((g) => g.played).length / games.length : 0
}

/** The same lines with the part earned (or spent) so far counted as actual. The year's total stays put. */
export function toDate<K extends string>(book: Record<K, CategoryLine>, played: number): Record<K, CategoryLine> {
  return Object.fromEntries(Object.entries<CategoryLine>(book).map(([k, l]) => {
    const earned = Math.round(l.forecastRemaining * played)
    return [k, { ...l, actualYtd: l.actualYtd + earned, forecastRemaining: l.forecastRemaining - earned }]
  })) as Record<K, CategoryLine>
}

/** Expected / Actual YTD / Forecast Remaining / Projected for each category. */
export function lines<K extends string>(
  keys: readonly K[],
  annual: Amounts<K>,
  actual: Amounts<K>,
  expected: Amounts<K> | undefined,
  fraction: number,
): Record<K, CategoryLine> {
  const out = {} as Record<K, CategoryLine>
  for (const k of keys) {
    const forecastRemaining = Math.round(annual[k] * fraction)
    // A save from before a category existed has no amount for it.
    const done = actual[k] ?? 0
    out[k] = { expected: expected ? (expected[k] ?? 0) : null, actualYtd: done, forecastRemaining, projected: done + forecastRemaining }
  }
  return out
}
