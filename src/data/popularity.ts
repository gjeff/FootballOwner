import type { PopularityBenefit } from '../types/technology'

// Popularity: Sport, League & Franchise (see "Detail - Popularity"). Every number here is a
// tuning placeholder. Rates are per year: all popularity processing is annual until Game
// Week processing exists. Fractions throughout (0.02 = 2 points of population share).

// ---- Shared curves ----

/**
 * Soft saturation (§21.3): about 1 well below the tendency, 0.5 at it, near 0 well above.
 * Never a hard cap; the demographic hierarchy is the only absolute limit.
 */
export const SATURATION_STEEPNESS = 8

/**
 * How much of an area's starting difference from the nation it keeps pulling toward
 * (§19.2). Applied as an exponent to the area's ratio: 1 = the full starting gap forever,
 * 0 = every area converges on the national value. Keeps hotbeds hot without runaway.
 */
export const LOCAL_BIAS_PERSISTENCE = 0.5

/**
 * Reach of each geographic level before radio and the automobile (Popularity §14.3). Media and
 * transportation innovations add to it as they spread (engine/events/innovations.ts).
 */
export const REACH_BASE: Record<'metro' | 'market' | 'national', number> = { metro: 1, market: 0.35, national: 0.04 }

/**
 * Fan Group Attendance Motivation (T&I §4.9): the share of each kind of person who would come
 * to a typical home game at the market price, with an average stadium and nothing in the way.
 * Attendance Propensity is this times the tier's Fan Travel Accessibility (T&I §4.10).
 *
 * Motivation falls with distance for a franchise's own fans (a trip across the market is a day
 * out, not a weekly habit) and for unaffiliated people: someone in the rest of the market has little reason to pick this
 * franchise over a nearer one, and the national pool would otherwise be counted once for every
 * franchise. That second fall-off stands in until Financial Management decides how unaffiliated
 * fans are shared among franchises (open question in the T&I review).
 *
 * Calibrated so an 1890 start draws about the crowds the earlier attendance stub did.
 */
export const ATTENDANCE_MOTIVATION = {
  /**
   * A franchise's own fans, by where they live: in town nearly any game, from across the market a
   * few a season, from far away a rare trip (was 0.2 / 0.35 at every level).
   */
  franchise: {
    metro: { casual: 0.2, dieHard: 0.35 },
    market: { casual: 0.03, dieHard: 0.08 },
    national: { casual: 0.002, dieHard: 0.006 },
  },
  unaffiliated: {
    metro: { nonSports: 0.000375, sports: 0.0025, football: 0.15, league: 0.1625 },
    market: { nonSports: 0, sports: 0.0008, football: 0.016, league: 0.024 },
    national: { nonSports: 0, sports: 0, football: 0, league: 0 },
  },
}

/**
 * How much more a positive experience converts fans, by audience (T&I §4.13). Per person.
 * Not consumed until Game Week popularity processing exists.
 */
/**
 * PROVISIONAL: the bigger the metro, the smaller the share of its interested people who come to a
 * given game: travel across a big city, and everything else competing for the day (T&I §4.9
 * barriers). Home-metro demand is multiplied by (1 + population / reference) ^ -exponent: a
 * small town about 0.7, Cleveland 1890 0.41, a 3M metro 0.15, a 20M metro 0.05. The motivations
 * above are a small town's.
 */
export const METRO_SIZE_BARRIER = { reference: 100_000, exponent: 0.55 }

export const AUDIENCE_CONVERSION = { indirect: 1, broadcast: 2, live: 5 }

/** Exposure from a media agreement, by its benefit tier. Feeds league and franchise acquisition. */
export const MEDIA_EXPOSURE: Record<PopularityBenefit, number> = { low: 0.25, moderate: 0.5, high: 1 }
/** Most combined exposure that counts at one level; more agreements add nothing beyond this. */
export const MAX_EXPOSURE = 1.5

// ---- General Sports Interest (§4) ----

export const SPORTS_INTEREST = {
  /** Long-run national tendency. Not a maximum. */
  equilibrium: 0.8,
  /** Share of the gap to the tendency closed each year: 35% (1890) reaches about 55% by 1920. */
  reversion: 0.025,
  /** Year-to-year noise shared by the whole nation, and each area's own. */
  nationalNoise: 0.004,
  localNoise: 0.003,
  /** No area gets here, however keen. */
  ceiling: 0.97,
}

// ---- Sport Popularity (§5): football's share of the sports audience ----

export const FOOTBALL_SHARE = {
  /** Where cultural preference pulls football's share of sports fans, nationally. */
  potential: 0.7,
  reversion: 0.01,
  /** A popular professional league lifts the sport a little (§5.3): per year, at full league interest. */
  leagueLift: 0.004,
  /** Enjoyment of the game, per year (spread over the Game Weeks), at the most enjoyable (+1) or least (-1). */
  enjoyment: 0.006,
  /** League marketing's small secondary benefit to the sport (§17.1), per year, at standard spending. */
  marketing: 0.001,
  nationalNoise: 0.003,
  localNoise: 0.003,
  ceiling: 0.95,
}

// ---- League Popularity (§10): league fans among football fans ----

export const LEAGUE_INTEREST = {
  /**
   * Share of football fans outside the league converted each year, where the league is fully present.
   * With `attrition` and `marketing`, set so a takeover start's fans hold about steady on default
   * settings (1933 −0.7%/yr as fans gather near the franchises, 1966 +0.5%, 2026 +0.1%; was 0.01).
   */
  acquisition: 0.04,
  /** Soft tendency for league fans as a share of football fans (college and amateur keep the rest). */
  saturation: 0.8,
  /** How present a franchise makes the league, by how close its home is. Several combine with diminishing returns (§10.4). */
  presence: { metro: 1, market: 0.4, national: 0.03 },
  /** Weight of league marketing and league media in reaching people, at full national reach. */
  marketing: 0.4, // was 0.15
  media: 0.35,
  /** Unaffiliated league fans who drift away each year with nothing to hold them (§10.3, §22.3). Was 0.15. */
  attrition: 0.05,
  /** Enjoyment's effect on acquisition and attrition, at +1 / -1. */
  enjoyment: 0.3,
}

/** PROVISIONAL: in-season processing (§24.4). */
export const IN_SEASON = {
  /** A season's record so far counts as much as last season's once this many games are played (the halfway point of the blend). */
  priorGames: 4,
}

// ---- Franchise Popularity (§13–15) ----

export type FanLevel = 'metro' | 'market' | 'national'

export const FRANCHISE_FANS = {
  /** Share of unaffiliated league fans at a level a franchise attracts each year, before modifiers. */
  acquisition: { metro: 0.25, market: 0.1, national: 0.02 } as Record<FanLevel, number>,
  /** How strongly marketing scales acquisition at each level (exponent on the marketing strength). */
  marketing: { metro: 1, market: 0.7, national: 0.5 } as Record<FanLevel, number>,
  /** Media exposure, per unit of exposure reaching the level. */
  media: { metro: 0.4, market: 0.6, national: 0.8 } as Record<FanLevel, number>,
  /** Last season against the average and against expectations (§14.1, §15). */
  performance: { metro: 0.5, market: 0.35, national: 0.15 } as Record<FanLevel, number>,
  /** Average success over the last five seasons; reaches far (§14.2). */
  sustained: { metro: 0.4, market: 0.5, national: 1 } as Record<FanLevel, number>,
  championship: { metro: 0.3, market: 0.3, national: 0.4 } as Record<FanLevel, number>,
  stadium: { metro: 0.2, market: 0.05, national: 0 } as Record<FanLevel, number>,
  fame: { metro: 0.3, market: 0.3, national: 0.3 } as Record<FanLevel, number>,
  /** Pricing well above the market (§23.2). Limited, metro only. */
  pricing: { metro: 0.25, market: 0, national: 0 } as Record<FanLevel, number>,
  /** Most a franchise's combined modifiers can multiply its base attraction by, either way. */
  modifierLimits: [0.1, 3] as const,
  /** All franchises together never claim more than this of a group's unaffiliated league fans in a year. */
  claimCap: 0.6,
}

/**
 * A new franchise is news: in its first seasons it draws extra attention to itself and to the
 * league around it, fading away (Popularity §10.4). After that, growth needs reasons: winning,
 * marketing, media. Multiplies franchise acquisition and the franchise's league presence by
 * 1 + boost, halving every `halfLife` seasons.
 */
export const NOVELTY = { boost: 2, halfLife: 1 }

export const PERFORMANCE = {
  /** Weight of the plain record and of the record against recent expectations (§15.3). */
  absolute: 0.6,
  relative: 0.4,
  /** Seasons in the expectations window and the sustained-success window. */
  window: 5,
  /** Expectation for a franchise with no history. */
  defaultExpectation: 0.5,
}

export const CASUAL_FANS = {
  /** Lost each year with an ordinary season; slower than acquisition (§13.3). */
  attrition: 0.07,
  /** A bad season (performance -1) multiplies attrition by up to 1 + this; a good one reduces it. */
  performanceSensitivity: 0.8,
  /** Exposure helps keep casual fans. */
  exposureRetention: 0.4,
  attritionLimits: [0.02, 0.25] as const,
}

export const DIEHARD_FANS = {
  /** Casual fans committing each year at ordinary success (§13.5). */
  conversion: 0.015,
  /** Sustained success (+1) multiplies conversion by up to 1 + this. */
  successBoost: 2,
  /** Soft tendency for die-hards as a share of all the franchise's fans (§21.4). */
  saturation: 0.4,
  /** Die-hards becoming casual each year, ordinarily; extremely slow (§22.5). */
  attrition: 0.01,
  /** Prolonged failure (-1 sustained) multiplies attrition by up to 1 + this. */
  failureSensitivity: 3,
}

/**
 * A franchise folds: its fans become unaffiliated league fans, except these shares, who give
 * up on the league altogether. Casual fans had little else tying them to it.
 */
export const FOLD_LEAGUE_LOSS = { casual: 0.9, dieHard: 0.4 }

// ---- Player Fame (§16). Static until the Player design. ----

export const FAME = {
  /** Most players start almost unknown. */
  typical: { mean: 5, sd: 4, min: 0, max: 30 },
  /** An exceptional prospect may arrive with a name. */
  exceptional: { potentialAtLeast: 85 /* cohort standing or current capability */, chance: 0.3, mean: 35, sd: 15, min: 10, max: 90 },
  /** Fame of the franchise's three best-known players, averaged, against this neutral level. */
  neutral: 10,
  /** Fame points per point of Character away from 50, at typical fame. A rough correlation. */
  characterInfluence: 0.08,
}

/** Actual player Character at creation (Events & News §20.1). Mostly average, some at both ends. */
export const CHARACTER = { mean: 55, sd: 15 }


// ---- Game Enjoyment (§7), first pass until the Gameplay design fixes the formulas ----

/**
 * Neutral references: a season at these values is neither more nor less enjoyable than usual,
 * and each weight is enjoyment per unit away from it. Scoring counts only at the extremes
 * (§7.3): neither more points nor more passing is better in itself.
 */
export const ENJOYMENT = {
  closeGames: { neutral: 0.35, weight: 1 },
  /** A game decided by this many points or fewer is close. */
  closeMargin: 7,
  leadChanges: { neutral: 0.45, weight: 0.1 },
  comebacks: { neutral: 0.1, weight: 0.8 },
  /** The winner overcame at least this deficit. */
  comebackPoints: 10,
  explosiveShare: { neutral: 0.032, weight: 5 },
  /** Points per team per game outside this band lose meaning (too easy) or excitement (too hard). */
  scoringBand: [6, 35] as [number, number],
  scoringPenalty: 0.03,
  /** Real minutes a game can run before its length starts to wear on people watching it. */
  durationLimit: 150,
  durationPenalty: 0.01,
  penaltiesLimit: 8,
  penaltiesPenalty: 0.03,
  controversy: 0.1,
  injuries: { neutral: 0.7, weight: 0.2 },
  /** Live spectators only: enjoyment lost in a season played entirely in adverse weather (§10.6). */
  weather: 0.2,
  /** Share of the popularity effect carried by live spectators; broadcasts take their media's reach. */
  liveWeight: 0.25,
  broadcastWeight: 0.6,
}

/**
 * PROVISIONAL: what fans are used to (§7.7). Enjoyment is judged against an expectation that
 * moves `yearlyAdaptation` of the way toward what they see each season; only `adapted` of the
 * expectation is discounted, so the football itself still counts a little.
 */
export const ENJOYMENT_EXPECTATIONS = { yearlyAdaptation: 0.25, adapted: 0.9 }

// ---- Football Tradition & Fan Expectations (§7.7-7.16) ----

/**
 * Tradition Disruption. Each characteristic's difference from what fans expect is measured in
 * `unit`s (relative for counts that scale, absolute for shares and yards); differences inside
 * `noise` are ordinary fluctuation (§7.11). `weight` is how much the characteristic matters to
 * fans. Correlated changes don't stack fully: the largest counts, the rest at `overlap` (§7.8).
 */
export const TRADITION = {
  properties: {
    scoring: { unit: 0.4, relative: true, weight: 1, rate: 0.1 },
    passFrequency: { unit: 0.12, relative: false, weight: 1, rate: 0.1 },
    gameDuration: { unit: 0.2, relative: true, weight: 0.7, rate: 0.12 },
    gamePace: { unit: 0.2, relative: true, weight: 0.5, rate: 0.12 },
    rushingEffectiveness: { unit: 1, relative: false, weight: 0.6, rate: 0.1 },
    kickingFrequency: { unit: 2.5, relative: false, weight: 0.5, rate: 0.1 },
  },
  /** Weight of the season just played; the one before supplies the rest, for a fair sample (§24.4). */
  lastSeason: 0.6,
  noise: 0.5,
  overlap: 0.25,
  /** Combined difference at which disruption reaches its maximum of 1. */
  full: 2,
  /** Effects at full disruption (§7.13-7.14), each on its own population only. */
  sport: 0.01, // football's share of sports fans, scaled by the league's significance (§5.3)
  leagueAttrition: 0.8, // unaffiliated league fans leave this much faster
  newFans: 0.15, // new league fans are mostly indifferent to tradition
  casualAttrition: 0.3,
  dieHardAttrition: 0.1, // they dislike it, but rarely leave
}

/**
 * PROVISIONAL (Into the Future §5, Option B): an established franchise's starting fans in a
 * takeover league, as shares of the league fans at each level. Metro shares are split among the
 * franchises in the metro, market shares among the market's franchises by metro population; the
 * national share is per franchise (31 others ≈ 15.5% of any area's league fans).
 */
export const TAKEOVER_FAN_SHARES = {
  metro: { casual: 0.35, dieHard: 0.2 },
  market: { casual: 0.21, dieHard: 0.09 },
  national: { casual: 0.0036, dieHard: 0.0014 },
}

/**
 * PROVISIONAL (Into the Future §8): Fame of an established league's rostered players at New
 * Game, so it starts with recognizable stars. Fame = top × percentile^curve × service × position
 * visibility, plus noise; never below what creation already gave him.
 */
export const TAKEOVER_FAME = {
  top: 85,
  curve: 3,
  /** Seasons in the league for full recognition. */
  fullServiceSeasons: 5,
  noiseSd: 5,
  visibility: { QB: 1, RB: 0.8, WR: 0.8, TE: 0.6, EDGE: 0.6, LB: 0.5, DB: 0.5, DL: 0.45, OL: 0.35, K: 0.3, P: 0.25 } as Record<string, number>,
}
