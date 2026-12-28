// Team players of the game (Jeff, Dec 28). Every number is PROVISIONAL.

/** What a game's work is worth, in points, to compare players at different jobs. */
export const GAME_SCORE = {
  offense: { passYds: 0.05, passTd: 4.5, passInt: -2.5, sacksTaken: -0.2, rushYds: 0.1, rushTd: 5.5, recYds: 0.085, recTd: 5, rec: 0.2, fumblesLost: -3 },
  defense: { tackles: 0.7, tfl: 1, sacks: 3.5, int: 5.5, passesDefended: 1.2, forcedFumbles: 2.5, fumbleRec: 2.5, intTd: 6, fumbleRecTd: 6, safeties: 5 },
  /** Kicks and returns count toward the overall choice only. */
  special: { fgm: 2.5, fgMissed: -1, returnYds: 0.04, krTd: 7, prTd: 7, kicksBlocked: 4 },
}

/** Defense against offense when the overall player is chosen, so a big day on defense wins now and then. */
export const OVERALL_DEFENSE = 1.05

/** Fame for being named. Falls off toward the ceiling; a losing team's player gets a share. Nothing in the preseason. */
export const PLAYER_OF_GAME_FAME = { overall: 1.5, unit: 0.5, ceiling: 90, losingShare: 0.5 }

/** Playing several weeks at once: this share of a season's games, or half when the season is short. */
export const PLAY_WEEKS = { share: 0.25, shortSeasonShare: 0.5, shortSeasonGames: 12 }
