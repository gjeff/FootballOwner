import type { GameDate, PlayerAttributes } from './people'

// Evaluation data (Player Attributes & Perceptions §4). Perceptions are persisted on their own,
// so hidden development never leaks into them; only new evidence moves them.

export type Evaluator = 'scout' | 'gm' | 'coach'

/** One evaluator's opinion of one player. */
export interface Perception {
  /** Perceived Pass and Run capability (offense and defense combined while one-platoon). */
  pass: number
  run: number
  character: number
  /** 0-100 confidence in the assessment, not guaranteed correctness. */
  certainty: number
  /** Depth reached: 0 preliminary … 4 comprehensive. Scouting cost goes by level. */
  level: number
  /** HIDDEN persistent misjudgment carried into every new look. Never shown. */
  bias: { pass: number; run: number; character: number }
  /** Last meaningful evaluation. */
  date: GameDate
  /** Cached at reassessment so live attribute changes can't leak through report text (§8). */
  strengths: (keyof PlayerAttributes)[]
  weakness: keyof PlayerAttributes | null
}

/** A franchise's knowledge of one player: each evaluator's view plus the shared medical view (§4, §7). */
export interface OrganizationView {
  scout?: Perception
  gm?: Perception
  coach?: Perception
  durability: number
  medicalCertainty: number
}

export interface ScoutingCapacity {
  year: number
  total: number
  used: number
  /** The year's first-look inputs, frozen when the scouting year starts (see FirstLook). */
  look?: FirstLook
}

/**
 * What a franchise's first look at a player (preliminary report and medical view) depends on,
 * fixed for the League Year at its start. Bare first looks at unsigned players aren't saved; they
 * are regenerated from these and the player's own fixed draws, so the same report comes back
 * every time it is looked at during the year (Jeff, Dec 12), however the budgets, facilities or
 * technology change in the meantime.
 */
export interface FirstLook {
  date: GameDate
  scoutBiasSd: number
  /** Preliminary error multiplier (technology and difficulty) on the certainty-based base error. */
  preliminaryErrorFactor: number
  medicalSd: number
  medicalCertainty: number
}

export interface ScoutingState {
  /** franchise id → player id → view. Sparse: only players a franchise has reason to know. */
  views: Record<string, Record<string, OrganizationView>>
  capacity: Record<string, ScoutingCapacity>
}
