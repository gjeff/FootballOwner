import type { GameState, Phase } from '@/types/game'

// Which game the game screen opens on after a Game Week (Jeff, Dec 14): the owner's, else, in
// the postseason, the first game of the round so it can still be watched.

const POSTSEASON: Phase[] = ['Playoffs', 'Championship']

/** The latest Game Week's game to show: the owner's, or in the postseason the round's first. */
export function gameToShow(s: GameState, postseasonOnly = true): string | null {
  const week = s.season?.year === s.clock.leagueYear ? s.season.lastWeek : null
  if (!week?.results.length) return null
  const own = week.results.find((r) => r.homeId === s.userFranchiseId || r.awayId === s.userFranchiseId)
  if (own) return own.gameId
  const phase = s.season?.games.find((g) => g.id === week.results[0]!.gameId)?.phase
  return !postseasonOnly || (phase && POSTSEASON.includes(phase)) ? week.results[0]!.gameId : null
}

/** Phases whose menu plays the next Game Week instead of moving to the next phase. */
export const WEEKLY_PHASES: Phase[] = ['RegularSeason', 'Playoffs', 'Championship']
