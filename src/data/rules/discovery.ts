// PROVISIONAL: conditional rule discoveries (Events and Innovations Catalog Draft 4, Discovery
// Conditions sheet). The catalog fixes the influences, earliest years, prerequisites and when
// each is evaluated; the probabilities are still to be calibrated. Every number here is a
// placeholder, kept in one place for tuning.
//
// Each year at its evaluation point, an undiscovered event whose earliest year has come and
// whose prerequisite events have happened is discovered with chance
//   min(cap, base + Σ weight × pressure)        (or the largest single path, for 'paths')
// Pressures are 0-1 readings of the league (engine/rules/discovery.ts). Influences the game
// can't measure yet (injuries, fatigue, travel, onside recovery, trades, unionization) are
// left out; a small base stands in where the catalog marks the discovery conditional.

export type Pressure =
  | 'standingsImbalance' // spread of the last three seasons' winning percentages
  | 'leagueSize' // franchises beyond six
  | 'financialDistress' // share of franchises that lost money last year
  | 'compensationPressure' // players' share of consolidated revenue above half
  | 'externalPrecedent' // other sports have it (from 1983, the catalog's precedent path)
  | 'salarySpread' // highest player salary against the median
  | 'revenueSpread' // highest franchise revenue against the median
  | 'sustainedLosses' // share of franchises that lost money two years running
  | 'poorCredit' // share of franchises rated CCC or worse
  | 'laborDissatisfaction' // labor relations below 50
  | 'lowPay' // average player salary below national average earnings
  | 'prosperity' // economic growth
  | 'seasonLength' // regular-season games beyond eight
  | 'safetyConcern' // a football safety concern is in the news
  | 'tiedLeaders' // the season's top two finished level (or within a game)
  | 'deservingExcluded' // third place within a game of second
  | 'divisions' // the league is split into divisions or conferences

export interface DiscoveryCondition {
  event: string
  earliestYear: number
  /** Events that must have happened first (hard prerequisites). */
  requires: string[]
  when: 'StartOfLeagueYear' | 'EndOfLeagueYear'
  base: number
  weights: Partial<Record<Pressure, number>>
  /** 'sum' adds the weighted pressures; 'paths' takes the strongest one (alternative paths). */
  combine: 'sum' | 'paths'
  cap: number
}

export const DISCOVERY_CONDITIONS: DiscoveryCondition[] = [
  { event: 'DRAFT', earliestYear: 1900, requires: [], when: 'StartOfLeagueYear', base: 0.01, weights: { standingsImbalance: 0.1, leagueSize: 0.03 }, combine: 'sum', cap: 0.15 },
  {
    event: 'SALARY_CAP', earliestYear: 1929, requires: [], when: 'StartOfLeagueYear', base: 0,
    weights: { financialDistress: 0.08, compensationPressure: 0.08, externalPrecedent: 0.12 }, combine: 'paths', cap: 0.15,
  },
  { event: 'SALARY_MAX', earliestYear: 1890, requires: [], when: 'StartOfLeagueYear', base: 0, weights: { salarySpread: 0.06, financialDistress: 0.04 }, combine: 'sum', cap: 0.1 },
  // Needs players to have organized first (the UNIONIZATION league event).
  { event: 'SALARY_FLOOR', earliestYear: 1890, requires: ['UNIONIZATION'], when: 'StartOfLeagueYear', base: 0.01, weights: { laborDissatisfaction: 0.05 }, combine: 'sum', cap: 0.1 },
  {
    event: 'REVENUE_SHARE', earliestYear: 1890, requires: [], when: 'StartOfLeagueYear', base: 0.01,
    weights: { revenueSpread: 0.06, sustainedLosses: 0.06, poorCredit: 0.04 }, combine: 'sum', cap: 0.15,
  },
  { event: 'CHAMPIONSHIP', earliestYear: 1890, requires: [], when: 'EndOfLeagueYear', base: 0, weights: { tiedLeaders: 0.25 }, combine: 'sum', cap: 0.25 },
  {
    event: 'PLAYOFF_TOURNAMENT_DISCOVERY', earliestYear: 1890, requires: ['CHAMPIONSHIP'], when: 'EndOfLeagueYear', base: 0,
    weights: { deservingExcluded: 0.15, leagueSize: 0.05, divisions: 0.05 }, combine: 'sum', cap: 0.2,
  },
  { event: 'BYE_WEEKS', earliestYear: 1890, requires: [], when: 'StartOfLeagueYear', base: 0, weights: { seasonLength: 0.06 }, combine: 'sum', cap: 0.08 },
  { event: 'KICKOFF_NO_KICK', earliestYear: 1990, requires: [], when: 'StartOfLeagueYear', base: 0.01, weights: { safetyConcern: 0.05 }, combine: 'sum', cap: 0.06 },
  { event: 'POSSESSION_RECOVERY_SCRIMMAGE', earliestYear: 1990, requires: [], when: 'StartOfLeagueYear', base: 0.01, weights: { safetyConcern: 0.04 }, combine: 'sum', cap: 0.05 },
  {
    event: 'MINIMUM_SALARY_DISCOVERY', earliestYear: 1890, requires: [], when: 'StartOfLeagueYear', base: 0,
    weights: { lowPay: 0.04, salarySpread: 0.03, laborDissatisfaction: 0.04 }, combine: 'sum', cap: 0.08,
  },
  { event: 'PLAYER_TRADING_DISCOVERY', earliestYear: 1890, requires: [], when: 'StartOfLeagueYear', base: 0.01, weights: { leagueSize: 0.04 }, combine: 'sum', cap: 0.06 },
  { event: 'PLAYER_PENSION_DISCOVERY', earliestYear: 1940, requires: [], when: 'StartOfLeagueYear', base: 0.01, weights: { prosperity: 0.05 }, combine: 'sum', cap: 0.08 },
]
