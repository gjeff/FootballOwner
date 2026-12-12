import type { GameState } from '@/types/game'
import type { SeasonState } from '@/types/season'
import type { StatLine } from '@/engine/sim/types'

// ---- Which season is "latest" ----

export const regularPlayed = (season: SeasonState | null | undefined) => !!season?.games.some((g) => g.phase === 'RegularSeason' && g.played)

/**
 * The season whose stats to show (Jeff, Dec 12): this year's once a regular-season game has been
 * played; otherwise the last completed season (so the Start of League Year still shows last
 * year). Null in the league's first year before any game.
 */
export function latestStatsYear(s: GameState): number | null {
  if (regularPlayed(s.season)) return s.season!.year
  if (regularPlayed(s.lastSeason)) return s.lastSeason!.year
  const closed = s.stats.league.at(-1)?.year
  return closed ?? null
}

/** A player's regular-season and playoff lines for one year, wherever that year is kept. */
export function seasonLine(s: GameState, playerId: string, year: number): { teamId: string; regular: StatLine; post: StatLine } | null {
  for (const season of [s.season, s.lastSeason]) {
    if (season?.year !== year) continue
    const line = season.players[playerId]
    return line ? { teamId: line.teamId, regular: line.regular, post: line.post } : null
  }
  return s.stats.players[playerId]?.find((r) => r.year === year) ?? null
}
