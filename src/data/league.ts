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

/**
 * PROVISIONAL (Into the Future §2.1, Jeff Dec 12): choosing which metros get a team in a takeover
 * league. Score = metro league fans × this ^ (franchises already in the metro's market). Lower
 * spreads teams across more markets; 1 is pure population.
 */
export const MARKET_SHARING_FACTOR = 0.5

/**
 * Start New League in an era whose real league already existed (Jeff, Dec 14): the share of that
 * league's popularity the new one starts with, by difficulty. Franchise fan bases follow.
 */
export const NEW_LEAGUE_POPULARITY: Record<string, number> = { easy: 1, normal: 0.7, hard: 0.3, custom: 0.7 }
