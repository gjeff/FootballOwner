import type { Anchor } from '@/engine/util/interpolate'

// Player & Labor Relations tuning (see "Detail - Labor Relations"). Every number here is a
// first-pass placeholder to be calibrated once contracts and Game Weeks exist.

/** Expected Compensation Share at the start year (§8.2). Interpolated for the years between. */
export const EXPECTED_SHARE_AT_START: readonly Anchor[] = [
  // PROVISIONAL (approved Dec 2026): 45% at 1890 rising evenly to 50% at 2025. Starting state
  // only; once the game runs, the share evolves dynamically (engine/labor/relations.ts).
  [1890, 0.45],
  [2025, 0.5],
]

/**
 * Player Bargaining Power at the start year (§10.3): starting-state data, like population, for
 * the history before the game. Once the game runs, events and rules move it.
 */
export const BARGAINING_POWER_AT_START: readonly Anchor[] = [
  [1890, 5],
  [1920, 8],
  [1950, 20],
  [1980, 50],
  [2025, 70],
]

/** Annual evolution of Expected Compensation Share (§8.3–8.8). */
export const EXPECTED_SHARE = {
  /** Completed years in the rolling profitability and compensation window. */
  window: 5,
  /** A margin players see as ordinary; above it they expect a bigger share. */
  normalMargin: 0.1,
  /** Share points per year for each point of margin above (or below) normal. */
  profitSensitivity: 0.08,
  /** Margins are clamped to ±this before use, so one disastrous franchise can't dominate. */
  marginLimit: 0.3,
  /** Pull toward the pay players actually got: fast when it was more, slow when less. */
  catchUp: 0.1,
  acceptance: 0.03,
  /** Small upward drift from leverage, per year at full Bargaining Power. */
  bargainingDrift: 0.004,
  /** Practical equilibrium: upward movement fades to nothing as expectations approach this. */
  ceiling: 0.65,
  floor: 0.1,
  maxChangePerYear: 0.02,
} as const

/** Target and Current Labor Relations (§6). */
export const LABOR_RELATIONS = {
  /** Completed years of compensation history averaged for the target. */
  window: 3,
  weights: { compensation: 0.5, happiness: 0.25, conditions: 0.25 },
  /** Score when players get exactly the share they expect; each 1.0 of ratio is this many points. */
  contentScore: 55,
  pointsPerRatio: 100,
  /** Employment rights, safety and workload are neutral until Rules & Innovations. */
  neutralConditions: 50,
  /** Fraction of the gap to target closed each year. */
  adjustment: 0.25,
} as const

/** Individual Player Happiness (§4). Weights are §4.1's illustrative ones. */
export const HAPPINESS = {
  weights: {
    salary: 0.55,
    playingTime: 0.15,
    franchisePerformance: 0.1,
    coaching: 0.05,
    facilities: 0.05,
    contractSecurity: 0.05,
    safety: 0.05,
  },
  /** Salary score at pay = Perceived Market Value; below it, each 1.0 of ratio is this many points. */
  contentScore: 55,
  pointsPerRatio: 100,
  /**
   * Above Perceived Market Value, diminishing returns (approved Dec 2026): the score rises toward
   * 100 without reaching it, 55 + 45 × (1 − e^(−premiumCurve × (ratio − 1))).
   */
  premiumCurve: 2,
  /** Factors with no system behind them yet score this. */
  neutral: 50,
  /** Fraction of the gap to the target closed each year (annual until Game Weeks). */
  adjustment: 0.5,
  /** Routine random variation, ± points. Kept small (§4.4). */
  noise: 2,
} as const

/** Perceived Market Value = reference × weight + comparable × weight (§9.8). */
export const MARKET_VALUE = { referenceWeight: 0.7, comparableWeight: 0.3 } as const
