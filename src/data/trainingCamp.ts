import type { CampFocus } from '@/types/camp'

// Training Camp tuning (Jeff, Dec 30). PROVISIONAL.
//
// Camp doesn't add development on top of the year's. Part of an ordinary year's growth happens
// here instead of at the end of the year, so with every club running an average camp the league
// develops exactly as much as before. What a club decides moves the work around: to one side of
// the ball, to one group of players, or into a harder and more dangerous camp.

export const CAMP = {
  /** Share of a growing player's ordinary year of growth that comes in camp. */
  growthShare: 0.3,
  /**
   * Points a player past his growing years sharpens in an average camp, and loses again by the end
   * of the year. It's what makes working the starters worth it: a little better, this season.
   */
  tuneUp: { physical: 0, technical: 0.6, mental: 0.6 },
  /** Player to player luck in what camp gives (standard deviation around 1). */
  luck: 0.8,
  /** The least any side or group gets, as a share of an even split: never nothing (Jeff). */
  sideFloor: 0.4,
  focusFloor: 0.3,
  /** The even split the shares are measured against. */
  evenSide: { offense: 0.45, defense: 0.45, specialTeams: 0.1 },
  evenFocus: { starters: 40, backups: 25, young: 35 } as Record<CampFocus, number>,
  /** Special Teams' factor never goes past this, however high its share. */
  specialMax: 2,
  /** How much more (100) or less (0) than an ordinary 50 a camp teaches: enough that a hard one is worth its injuries to some. */
  difficultyGrowth: 0.7,
  /** This many points of difficulty double the injuries. */
  difficultyDoubling: 30,
  /** Practice sessions in an ordinary camp, for the practice injury rate. */
  sessions: 12,
  /** Days of camp an injury can happen on. */
  days: 35,
  /** With no full contact at all, this share of what camp teaches is lost. */
  noContactLoss: 0.15,
  /** Players in their first seasons count as young. */
  youngSeasons: 3,
} as const

/** Default focus from Win Now (0) to Future (100): the share at each end. */
export const CAMP_FOCUS_DEFAULT: Record<CampFocus, [winNow: number, future: number]> = {
  starters: [60, 20],
  backups: [25, 25],
  young: [15, 55],
}

/** The other clubs: how far they stray from their own defaults, and what their coaches do to the difficulty. */
export const CAMP_AI = { offenseSd: 6, focusSd: 6, difficultySd: 10, perDiscipline: 0.4, perDevelopment: 0.2, difficulty: [10, 90] as [number, number] }

export const CAMP_REVIEW = { ownShine: 3, ownStruggle: 1, ownInjuries: 4, leagueShine: 4, leagueInjuries: 3 }
