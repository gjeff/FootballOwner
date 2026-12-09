import type { CompetitionRules } from '@/engine/rules/competition'
import type { SeasonShape } from '@/types/calendar'

/**
 * How many Game Weeks the year needs. STAND-IN for Schedule Generation, which will count
 * weeks from the real schedule (odd team counts, extra scheduling byes). For now one game a
 * week: weeks = games + configured byes, and a single-elimination bracket needs
 * ceil(log2(qualifiers)) rounds, the last being the championship game.
 */
export function seasonShape(rules: CompetitionRules): SeasonShape {
  const rounds =
    rules.championshipFormat === 'playoffTournament' ? Math.ceil(Math.log2(Math.max(2, rules.playoffTeams))) : 0
  return {
    draftEnabled: rules.draftEnabled,
    preseasonWeeks: rules.preseasonGames,
    regularSeasonWeeks: rules.regularSeasonGames + rules.byeWeeks,
    playoffWeeks: Math.max(0, rounds - 1),
    championshipGame: rules.championshipFormat !== 'none',
  }
}
