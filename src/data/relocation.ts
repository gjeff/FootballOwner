import type { Anchor } from '@/engine/util/interpolate'

// Relocation (Jeff, Dec 31). PROVISIONAL: every number here is meant to be adjusted. Moving must be
// possible, the only way for an early league to grow, but a club that moves every ten years to the
// next bigger city should ruin itself: it pays to leave, starts nearly over with the fans, and
// needs years for a new town to take to it.

/** Fans at the move. */
export const MOVE_FANS = {
  /**
   * Fans near enough to keep coming: this share at no distance, halving every `half` miles. Across
   * the country it is nobody.
   */
  keep: { share: 0.4, half: 25 },
  /** Fans around the rest of the nation who stay with the club; many of them came from the old town. */
  national: 0.35,
  /** Football fans in the new town and the area around it who take to the club at once, and the few who fought to bring it. */
  welcome: { metro: { casual: 0.05, dieHard: 0.004 }, market: { casual: 0.012, dieHard: 0.001 } },
  /** Of the fans a move leaves behind, the share that gives up on the league too. */
  leaveLeague: { casual: 0.6, dieHard: 0.4 },
}

/**
 * A new town warms to a club over `years`: until then people who don't follow the club yet come to
 * its games at this share of the usual rate, rising evenly.
 */
export const SETTLING = { start: 0.35, years: 8 }

/**
 * How far the area looks to a town: fully when it has at least `main` of the people of the biggest
 * county around it, down to `least` in a big city's shadow. Every other club based in reach adds
 * `rival` to the number the area is shared by.
 */
export const AREA_PULL = { main: 0.6, least: 0.3, rival: 0.5 }

/**
 * Room between clubs (Jeff, Dec 31): people within easy reach of another club already have one. How
 * far that reaches grows with how fast people get about, from next-door towns in 1890 to about 120
 * miles today. Each club inside it leaves less for a newcomer, more the nearer it is; closer than
 * `tooClose` of the way, nobody would seriously move there. A giant city with a single club, at
 * least `giant` times the size of the usual club's, has room for a second.
 */
export const ROOM = { perMph: 1, reach: [20, 120] as const, strength: 1.5, tooClose: 0.5, giant: 2.5, second: 0.5 }

/** What moving costs. */
export const MOVE_COST = {
  /** Years of rent to get out of a lease. */
  leaseYears: 1,
  /** Uprooting the whole organization: this share of a year's running costs, and of a year's revenue (sponsors, season tickets and staff who don't come along). */
  uproot: { expenses: 0.6, revenue: 0.5 },
  /** Hauling everyone and everything there, in one-way team trips at the year's travel cost. */
  loads: 25,
  /** The largest local grounds to be found, as a share of the era's biggest stadiums. */
  localMost: 0.45,
}

/** What a city offers to get a club: years of what the club should bring in there, before how keen the city is. Public money for sports is mostly a modern idea. */
export const ASSISTANCE = {
  years: [[1890, 0.15], [1920, 0.2], [1950, 0.25], [1970, 0.35], [1995, 0.45], [2026, 0.5]] as Anchor[],
  /** How keen it is: growing places more, hot football towns more, and places that have a club already hardly at all. */
  growth: 1.2, appetite: 0.5, withClub: 0.25, nearClub: 0.6,
  /** Big markets don't have to try as hard: an area with `size` of the nation's people offers the full amount. */
  size: 0.02, sizeEffect: 0.35, sizeLimits: [0.5, 1.3] as const,
  limits: [0.15, 2] as const,
  /** Take the money and stay this long, or pay back the part not served. */
  stay: [[1890, 10], [1950, 15], [1995, 25]] as Anchor[],
}

/** An ordinary club once it is well settled in a city: what a place is worth, whoever runs the club. */
export const SETTLED_CLUB = {
  /** League fans as a share of football fans near an established club, at least. */
  leagueShare: { metro: 0.52, market: 0.3 },
  /** Its own fans as a share of those league fans, when no other club is around. */
  metro: { casual: 0.55, dieHard: 0.16 },
  market: { casual: 0.2, dieHard: 0.05 },
  /** Another club whose reach covers the town takes this much of the market, and this much of the town. */
  rivalMarket: 0.6, rivalMetro: 0.1,
  /** Seats for this many times the usual crowd. */
  seats: 1.1,
  /** The last ten years' growth counts this much toward what the city will be worth ten years on, within limits. */
  ahead: 0.8, aheadLimits: [0.85, 1.6] as const,
  /** Share of a typical local media deal a club can count on having. */
  media: 0.6,
}

/** Trips longer than this wear a club out: each further day on the road costs this share of what the city is worth. */
export const LONG_TRIPS = { hours: 24, perDay: 0.4, most: 0.85, baseMph: 8 }

/** Reading the numbers. */
export const VERDICT = {
  /** Years to earn back the move, and the least gain as a share of the club's revenue where it is. */
  strong: { payback: 8, gain: 0.5 },
  fair: { payback: 15, gain: 0.2 },
  /** Finer steps for the advice: a chance not to miss; within this share of what home is worth, a close call; below this share of it, or this little room, out of the question. */
  grades: { great: { payback: 4.5, gain: 1 }, close: 0.12, never: 0.35, crowded: 0.4 },
  /** Lean years after a move before the club is back to normal: the share of the full shortfall, summed over the years. */
  lean: 4,
  /** New territory is worth this much more to the league, as a share of what the club brings in, with no other club within `miles`. */
  fresh: { share: 0.08, miles: 150 },
  /** Clubs marked as ones that should move: at most this share of the league (and at least one place), the best cases. */
  leading: 0.1,
  /** Suggestions on the map: how many, and how far apart. */
  suggestions: 5, apart: 60,
  /** ...only where other clubs leave this much room; and once there are `enough`, no more close calls. */
  roomy: 0.57, enough: 4,
}

/** The New Year suggestion: at most one, only for a club that clearly should go. */
export const RELOCATION_ADVICE = {
  /** The club has played this many seasons where it is. */
  settled: 5,
  /** Years before the same club comes up again, and before any club does. */
  sameClub: 10, any: 2,
}
