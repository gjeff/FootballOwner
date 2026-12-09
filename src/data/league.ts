// Every number in this file is a tuning placeholder. Guesses, meant to be adjusted.

/** Real-terms baselines, in 2000 dollars at 2000 prosperity. */
export const LEAGUE_BASE = {
  sponsorshipPerTeam: 0.556,    // per 1,000 football fans nationally, at average appeal
  administrationPerTeam: 9_600, // office, schedule-making, records; times wages
  officiatingPerGame: 640,      // per official (OFFICIAL_COUNT); times wages
  marketingPerTeam: 0.417,      // a standard (50) budget, per 1,000 football fans nationally
  footballEducationMax: 10_000_000, // PROVISIONAL (approved): league-wide at setting 100; spending curve; inflation and prosperity
}

/** PROVISIONAL (approved): the Football Education setting a new league starts with. */
export const FOOTBALL_EDUCATION_DEFAULT = 0

