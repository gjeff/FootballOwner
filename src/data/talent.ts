import type { Anchor } from '../engine/util/interpolate'
import type { Position } from '../types/people'

// Talent Pool & Development tuning (see "Detail - Talent Pool"). Every number here is a
// placeholder to be calibrated by watching simulated decades. Tables of [year, value] anchors
// are interpolated for start years in between and held flat past their last year.

// ---- Background measurements (§3, §4) ----

/** Overall Athletic Baseline, 2000 = 100 (§3.2). Past 2026 the trend flattens (§3.4). */
export const ATHLETIC_BASELINE = {
  anchors: [[1890, 45], [1920, 55], [1950, 70], [1960, 78], [1983, 90], [2000, 100], [2026, 108], [2100, 116], [2200, 120]] as Anchor[],
  /** Share of the gap to the trend closed each year, so a bad stretch recovers slowly. */
  reversion: 0.2,
  noise: 0.3,
}

/**
 * Football Participation, 0-100 (§4.3). The table is the path with ordinary league management;
 * career attractiveness above or below what's normal for the year pushes it off that path.
 */
export const PARTICIPATION = {
  anchors: [[1890, 10], [1920, 25], [1950, 55], [1960, 75], [1983, 85], [2000, 80], [2026, 65]] as Anchor[],
  /**
   * Participation points per point of attractiveness above or below normal: what the same
   * career would be worth at league-average pay. Neutral until owners over- or underpay.
   */
  attractivenessEffect: 0.25,
  /** The target stays within this multiple of the table either way. */
  targetRange: [0.5, 1.5] as [number, number],
  /** Gradual change (§4.4, §4.8): share of the gap to the target closed each year. */
  reversion: 0.15,
  noise: 0.5,
}

// ---- Football Career Attractiveness (§6) ----

export const CAREER = {
  /** Reference working lifetime, in years (§6.5). */
  workingYears: 40,
  /** Expected seasons in a professional career before the league has its own history (§6.4). */
  defaultLength: [[1890, 4], [1950, 4.5], [2000, 3.5]] as Anchor[],
  /** Observed careers count this much: weight = n / (n + priorWeight). */
  priorWeight: 40,
  /** Careers that ended within this many years are observed. */
  lookback: 15,
  /**
   * While football pays less than ordinary work it's a supplemental occupation: players keep
   * this share of a day job in proportion to the shortfall.
   */
  dayJob: 0.9,
  /** Earnings lost after football to delayed entry and lost preparation (§6.7). */
  opportunityCost: 0.05,
  /** Share of later earnings lost to injury before any equipment or medicine (§6.6). */
  injuryPenalty: 0.2,
  injuryFloor: 0.02,
  /** Attractiveness = 100 / (1 + ratio^-steepness): 50 at parity, flattening above (§6.9). */
  steepness: 3,
  /** Professionalization rises from 0 to 1 across this attractiveness range (§6.10). */
  professionalization: [40, 90] as [number, number],
}

// ---- Quality Talent Supply and rookie ability (§8-§12) ----

export const SUPPLY = {
  /** One year's cohort of young men, as a share of the national population. */
  cohortShare: 0.009,
  /** How strongly career attractiveness draws athletes to football: (A / 50) ^ this. */
  pursuitExponent: 1.5,
  pursuitLimits: [0.2, 4] as [number, number],
}

/**
 * A player's standing in his cohort comes from how deep into his cohort the league
 * has to recruit: z is his standing among all capable athletes, so a league needing more
 * players per cohort reaches further down (talent dilution, §10). Development conditions move
 * the whole cohort. Ability = reference + depthScale × (z - zReference) + devScale ×
 * (development environment - 100) + individual noise. 50 is a strong modern league's average.
 */
export const ABILITY = {
  reference: 50,
  zReference: 3.6,
  depthScale: 8,
  devScale: 0.2,
  individualSd: 7.5,
  /** Founding players come from this many cohorts at once (§14). */
  foundingCohorts: 8,
  /**
   * PROVISIONAL (Jeff, Dec 28): the rare gifted athlete, the one who can end up in the Hall of
   * Fame. A fixed number are born per million capable athletes, so a bigger league shares the same
   * few (§10.3, §12.8) and an era that draws more of the country to football sees more of them.
   * Each stands `least` points above his cohort plus an exponential with mean `mean`: most are
   * future stars, a few are once in a generation. This is what he could be at his peak; at entry he
   * is years short of it, and only good development gets him there.
   */
  gifted: { perMillion: 25, maxShare: 0.12, least: 3, mean: 6.5 },
  /** Standing above this is eased toward 100, so the very best stay apart instead of all reading 100. */
  easeAbove: 85,
}

/** Rookie entry ages by era (§13.1): older and more spread out early on. */
export const ENTRY_AGE = {
  mean: [[1890, 23], [1950, 22], [2000, 22]] as Anchor[],
  sd: [[1890, 2.5], [1950, 1.8], [2000, 1.2]] as Anchor[],
  range: [18, 30] as [number, number],
}

/** Ability still to come per year before a player's peak, at entry (§13.3, §13.5). */
export const ENTRY_GAP_PER_YEAR = 2.5

/** Each position's rookie need covers the 25% buffer; this is the floor on yearly intake (§12.5). */
export const MIN_ROOKIE_INTAKE = 0.08

// ---- Development and aging (§15) ----

/**
 * How each position ages (§15.3). `peak` and `decline` are for 1890, before any equipment or medical
 * innovation. Innovations push the Decline Age back (§15.7, innovationData.talent: about 3 years in
 * all by 2000), and a position gets the share `medicine` of that: they keep a quarterback on the
 * field, but don't give a runner his legs back. `fade` is how fast he goes once he starts: 1 is
 * DEVELOPMENT.declineBase and declinePerYear as they stand.
 * PROVISIONAL (Jeff, Dec 30): every position used to get the full 3 years and fade alike, so by the
 * 1990s a quarter of starting running backs were 30 or older. Skills grow two years past `peak`
 * (data/players.ts), so a running back is at his best around 26 and 27.
 */
export const AGE_THRESHOLDS: Record<Position, { peak: number; decline: number; medicine: number; fade: number }> = {
  QB: { peak: 26, decline: 31, medicine: 0.8, fade: 1 },
  RB: { peak: 24, decline: 26.4, medicine: 0.35, fade: 1.25 },
  WR: { peak: 25, decline: 28, medicine: 0.5, fade: 1.25 },
  TE: { peak: 24, decline: 28, medicine: 0.6, fade: 1.1 },
  OL: { peak: 25, decline: 28.5, medicine: 0.7, fade: 1.1 },
  DL: { peak: 25, decline: 28, medicine: 0.6, fade: 1.2 },
  EDGE: { peak: 24, decline: 28, medicine: 0.5, fade: 1.2 },
  LB: { peak: 24, decline: 27.5, medicine: 0.5, fade: 1.2 },
  DB: { peak: 25, decline: 27.5, medicine: 0.5, fade: 1.3 },
  K: { peak: 28, decline: 35, medicine: 1, fade: 1 },
  P: { peak: 28, decline: 35, medicine: 1, fade: 1 },
}

export const DEVELOPMENT = {
  /**
   * PROVISIONAL (Jeff, Dec 28): no rookie arrives finished. Whatever his age, a member of a rookie
   * class is at least this many years of growth short of his best, and keeps growing through his
   * first seasons even at or past his position's peak age.
   */
  learningYears: 3,
  /**
   * PROVISIONAL (Jeff, Dec 28): while he grows, a year can go far better than expected, or be lost.
   * Good Character and coaching make a leap likelier and a lost year less likely. This, and not a
   * hidden potential, is how a promising player becomes a superstar.
   */
  breakout: { chance: 0.1, gain: [4, 9] as [number, number] },
  setback: { chance: 0.07, loss: [2, 5] as [number, number] },
  /** Year-to-year variation in growth before the peak (interim rule in data/players.ts). */
  growthVariation: 0.35,
  /** In his prime, a little drift either way. */
  primeNoise: 0.6,
  /** Points lost in the first year past the Decline Age, and more each year after. */
  declineBase: 1.5,
  declinePerYear: 1,
  declineVariation: 0.4,
}

// ---- Retirement (§17) ----

/** Annual natural retirement chance by years past the Decline Age, from -2 (§17.7). */
export const NATURAL_RETIREMENT = {
  fromOffset: -2,
  table: [0.002, 0.003, 0.01, 0.02, 0.04, 0.07, 0.12, 0.19, 0.28, 0.4, 0.55],
  before: 0.001,
  /** Added per year beyond the table, up to the cap. */
  beyond: 0.15,
  cap: 0.95,
  /** Circumstances (§17.5): multipliers on the natural chance. */
  unhappy: { below: 30, multiplier: 1.8 },
  injured: 1.5,
  /** (50 / attractiveness) ^ this: a poor career makes stopping easier. */
  attractivenessExponent: 0.5,
}

// ---- STUB roster decisions until Free Agency and franchise AI ----

export const ROSTER_STUB = {
  /** A franchise replaces a player when a free agent looks at least this much better. */
  upgradeMargin: 3,
  /** Noise in how a franchise sees a player, before Scouting exists. */
  appraisalSd: 2,
}

// ---- Emergency players (§19) ----

export const EMERGENCY = {
  /** Points below the weakest available player at the position. */
  below: 6,
  sd: 4,
  /** Chance an emergency player is drawn like a normal rookie instead. Rare, so no strategy. */
  exceptionalChance: 0.005,
  age: { mean: 25, sd: 4, min: 19, max: 35 },
}

// ---- Coaches and General Managers (§20-§25) ----

export const STAFF = {
  /** Entry age for candidates after the founding year (§22.4). */
  entryAge: { mean: 27, sd: 2, min: 23, max: 34 },
  /** Young candidates start unproven. */
  entryRating: { mean: 35, sd: 8 },
  /** Yearly intake floor, as a share of the named jobs (§21.3). */
  minIntake: 0.08,
  /** When skills begin to fade (§25.2): 55 was old in 1890, 65 by about 1990. */
  declineAge: [[1890, 55], [1990, 65]] as Anchor[],
  /** Broad development through unnamed jobs until this age (§23.7, §23.11). */
  broadUntil: 35,
  /** Role-specific development in named jobs until this age; little after. */
  roleUntil: 50,
  /** Automatic retirement (§25.4): this many years before the Decline Age, without a job for `idleYears`. */
  autoRetireBeforeDecline: 5,
  idleYears: 3,
  /** Voluntary retirement: `young` until 15 years before decline, rising to `atDecline`, then `perYear` more. */
  retirement: { young: 0.005, atDecline: 0.06, perYear: 0.06, cap: 0.9, employed: 0.6 },
  /** Candidates who can't get a named job drift out of football (§25.3, employment circumstances). */
  idleDrift: { afterYears: 4, chance: 0.2 },
  /** Per-year gains (normal mean, sd). */
  broad: [1.2, 1.4] as [number, number],
  specialty: [1.8, 1.4] as [number, number],
  role: [1.2, 1] as [number, number],
  roleOther: [0.3, 0.6] as [number, number],
  idle: [0.2, 0.6] as [number, number],
  late: [0, 0.6] as [number, number],
  /** Occasional big leap, so an ordinary young coach can still become a star (§23.6). */
  breakout: { chance: 0.05, gain: 4 },
  decline: { base: 1, perYear: 0.3, sd: 0.7 },
}
