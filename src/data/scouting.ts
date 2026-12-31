import type { PlayerAttributes, Position } from '../types/people'

// PROVISIONAL scouting and evaluation numbers (Player Attributes & Perceptions §4-§7, Detailed
// Screens Draft 13 §4). All placeholders; the design calls its examples illustrative only.

export const SCOUTING = {
  /** Observation error at a certainty: sd = base + range × (1 − certainty/100)² (Draft 13 §4 example). */
  errorBase: 2,
  errorRange: 23,
  /** Character is harder to read than football. */
  characterErrorScale: 1.5,
  /** Persistent bias sd = biasBase + biasRange × (1 − skill/100). */
  biasBase: 2,
  /** What a look sees above this is eased toward 100, not cut off there (Jeff, Dec 18 and 28: no pile-up at 100). */
  easeAbove: 85,
  biasRange: 8,
  /** Depth levels: cumulative capacity cost and certainty band (preliminary … comprehensive). */
  levelCost: [0, 1, 3, 6, 10],
  levelCertainty: [[10, 25], [25, 45], [45, 65], [65, 85], [85, 95]] as [number, number][],
  /** Younger entrants carry less evidence (Draft 13 §4). */
  youngAge: 23,
  youngCertaintyPenalty: 5,
  /** Scouting department skill from the budget: low + range × √(budget/100). */
  skill: { low: 30, range: 50 },
  /** Yearly capacity = base + range × √(budget/100), in level-cost units. Baseline survives minimum investment. */
  capacity: { base: 6, range: 60 },
  /** Kept back for unexpected opportunities. */
  reserve: 0.15,
  /** An evaluator's own bias about a player he has never seen play fades as he learns, with his error; it counts in full from this error (rating points) up. */
  biasFullAt: 8,
}

/**
 * Skills a position uses a little but isn't judged on in a report (Jeff, Dec 28). Receivers share
 * their role with tight ends, and nearly every one would be faulted for his blocking.
 */
export const NOT_REPORTED: Partial<Record<Position, readonly (keyof PlayerAttributes)[]>> = { WR: ['runBlocking', 'strength'] }

/** Innovation effects (§9 proposed mapping; none of these innovations has another effect). */
export const SCOUTING_TECH = {
  /** Preliminary reports more reliable. */
  SCOUT_STANDARD: { preliminaryError: 0.8 },
  /** More evaluations from the same budget. */
  SCOUT_DATABASE: { capacity: 1.3 },
  /** Evidence interpreted better: less persistent bias. */
  ANALYTICS: { bias: 0.8 },
  /** Better access to evidence: less noise in season evidence. */
  FILM: { evidence: 0.8 },
}

/**
 * What a season teaches about a player (Jeff, Dec 31; PROVISIONAL). Each number is how far off, in
 * rating points, that way of watching him for a full season can be; opinions and evidence are
 * weighed by how sure each is. `change` is how much a player may really have changed in a year, so
 * nobody is ever certain: a coach settles near ±4 on a long-time starter, other clubs near ±6.
 * Before, a season added a few points of certainty and any injury or new coach took more away, so
 * a ten-year veteran was no better known than a rookie.
 */
export const EVIDENCE = {
  change: 3,
  /** His own coaches: practice, for everyone on the roster, and games, for as much as he plays. */
  practice: 12,
  games: 7,
  /** What the GM loses in reading his coaches' opinion, on top of how unsure they are. */
  coachReport: 6,
  /** Anyone watching from outside: other clubs, and the scouting department. */
  outside: 13,
}

/**
 * A season's play as a share of all there is to learn from one: reaching half at `half`
 * opportunities (a full-time starter has 600 or more; kickers and punters are counted by kicks).
 * `unrecorded` stands in for each season an established league's veterans played before the game began.
 */
export const EXPOSURE = { half: 150, halfKicks: 15, unrecorded: 0.5 }

/** Shared medical assessment (§7): facilities and medical technology improve it. */
export const MEDICAL = {
  /** Observation sd at facilities 0 and 100. */
  error: [12, 5] as [number, number],
  certainty: [25, 60] as [number, number],
  tech: { XRAY: 0.85, SPORTS_MEDICINE: 0.85, MRI: 0.8 } as Record<string, number>,
  techCertainty: 8,
  /** Yearly check-up on own players: share of the gap closed. */
  checkup: 0.3,
  /** Doubt a serious injury adds, in rating points, rising from nothing at `doubtFrom` severity to this at 1 (§7). Knocks and strains leave what is known of him alone. */
  injuryDoubt: 7,
  doubtFrom: 0.5,
}

/** Organizational Value (§3): placeholder adjustments on the perceived-capability scale. */
export const ORG_VALUE = {
  /** Pass weight in perceived capability: from roster philosophy; nothing while passing is illegal. */
  passWeight: [0.15, 0.65] as [number, number],
  importance: { QB: 1.08, RB: 1.03, WR: 1, TE: 1, OL: 0.98, DL: 0.98, EDGE: 1, LB: 1, DB: 1, K: 0.9, P: 0.85 } as Record<Position, number>,
  /** Depth: starters full value; backups count, less (backup value is not zero). */
  backup: -3,
  deep: -6,
  /**
   * PROVISIONAL (Jeff, Dec 28): what an evaluator adds for a young player's likely growth, from
   * his age and the Character he sees, the same way development really works. Not an upside
   * rating: nobody knows who will get there. The share of that growth counted at full Win Now, an
   * even balance and full Future.
   */
  growthShare: [0, 0.4, 0.8] as [number, number, number],
  /** Nobody looks further ahead than this many years. */
  growthYears: 4,
  /** Per year past the Decline Age. */
  agePerYear: -1,
  durabilityPerPoint: 0.08,
  durabilityNeutral: 60,
  characterPerPoint: 0.04,
  characterNeutral: 55,
  famePerPoint: 0.02,
  /**
   * PROVISIONAL (Jeff, Dec 18): Team Philosophy as a strong soft priority. A unit's players are
   * worth this much at a 0 share and at 100, and 1 at the league-default share between (linear on
   * each side). At 0 Special Teams a kicker is still worth signing, just economically.
   */
  unitWeight: { min: 0.7, max: 1.3 },
  /**
   * PROVISIONAL (Jeff, Dec 18): what an evaluator expects, not what he saw. A perception is pulled
   * toward the typical player at the position by how unsure it is (precision-weighted), so the
   * players a noisy first look happens to overrate don't crowd the top of every list. Never pulled
   * more than to this share of the way (keeps a first look meaningful). Was 0.35, which hid real
   * differences: a GM's view blends several looks, so it is about this reliable (Jeff, Dec 28).
   */
  shrinkMinWeight: 0.5,
}

/** Starters per primary position (1890 one-platoon: QB 1, RB 3, TE 2, OL 5). PLACEHOLDER until the engine lineup feeds depth. */
export const STARTERS: Record<Position, number> = { QB: 1, RB: 3, WR: 2, TE: 2, OL: 5, DL: 4, EDGE: 2, LB: 3, DB: 4, K: 1, P: 1 }

/**
 * Starters under unlimited substitution (two platoons, 11 a side): QB 1, RB 1, WR 3, TE 1, OL 5;
 * DL 2, EDGE 2, LB 3, DB 4; K and P. Matches the engine's passing-era slots. PLACEHOLDER as above.
 */
export const STARTERS_TWO_PLATOON: Record<Position, number> = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 2, EDGE: 2, LB: 3, DB: 4, K: 1, P: 1 }
