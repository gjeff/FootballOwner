// Annual workflow milestones (Overall Design, Draft 11 "Annual workflow"). Month-day only; the
// year comes from the League Year. Jan/Feb dates fall in the next calendar year.

/** Fixed offseason phase starts, in the League Year's own calendar year. */
export const OFFSEASON_STARTS = {
  StartOfLeagueYear: '03-01',
  FreeAgency: '03-15',
  Draft: '04-15', // skipped while the draft is disabled
  OffseasonWorkouts: '05-15',
  TrainingCamp: '07-01',
} as const

/**
 * Phases with nothing for the owner to see yet: advancing passes straight through them (Jeff, Dec
 * 28), though their background work and news still happen. Take a phase out once it has a screen.
 */
export const UNBUILT_PHASES: readonly string[] = ['OffseasonWorkouts', 'TrainingCamp']

/** Season bounds. Game Weeks are placed inside these by engine/calendar/plan.ts. */
export const SEASON_BOUNDS = {
  earliestPreseason: '07-02',
  earliestRegularSeason: '08-01',
  preferredRegularSeason: '09-01',
  /** Next calendar year. */
  latestRegularSeasonEnd: '01-31',
  /** Next calendar year. */
  latestChampionship: '02-27',
  /** Next calendar year: awards, retirement, year-end close. */
  endOfLeagueYear: '02-28',
} as const

/** Preferred spacing between Game Weeks. Compressed only when the season can't fit otherwise. */
export const PREFERRED_WEEK_DAYS = 7
