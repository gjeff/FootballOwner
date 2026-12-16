import type { GameplayBaselines } from '@/data/gameplayBaselines'
import type { RuleId } from '@/types/game'

// PROVISIONAL: what each rule does to the football (Master Gameplay Baselines Catalog, Rule
// Effects tab). The catalog names what each rule should change but gives no sizes; the sizes here
// are placeholders for tuning. The simulation (engine/rules/effects.ts) and the impact shown on a
// proposal both come from this table, so a proposal can't promise something the game doesn't do.
//
// How the sizes were chosen: adopting every real-life change from 1890 to 2026 should move the 1890
// baselines part of the way to the 2026 ones, rarely past them. Better athletes, coaching and
// innovations account for the rest.
//
// Effects count from the rulebook the league's start year has in the catalog, because that year's
// baselines already include it: a league that changes nothing plays exactly as it did before.

type BaselineTarget = Exclude<keyof GameplayBaselines, 'INJURY_SEVERITY'>

/** Things a rule can move that aren't baselines. 1 = no change. */
export interface RuleAdjustments {
  /** Injury exposure from mass play: MASS_MOMENTUM_INJURY at the start year's Blocking Freedom, then rule changes. */
  massInjury: number
  /** Return yards: RETURN_PROTECTION_YARDS at the start year's level (rule changes move the return baselines). */
  returnYards: number
  /** Serious and major injuries as a share of all injuries. */
  seriousShare: number
  /** Punts ending in a fair catch. */
  fairCatch: number
  /** Injuries to the returner. */
  returnerInjury: number
  /** Injuries on kickoff returns, on top of returnerInjury. */
  kickoffInjury: number
  /** Injuries to the quarterback on passing plays. */
  qbInjury: number
  /** Crowds at home games. */
  attendance: number
  /** What broadcasters pay a franchise for local television. */
  localTvValue: number
  /** What broadcasters pay for any televised football. */
  tvValue: number
  /** Fans won by a franchise's own televised games in its home metro. */
  localTvExposure: number
  /** Seconds of commercial breaks added to each game, beyond the start year's (additive; 0 = no change). */
  commercialSeconds: number
}
export const NEUTRAL_ADJUSTMENTS: RuleAdjustments = {
  massInjury: 1, returnYards: 1, seriousShare: 1, fairCatch: 1, returnerInjury: 1, kickoffInjury: 1, qbInjury: 1, attendance: 1, localTvValue: 1, tvValue: 1, localTvExposure: 1, commercialSeconds: 0,
}

export type EffectTarget = BaselineTarget | keyof RuleAdjustments
/** Change per step, compounding: 0.03 = 3% more for each step up, and the reverse for each step down. */
export type EffectSizes = Partial<Record<EffectTarget, number>>

/** Number rules: the effect of raising the rule by `step`. */
export const RULE_EFFECTS: Record<RuleId, { step: number; sizes: EffectSizes }> = {
  // ---- Offense and defense ----
  BLOCKING_FREEDOM: {
    step: 1,
    sizes: { RUSH_AVG_GAIN: 0.03, RUSH_SHORT_YARDAGE_EFFICIENCY: 0.03, PASS_SACK_RATE: -0.04, PASS_YAC: 0.015, OFFENSIVE_INFRACTION_RATE: -0.04, massInjury: 0.12 },
  },
  PASSING_FREEDOM: { step: 1, sizes: { PASS_COMPLETION_RATE: 0.03, PASS_INTERCEPTION_RATE: -0.04, PASS_SACK_RATE: -0.03 } },
  RECEIVER_CONTACT: { step: 1, sizes: { PASS_COMPLETION_RATE: 0.025, PASS_INTERCEPTION_RATE: -0.05, PASS_DEPTH_TENDENCY: -0.02, PASS_YAC: 0.01, DEFENSIVE_INFRACTION_RATE: 0.04 } },
  FORMATION_RESTRICTIONS: {
    step: 1,
    // The catalog lists rushing, passing and procedural fouls. The injury effect is added here:
    // these rules were written to stop mass plays.
    sizes: { RUSH_AVG_GAIN: -0.01, RUSH_SHORT_YARDAGE_EFFICIENCY: -0.03, PASS_COMPLETION_RATE: -0.005, OFFENSIVE_INFRACTION_RATE: 0.03, massInjury: -0.02 },
  },
  PRE_SNAP_MOTION: { step: 1, sizes: { RUSH_AVG_GAIN: 0.01, PASS_COMPLETION_RATE: 0.01, PASS_YAC: 0.01 } },
  /** A narrower strip between the hash marks leaves more room on the short side. */
  HASH_MARK_WIDTH: { step: 10, sizes: { RUSH_AVG_GAIN: -0.004, PASS_COMPLETION_RATE: -0.003 } },
  FIELD_WIDTH: { step: 5, sizes: { RUSH_AVG_GAIN: 0.02, PASS_COMPLETION_RATE: 0.015, PASS_YAC: 0.02 } },
  PLAYERS_ON_FIELD: { step: 1, sizes: { RUSH_AVG_GAIN: -0.03, PASS_COMPLETION_RATE: -0.015, PASS_YAC: -0.02 } },
  /** The standard game ball; kicking balls and tees are TEMPLATE_EFFECTS. */
  FOOTBALL_DESIGN: { step: 1, sizes: { PASS_COMPLETION_RATE: 0.015, PASS_INTERCEPTION_RATE: -0.04, FUMBLE_RATE: -0.05 } },

  // ---- Returns and officiating ----
  RETURN_PROTECTION: {
    step: 1,
    sizes: { KICKOFF_RETURN_EFFICIENCY: 0.03, PUNT_RETURN_EFFICIENCY: 0.03, SPECIAL_TEAMS_INFRACTION_RATE: 0.03, fairCatch: 0.12, returnerInjury: -0.08 },
  },
  // Detection works on the fouls still missed, so each extra official adds less (catalog: diminishing returns).
  OFFICIAL_COUNT: { step: 1, sizes: { OFFICIATING_DETECTION_RATE: 0.15, OFFICIATING_ERROR_RATE: -0.08 } },
  OFFICIATING_TECHNOLOGY: {
    step: 1,
    sizes: { OFFICIATING_DETECTION_RATE: 0.05, OFFICIATING_ERROR_RATE: -0.12, REPLAY_REVIEW_DURATION: -0.15, REPLAY_CORRECTION_RATE: 0.2, PENALTY_ADMINISTRATION_DURATION: -0.02 },
  },

  // ---- Safety. Catastrophic injuries (CATASTROPHIC_SAFETY) and labor relations are separate. ----
  CONTACT_SAFETY: {
    step: 10,
    sizes: { GAME_INJURY_RATE: -0.025, seriousShare: -0.03, RUSH_AVG_GAIN: 0.015, PASS_YAC: 0.01, FUMBLE_RATE: -0.025, DEFENSIVE_INFRACTION_RATE: 0.02, SPECIAL_TEAMS_INFRACTION_RATE: 0.02 },
  },
  PROTECTIVE_EQUIPMENT: { step: 1, sizes: { GAME_INJURY_RATE: -0.01, seriousShare: -0.02 } },
  QB_PROTECTION: { step: 1, sizes: { qbInjury: -0.06, PASS_SACK_RATE: -0.015, DEFENSIVE_INFRACTION_RATE: 0.02 } },

  // ---- Broadcasting ----
  COMMERCIAL_BREAKS: { step: 1, sizes: { tvValue: 0.04, commercialSeconds: 100 } },
}

/** Options rules: multipliers for each option, relative to each other. */
export const OPTION_EFFECTS: Record<RuleId, Record<string, Partial<Record<EffectTarget, number>>>> = {
  /** The protected kickoff keeps the return but not the running start. */
  KICKOFF_FORMAT: { Protected: { KICKOFF_RETURN_EFFICIENCY: 1.15, kickoffInjury: 0.65 } },
  HOME_BLACKOUT: {
    'No Blackouts': {},
    'Conditional Blackouts': { attendance: 1.03, localTvValue: 0.85, localTvExposure: 0.85 },
    'Home Market Blackouts': { attendance: 1.06, localTvValue: 0.6, localTvExposure: 0.6 },
  },
}

/**
 * Proposals that do something more specific than their rule's rating: these effects apply (once)
 * instead of the rating's while the change is in the rulebook.
 */
export const TEMPLATE_EFFECTS: Record<string, EffectSizes> = {
  LIMIT_PASS_DISTANCE: { PASS_DEPTH_TENDENCY: -0.12, PASS_COMPLETION_RATE: 0.02, PASS_YAC: -0.03 },
  REMOVE_PASS_DISTANCE_LIMIT: { PASS_DEPTH_TENDENCY: 0.12, PASS_COMPLETION_RATE: -0.01, PASS_YAC: 0.03 },
  LIBERALIZE_THROWAWAY: { PASS_SACK_RATE: -0.1, PASS_INTERCEPTION_RATE: -0.05, OFFENSIVE_INFRACTION_RATE: -0.01 },
  PASSER_BEHIND_LINE: { PASS_SACK_RATE: -0.06, PASS_COMPLETION_RATE: 0.04, PASS_INTERCEPTION_RATE: -0.04 },
  ALLOW_EXTENDED_HANDS: { PASS_SACK_RATE: -0.1, PASS_COMPLETION_RATE: 0.01, RUSH_AVG_GAIN: 0.01, OFFENSIVE_INFRACTION_RATE: -0.05 },
  ALLOW_DOWNFIELD_BLOCKING: { PASS_YAC: 0.06, RUSH_AVG_GAIN: 0.02, massInjury: 0.03 },
  // Abolishing the fair catch all but ends it: more returns, more of them by men who can't see the hit coming.
  KICK_018: { fairCatch: -0.95, returnerInjury: 0.35 },
  KICK_019: { fairCatch: 19, returnerInjury: -0.2593 },
  // Kicking balls and tees touch only kicks; a separate kicking ball changes nothing until it can be prepared.
  KBALL_INTRO: {},
  KBALL_PREP: { FIELD_GOAL_ACCURACY: 0.01, FIELD_GOAL_DISTANCE_EFFECT: 0.06 },
  KICKING_TEES: { FIELD_GOAL_ACCURACY: 0.02, FIELD_GOAL_DISTANCE_EFFECT: 0.05, KICKOFF_DISTANCE: 0.04 },
}

/** Where a baseline stops, however many rules push it. */
export const BASELINE_LIMITS: Partial<Record<BaselineTarget, [number, number]>> = {
  PASS_COMPLETION_RATE: [0.15, 0.72], PASS_INTERCEPTION_RATE: [0.01, 0.25], PASS_SACK_RATE: [0.02, 0.2],
  FIELD_GOAL_ACCURACY: [0.4, 0.99], OFFICIATING_DETECTION_RATE: [0.3, 0.97], REPLAY_CORRECTION_RATE: [0, 0.9], REPLAY_REVIEW_DURATION: [45, 400],
}
