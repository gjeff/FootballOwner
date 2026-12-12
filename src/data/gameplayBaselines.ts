// Gameplay Baselines (Detail - Gameplay Baselines; Master Gameplay Baselines Catalog Draft 9).
// The catalog's 1890 column and modern reference, PROVISIONAL and uncalibrated. Passing
// baselines are inactive in 1890; the catalog's "early target" values apply once passing is
// legal. Effective baselines will later move with innovations and rule effects (catalog Rule
// Effects and Innovation Effects tabs); until that mapping exists the engine reads the 1890
// column (see engine/sim/rules.ts, simBaselines).

export interface GameplayBaselines {
  RUSH_AVG_GAIN: number
  /** Spread multiplier around the mean (1 = the shape the 1890 targets were checked against). */
  RUSH_GAIN_VARIABILITY: number
  RUSH_SHORT_YARDAGE_EFFICIENCY: number
  PASS_COMPLETION_RATE: number
  PASS_INTERCEPTION_RATE: number
  PASS_SACK_RATE: number
  PASS_SACK_LOSS: number
  PASS_DEPTH_TENDENCY: number
  PASS_YAC: number
  PASS_YAC_VARIABILITY: number
  /** Neutral rushing fumble probability (fraction). */
  FUMBLE_RATE: number
  FUMBLE_RECOVERY_RATE: number
  FIELD_GOAL_ACCURACY: number
  FIELD_GOAL_DISTANCE_EFFECT: number
  KICK_BLOCK_RATE: number
  PUNT_DISTANCE: number
  PUNT_BLOCK_RATE: number
  PUNT_RETURN_EFFICIENCY: number
  KICKOFF_DISTANCE: number
  KICKOFF_RETURN_EFFICIENCY: number
  /** Traditional onside recovery; protected kickoffs use the lower figure. */
  POSSESSION_RECOVERY_RATE: number
  POSSESSION_RECOVERY_RATE_PROTECTED: number
  OFFENSIVE_INFRACTION_RATE: number
  DEFENSIVE_INFRACTION_RATE: number
  SPECIAL_TEAMS_INFRACTION_RATE: number
  OFFICIATING_DETECTION_RATE: number
  OFFICIATING_ERROR_RATE: number
  PENALTY_ADMINISTRATION_DURATION: number
  REPLAY_REVIEW_DURATION: number
  REPLAY_REVIEW_RATE: number
  REPLAY_CORRECTION_RATE: number
  PLAY_DURATION: number
  BETWEEN_PLAY_DURATION: number
  PLAY_FATIGUE: number
  IN_GAME_RECOVERY: number
  POST_GAME_RECOVERY: number
  GAME_INJURY_RATE: number
  /** Practice injuries per 1,000 equivalent exposures (sessions). */
  PRACTICE_INJURY_RATE: number
  /** Minor / moderate / serious / major, summing to 1. */
  INJURY_SEVERITY: [number, number, number, number]
  INJURY_RECOVERY_DURATION: number
  /** Forced-retirement chance after a major injury for a typical player (see RETIREMENT_RISK in data/sim.ts). */
  CAREER_ENDING_INJURY_RATE: number
}

export const BASELINES_1890: GameplayBaselines = {
  RUSH_AVG_GAIN: 2.5,
  RUSH_GAIN_VARIABILITY: 1,
  RUSH_SHORT_YARDAGE_EFFICIENCY: 1,
  // Inactive in 1890; early targets for when passing becomes legal.
  PASS_COMPLETION_RATE: 0.3,
  PASS_INTERCEPTION_RATE: 0.175,
  PASS_SACK_RATE: 0.12,
  PASS_SACK_LOSS: 10,
  PASS_DEPTH_TENDENCY: 13.5,
  PASS_YAC: 3.5,
  PASS_YAC_VARIABILITY: 1,
  FUMBLE_RATE: 0.055,
  FUMBLE_RECOVERY_RATE: 0.5,
  FIELD_GOAL_ACCURACY: 0.7,
  FIELD_GOAL_DISTANCE_EFFECT: 25,
  KICK_BLOCK_RATE: 0.09,
  PUNT_DISTANCE: 35,
  PUNT_BLOCK_RATE: 0.04,
  PUNT_RETURN_EFFICIENCY: 8,
  KICKOFF_DISTANCE: 45,
  KICKOFF_RETURN_EFFICIENCY: 15,
  POSSESSION_RECOVERY_RATE: 0.2,
  POSSESSION_RECOVERY_RATE_PROTECTED: 0.075,
  OFFENSIVE_INFRACTION_RATE: 0.025,
  DEFENSIVE_INFRACTION_RATE: 0.025,
  SPECIAL_TEAMS_INFRACTION_RATE: 0.015,
  OFFICIATING_DETECTION_RATE: 0.55,
  OFFICIATING_ERROR_RATE: 0.04,
  PENALTY_ADMINISTRATION_DURATION: 25,
  REPLAY_REVIEW_DURATION: 195,
  REPLAY_REVIEW_RATE: 0.02,
  REPLAY_CORRECTION_RATE: 0.3,
  PLAY_DURATION: 4.5,
  BETWEEN_PLAY_DURATION: 20,
  PLAY_FATIGUE: 1,
  IN_GAME_RECOVERY: 0.7,
  POST_GAME_RECOVERY: 0.25,
  GAME_INJURY_RATE: 0.6,
  PRACTICE_INJURY_RATE: 12,
  // Catalog 1890: 35/30/20/15. TRIAL (Jeff, Dec 11): somewhat fewer major injuries.
  INJURY_SEVERITY: [0.38, 0.32, 0.2, 0.1],
  INJURY_RECOVERY_DURATION: 1.8,
  CAREER_ENDING_INJURY_RATE: 0.45,
}
