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
    out[k] = { expected: expected ? expected[k] : null, actualYtd: actual[k], forecastRemaining, projected: actual[k] + forecastRemaining }
  }
  return out
}
