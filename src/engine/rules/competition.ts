import type { RulesView } from './rules'
import { hasRule, numberRule, optionRule } from './rules'

// The competition rules in force (Schedule & Championship, Officiating), read from the enacted
// rules. Rules change only as the New Year phase ends, so these hold for the whole season.

export type ChampionshipFormat = 'none' | 'championshipGame' | 'playoffTournament'

export interface CompetitionRules {
  regularSeasonGames: number // REGULAR_SEASON_GAMES, 2-50
  preseasonGames: number // PRESEASON_GAMES, 0-10
  byeWeeks: number // BYE_WEEKS, 0-5
  championshipFormat: ChampionshipFormat // CHAMPIONSHIP_FORMAT
  playoffTeams: number // PLAYOFF_TEAMS, used only by a playoff tournament
  draftEnabled: boolean // DRAFT_FORMAT != None
  officialsPerGame: number // OFFICIAL_COUNT (League Finances officiating expense)
}

const FORMATS: Record<string, ChampionshipFormat> = {
  'No Championship Game': 'none',
  'Championship Game': 'championshipGame',
  'Playoff Tournament': 'playoffTournament',
}

export function competitionRules(s: RulesView): CompetitionRules {
  return {
    regularSeasonGames: numberRule(s, 'REGULAR_SEASON_GAMES', 6),
    preseasonGames: numberRule(s, 'PRESEASON_GAMES', 0),
    byeWeeks: numberRule(s, 'BYE_WEEKS', 0),
    championshipFormat: FORMATS[optionRule(s, 'CHAMPIONSHIP_FORMAT', 'No Championship Game')] ?? 'none',
    playoffTeams: numberRule(s, 'PLAYOFF_TEAMS', 4),
    draftEnabled: hasRule(s, 'DRAFT_FORMAT'),
    officialsPerGame: numberRule(s, 'OFFICIAL_COUNT', 1),
  }
}

/** Regular-season games per team this League Year. */
export const regularSeasonGames = (s: RulesView) => numberRule(s, 'REGULAR_SEASON_GAMES', 6)
