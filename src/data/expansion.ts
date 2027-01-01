import type { Anchor } from '@/engine/util/interpolate'

// Expansion (Jeff, Dec 31). PROVISIONAL: every number here is meant to be adjusted. New clubs should
// be full but not good, cost their owners about what the times would have asked, and take years to
// find their feet.

/** How many clubs at once: usually two, never more than this many or this share of the league. */
export const CLUBS = { usual: 2, most: 6, share: 0.5, league: 50 }
/** Years before the league can grow again: the last new clubs need time to find their feet. */
export const YEARS_BETWEEN = 3

/**
 * The Expansion Draft. Each club protects this share of the number of starters on a team (17 players
 * of today's 22), less when many clubs join at once so there is something left for all of them; no
 * less than `least`. `perShare`: what joining clubs as a share of the league, beyond `few`, takes off.
 */
export const PROTECT = { share: 0.75, least: 0.5, few: 0.1, perShare: 0.7, step: 0.05 }
/** Each time a club loses a player it protects this many more, as the real drafts did: this share of its starters. */
export const PULL_BACK = 0.35
/** An Expansion Draft needs players to choose from: at least this many for a new club. */
export const WORTH_HOLDING = 3
/** Each new club picks this share of a regular roster; free agents fill the rest. */
export const PICKS_SHARE = 0.7
/** No club loses more than its even share of the picks plus this many players. */
export const LOSE_EXTRA = 1

/** What a new owner pays the league: this share of what the usual club is worth, more for a better city. */
export const FEE = {
  years: [[1890, 0.05], [1920, 0.1], [1950, 0.25], [1960, 0.35], [1976, 0.6], [1995, 0.9], [2026, 1]] as Anchor[],
  /** How much the city moves it, and within what limits. */
  city: 0.7, limits: [0.25, 1.6] as const,
}
/** Starting money: this share of a year's running costs of the usual club, on top of the fee and any help from the city. */
export const CAPITAL = 0.6
/**
 * A new club's first years in Free Agency: good players would rather join an established team, so its
 * offers count for less, and its owner keeps the payroll to this share of an ordinary one. Without
 * this an empty roster and a full purse outbid everyone, and new clubs won 15 games at once.
 */
export const FIRST_YEARS = { appeal: [-0.5, -0.35, -0.15], payroll: [0.65, 0.75, 0.9] }
/** New owners build for later: added to Build for the Future. */
export const FUTURE = 15
/** People added to the job market for each new club, so its jobs can be filled without stripping the others. */
export const CANDIDATES = { perCoachJob: 2, gms: 2 }

/** Judging a city for a new club, by what an ordinary club there is worth against the league's usual club. */
export const CITY_GRADES = { great: 1, good: 0.7, fair: 0.45, close: 0.28, never: 0.12 }
/** How many cities to suggest, and how much new territory (no club within so many miles) adds to a city's case. */
export const SUGGEST = { cities: 6, fresh: 0.08, miles: 150 }

/**
 * Investors asking for a club (Jeff, Dec 31): well after the league should have grown, so growing it is
 * the owner's own idea. Their city has been a good place for a club for `overdue` years, no club has
 * joined for as long, and at least `healthy` of the clubs made money last year. Turned down, they
 * come back after `again` years.
 */
export const BIDS = { overdue: 12, healthy: 0.6, again: 10 }
