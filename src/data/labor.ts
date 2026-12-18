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

/**
 * PROVISIONAL (Jeff, Dec 18): what a position pays, relative to the others, once football is
 * two-platoon (unlimited substitution): roughly the NFL's pay for starters by position, so a
 * top punter never asks more than a starting quarterback. Normalized over the league's roster
 * template, so the salary pool is unchanged; it only moves money between positions. One-platoon
 * football pays everyone on ability alone.
 */
export const POSITION_PAY: Record<string, number> = {
  QB: 1.8, EDGE: 1.25, WR: 1.15, OL: 1.05, DL: 1.05, DB: 1, LB: 0.9, TE: 0.85, RB: 0.85, K: 0.45, P: 0.4,
}

// ---- Strikes and Lost Trust (Labor Relations §14-23, Rules §6) ----
// PLACEHOLDERS (Jeff, Dec 9: start with placeholder numbers). Every value is to be calibrated.

export const STRIKE = {
  /** Labor Relations below this counts as a poor year (§15.4 illustrates 10). */
  poorRelations: 25,
  /** Poor years in a row (counting this one) before a strike can start. */
  poorYearsNeeded: 2,
  /** Collective leverage needed (0-100). */
  minBargainingPower: 15,
  /** Yearly chance once eligible, plus this much per further poor year, up to the cap. */
  baseChance: 0.15,
  perExtraPoorYear: 0.1,
  maxChance: 0.6,
  /** Before players organize (UNIONIZATION) strikes are possible but rarer (Draft 14). */
  unorganizedFactor: 0.25,
  /** Share of players who walk out (§16.1). */
  participation: 0.9,
  /**
   * Weekly settlement chance (§22.3): rises as relations recover toward `settleRelations`,
   * with the target above current (players see improvements coming) and with unpaid weeks;
   * leverage makes players hold out.
   */
  settle: {
    base: 0.02,
    settleRelations: 35,
    perRelationsPoint: 0.01,
    perTargetPoint: 0.006,
    perUnpaidWeek: 0.03,
    bargainingDrag: 0.1,
    max: 0.9,
  },
  /**
   * A concession package (Rules §6): accepted with this chance from how far it lifts Target
   * Labor Relations, plus the pressure of unpaid weeks. One offer a Game Week.
   */
  package: { perTargetPoint: 0.05, perUnpaidWeek: 0.03, max: 0.95 },
  /**
   * League fans and new-fan attraction per game played during a strike (§21.2): unaffiliated
   * league fans drift away faster and fewer new ones arrive, for the following year.
   */
  popularity: { attritionPerGame: 0.12, acquisitionPerGame: 0.05, maxAcquisitionLoss: 0.8 },
} as const

export const LOST_TRUST = {
  /** Per point of Target Labor Relations taken away by an enacted rule change. */
  persistentPerPoint: 0.5,
  temporaryPerPoint: 1,
  /** Share of the temporary part that fades each year. */
  temporaryDecay: 0.3,
  /** Taking back a strike concession within this many years costs this much more. */
  concessionYears: 5,
  concessionMultiplier: 2,
} as const

/**
 * How each employment rule bears on players' working conditions (§6.5, §13.2): points added to
 * the conditions part of Target Labor Relations (neutral 50) relative to the 1890 rulebook.
 * Schedule length has no direct effect (Draft 11). Placeholder sizes.
 */
export const RULE_LABOR_EFFECTS: Record<string, (v: number | string | boolean | null) => number> = {
  MINIMUM_SALARY: (v) => (typeof v === 'number' ? Math.min(15, 6 + 2 * (v - 1)) : 0),
  SALARY_CAP: (v) => (typeof v === 'number' ? Math.min(0, -10 + 0.15 * (v - 50)) : 0),
  SALARY_FLOOR: (v) => (typeof v === 'number' ? 4 + 0.1 * v : 0),
  MAXIMUM_PLAYER_SALARY: (v) => (typeof v === 'number' ? Math.min(0, -6 + 0.3 * (v - 10)) : 0),
  PLAYER_PENSION_CONTRIBUTION: (v) => (typeof v === 'number' ? Math.min(15, 2 * v) : 0),
  FREE_AGENCY: (v) => ({ Reserve: -10, Limited: -2, 'Service-Based': 3 })[String(v)] ?? 0,
  CONTRACT_GUARANTEES: (v) => ({ 'Season Guaranteed': 5, 'Fully Guaranteed': 10 })[String(v)] ?? 0,
  CONTACT_SAFETY: (v) => (typeof v === 'number' ? Math.min(10, 0.1 * (v - 1)) : 0),
  PROTECTIVE_EQUIPMENT: (v) => (typeof v === 'number' ? v - 1 : 0),
  PLAYER_TRADING: (v) => ({ 'Consent Required': -1, Unrestricted: -3 })[String(v)] ?? 0,
  DRAFT_FORMAT: (v) => (v && v !== 'None' ? -4 : 0),
  CONTACT_PRACTICE_RESTRICTIONS: (v) => ({ Moderate: 1, Limited: 2, 'No Full Contact': 3 })[String(v)] ?? 0,
}

/**
 * Player Bargaining Power (§10.4-10.5), PLACEHOLDERS. Major changes come from events
 * (UNIONIZATION +10) and employment rules; a small yearly drift comes from professionalization:
 * how player pay compares with what workers earn generally.
 */
export const BARGAINING = {
  /** Points a year at pay equal to national average earnings, scaled by the pay ratio (capped). */
  driftPerYear: 0.5,
  maxPayRatio: 1.5,
  /**
   * Employment-rule leverage, relative to the 1890 rules (unrestricted movement): the difference
   * is added to Bargaining Power when a change is enacted.
   */
  rules: {
    FREE_AGENCY: { Unrestricted: 0, 'Service-Based': -2, Limited: -5, Reserve: -10 } as Record<string, number>,
    PLAYER_TRADING: { Prohibited: 0, 'Consent Required': -1, Unrestricted: -2 } as Record<string, number>,
    DRAFT_FORMAT: { None: 0 } as Record<string, number>,
  },
  /** A draft limits where incoming players can sign. */
  draftPenalty: -3,
} as const