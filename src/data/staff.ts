import type { CoachAttribute, GmAttribute, StaffRole } from '../types/people'

// PROVISIONAL numbers for General Management & Coaching (Draft 1, Dec 12 2026; Jeff's review
// answers Dec 13). The design leaves exact modifiers, curves, consensus updates, shortlist weights,
// severance and tenure rates to development and playtesting: everything here is a balancing
// placeholder, centralized so it can be tuned without touching mechanics.

/** Offense/Defense Specialty (§4.5, §5.6): zero-sum focus (Jeff). Held inside these bounds. */
export const SPECIALTY = {
  min: 10,
  max: 90,
  /**
   * Strength of the tilt: an ability counts (1 ± k·(specialty − 50)/50) on each side, so a
   * balanced coach and a specialist have the same average. 70 → ×1.2 offense, ×0.8 defense;
   * 90 → ×1.4, ×0.6. (Jeff, Dec 13: 0.2 left offensive coaches good enough to top DC lists.)
   */
  k: 0.5,
  /** New candidates: spread around balanced (Jeff, Dec 13: most coaches specialize early). */
  initialSd: 20,
}

/** Combining HC and coordinator contributions once coordinators exist (§6). */
export const BLEND = {
  /** Player Evaluation: HC share; the rest is the applicable coordinator's. */
  evaluationHc: 0.8,
  /** Other coaching attributes. */
  otherHc: 0.6,
  /** Play selection: the coordinator has the greater say on his unit's tendency (§5.7). */
  tendencyHc: 0.35,
}

/** A head coaching job no one holds (mid-season vacancy with no coordinator to step up): an abstract stand-in. */
export const STAND_IN_COACH = 35

/** Industry Consensus (§3, §7). */
export const CONSENSUS = {
  /** Observation error behind a consensus, as a share of its ± uncertainty. */
  errorShare: 0.6,
  /** Starting uncertainty (± points) for a 27-year-old with no named career; less for older candidates (Jeff: a 50-year-old is better known). */
  initial: { atEntryAge: 20, entryAge: 27, perYearOlder: 0.3, min: 9 },
  /** Each named season narrows it, down to the floor. */
  perNamedSeason: 0.85,
  floor: 4,
  /** End of season, named employees: reputation from results (Jeff: option b), points per unit of (win% − .500). */
  reputationPerWinPct: 10,
  championBonus: 2.5,
  /** How much each attribute takes of the role's reputation shift (relevance). */
  relevance: {
    GM: { evaluation: 1, scoutingOperations: 0.4, negotiation: 0.4, rosterManagement: 1 },
    HC: { evaluation: 0.7, development: 1, tactician: 1, motivator: 1, disciplinarian: 0.7 },
    OC: { evaluation: 0.5, development: 1, tactician: 1, motivator: 0.5, disciplinarian: 0.4 },
    DC: { evaluation: 0.5, development: 1, tactician: 1, motivator: 0.5, disciplinarian: 0.4 },
  } as Record<StaffRole, Record<string, number>>,
  /** Disciplinarian is also read from the team's penalties: points per 10% fewer penalties than the league. */
  penaltiesPerTenPct: 1.2,
  /** Real evidence leaking into the consensus each year: share of the gap to the actual value closed. */
  pullNamed: 0.12,
  pullUnattached: 0.06,
  noiseSd: 1,
}

/** A recommender's persistent personal reading of Consensus (§13.1, Jeff Dec 13): sd per attribute. */
export const READ_BIAS_SD = 6

/** Shortlist profiles (§13): weights over Consensus. Illustrative numbers only. */
export const PROFILES = {
  GM: {
    best: { evaluation: 0.4, rosterManagement: 0.3, scoutingOperations: 0.2, negotiation: 0.1 },
    alternative: { rosterManagement: 0.45, negotiation: 0.25, evaluation: 0.2, scoutingOperations: 0.1 },
  } as Record<'best' | 'alternative', Record<GmAttribute, number>>,
  HC: {
    best: { tactician: 0.25, development: 0.25, motivator: 0.2, evaluation: 0.15, disciplinarian: 0.15 },
    alternative: { motivator: 0.3, disciplinarian: 0.3, development: 0.2, tactician: 0.1, evaluation: 0.1 },
  } as Record<'best' | 'alternative', Record<CoachAttribute, number>>,
  coordinator: {
    best: { tactician: 0.35, development: 0.35, evaluation: 0.15, motivator: 0.075, disciplinarian: 0.075 },
    alternative: { development: 0.5, evaluation: 0.2, tactician: 0.2, motivator: 0.1, disciplinarian: 0 },
  } as Record<'best' | 'alternative', Record<CoachAttribute, number>>,
  /** Best Value: profile score less this many points per doubling of the demand over the role's standard salary. */
  valuePerDoubling: 8,
  /** Young Candidate: profile score plus this many points per year younger than `youthPivot`. */
  youthPerYear: 0.6,
  youthPivot: 45,
}

/** Salaries (§11), real 2000 dollars before era overhead. */
export const SALARY = {
  /** The role's standard salary, for a candidate whose consensus profile is 50. */
  base: { GM: 64_000, HC: 96_000, OC: 48_000, DC: 48_000 } as Record<StaffRole, number>,
  /** Demand doubles for every this many points of consensus profile above 50 (halves below). */
  pointsPerDoubling: 25,
  /** Market Value Adjustment: share of a positive gap to market value closed each year; never cut. */
  marketShare: 0.25,
  /** Tenure Premium: extra yearly growth per consecutive year in the role, up to the cap. Compounds. */
  tenurePerYear: 0.003,
  tenureCap: 0.03,
}

/** Dismissal (§11.2): severance as a multiple of the current annual salary. */
export const SEVERANCE = 1

/** AI owners' dismissals (Jeff, Dec 13): pressure from recent results, owner temperament. */
export const AI_DISMISSAL = {
  /** Win% judged over this many recent seasons in the job. */
  seasons: 3,
  /** Chance = base + slope × (threshold − recent win%), never above cap. */
  base: 0.02,
  threshold: 0.45,
  slope: 1.6,
  cap: 0.7,
  /** First seasons in the job count for less. */
  graceSeasons: 2,
  graceFactor: 0.3,
  /** GMs and coordinators are judged more patiently. */
  gmFactor: 0.5,
  coordinatorFactor: 0.4,
  /** Owner temperament (finance archetypes). */
  temperament: { shrewd: 0.9, steady: 0.7, bigSpender: 1.3, pennyPincher: 0.8, reckless: 1.6 } as Record<string, number>,
}

/** AI owners' choice from their shortlist (§13.2): follow the recommendation this often; cost sensitivity by temperament. */
export const AI_HIRING = {
  followSuggestion: 0.55,
  /** Points of profile score given up per doubling of salary demand. */
  costPerDoubling: { shrewd: 6, steady: 8, bigSpender: 2, pennyPincher: 14, reckless: 3 } as Record<string, number>,
  judgmentSd: 4,
}

/** Annual development (§9) on top of Talent Pool STAFF: specialty and tendency drift. */
export const STAFF_DEVELOPMENT = {
  /** Specialty points a year toward the side he gains experience on (or toward balance for an HC). */
  specialtyDrift: 1,
  /** Pass/Run and defensive tendencies wander slowly. */
  tendencyDriftSd: 1,
  /** Motivator and Disciplinarian are more stable: share of the normal growth they get. */
  stableShare: 0.4,
}

/** Coaching effects outside the game engine. */
export const COACHING_EFFECTS = {
  /** Player development multiplier: ± this at Development 0/100 (§5.2). */
  development: 0.12,
  /** And ± this for Coaching Support a full 50 points away from the league's average budget. */
  support: 0.08,
  /** Disciplinarian: extra yearly Discipline growth for a player at the extremes (§5.5). */
  disciplineGrowth: 0.4,
  /** Final-down decision noise at Tactician 0 / 100 (× the engine's DECISION_NOISE). */
  decisionNoise: [1.5, 0.5] as [number, number],
}

/** GM effects (§4). */
export const GM_EFFECTS = {
  /** Scouting Operations: up to this much more scouting from the same budget. */
  scoutingOperations: 0.15,
  /**
   * STAND-IN Roster Management until Player Acquisition: each GM's hidden positional valuations
   * err by up to this share (sd) of the league's positional importance, less with better
   * Roster Management.
   */
  positionalErrorSd: 0.08,
}

/** Coach and GM views of players (§4.1, §5.1; Jeff Dec 13). */
export const STAFF_LOOK = {
  /** Persistent bias sd by evaluation skill: base + range × (1 − skill/100). Large enough to matter over a season. */
  biasBase: 2,
  biasRange: 9,
  /** Coaches' first look at a player who joins them (practice): certainty band; it firms up with each season. */
  coachCertainty: [25, 40] as [number, number],
  /** GM's own look. */
  gmCertainty: [30, 45] as [number, number],
  /** GM's blend of his own look with the reports he reads (own players / others). */
  gmOwn: { withCoach: 0.4, coach: 0.35, scout: 0.25, external: 0.5 },
}

/**
 * PROVISIONAL (Dec 14, Jeff): the average run/pass play-calling tendency of coaches entering the
 * game, by year (bell sd 14, 5–95, as before). Early coaches were run-first: the pass was new and the
 * ball still fat. Existing coaches keep their own tendency (it only wanders), so the league's
 * play calling drifts toward passing as new coaches arrive. Neutral (50) from the 1960s.
 */
export const COACH_PASS_TENDENCY_ANCHORS: [number, number][] = [[1920, 33], [1933, 33], [1966, 50]]
