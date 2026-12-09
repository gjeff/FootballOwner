// STAND-IN until rules state arrives (step 6): the competition rules a new league starts with,
// copied from the Master Rules Catalog (Draft 15) "1890 initial value" column. Once the
// catalog is loaded, these come from the enacted rules instead and this file goes away.

export type ChampionshipFormat = 'none' | 'championshipGame' | 'playoffTournament'

export interface CompetitionRules {
  regularSeasonGames: number // REGULAR_SEASON_GAMES, 2-50
  preseasonGames: number // PRESEASON_GAMES, 0-10
  byeWeeks: number // BYE_WEEKS, 0-5
  championshipFormat: ChampionshipFormat // CHAMPIONSHIP_FORMAT
  playoffTeams: number // PLAYOFF_TEAMS, used only by a playoff tournament
  draftEnabled: boolean // DRAFT_FORMAT != None
  officials: { perGame: number; fullTime: boolean } // officiating rules (League Finances expense)
}

export const INITIAL_COMPETITION: CompetitionRules = {
  regularSeasonGames: 6,
  preseasonGames: 0,
  byeWeeks: 0,
  championshipFormat: 'none', // champion from the standings
  playoffTeams: 4,
  draftEnabled: false,
  officials: { perGame: 1, fullTime: false },
}

/** The competition rules in force. STAND-IN: always the initial values until step 7. */
export const competitionRules = (): CompetitionRules => INITIAL_COMPETITION

/** Regular-season games per team this League Year. */
export const regularSeasonGames = () => competitionRules().regularSeasonGames
