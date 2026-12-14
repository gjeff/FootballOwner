// Gameplay Baselines (Detail - Gameplay Baselines; Master Gameplay Baselines Catalog Draft 14).
// The catalog's 1890, 1920, 1966, 1983 and 2026 columns, PROVISIONAL and uncalibrated. Passing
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

/**
 * Draft 17's 1933 column: 1933 NFL league totals (Pro Football Reference) and the 1930s rows of the
 * catalog's research sheets. A 1933 start plays under it until rule and innovation effects can
 * carry the 1890 column forward. Targets: the catalog's 1933 Targets sheet.
 */
export const BASELINES_1933: GameplayBaselines = {
  RUSH_AVG_GAIN: 3.3,
  RUSH_GAIN_VARIABILITY: 1, // catalog "Moderate"
  RUSH_SHORT_YARDAGE_EFFICIENCY: 1,
  PASS_COMPLETION_RATE: 0.355,
  PASS_INTERCEPTION_RATE: 0.151,
  PASS_SACK_RATE: 0.095,
  PASS_SACK_LOSS: 8.5,
  PASS_DEPTH_TENDENCY: 11.5,
  PASS_YAC: 4,
  PASS_YAC_VARIABILITY: 1, // catalog TBD
  FUMBLE_RATE: 0.04,
  FUMBLE_RECOVERY_RATE: 0.5,
  FIELD_GOAL_ACCURACY: 0.85,
  FIELD_GOAL_DISTANCE_EFFECT: 34,
  KICK_BLOCK_RATE: 0.055,
  PUNT_DISTANCE: 39.8,
  PUNT_BLOCK_RATE: 0.018,
  PUNT_RETURN_EFFICIENCY: 9.5,
  KICKOFF_DISTANCE: 52,
  KICKOFF_RETURN_EFFICIENCY: 19.5,
  POSSESSION_RECOVERY_RATE: 0.22,
  POSSESSION_RECOVERY_RATE_PROTECTED: 0.075, // inactive in 1933 (no protected kickoff); 1890 value
  OFFENSIVE_INFRACTION_RATE: 0.04,
  DEFENSIVE_INFRACTION_RATE: 0.03,
  SPECIAL_TEAMS_INFRACTION_RATE: 0.023,
  OFFICIATING_DETECTION_RATE: 0.75,
  OFFICIATING_ERROR_RATE: 0.022,
  PENALTY_ADMINISTRATION_DURATION: 25,
  // Replay is inactive in 1933; the 1890 placeholders stand.
  REPLAY_REVIEW_DURATION: 195,
  REPLAY_REVIEW_RATE: 0.02,
  REPLAY_CORRECTION_RATE: 0.3,
  PLAY_DURATION: 4.5,
  BETWEEN_PLAY_DURATION: 28,
  PLAY_FATIGUE: 1,
  IN_GAME_RECOVERY: 0.8,
  POST_GAME_RECOVERY: 0.3,
  GAME_INJURY_RATE: 0.54,
  PRACTICE_INJURY_RATE: 10,
  INJURY_SEVERITY: [0.42, 0.3, 0.17, 0.11],
  INJURY_RECOVERY_DURATION: 1.5,
  CAREER_ENDING_INJURY_RATE: 0.3,
}

/**
 * Draft 14's 1966 column (Super Bowl Era): 1966 NFL + AFL league totals (Pro Football Reference)
 * and the 1960s rows of the catalog's research sheets. A 1966 start plays under it until rule and
 * innovation effects can carry the 1890 column forward. Targets: the catalog's 1966 Targets sheet.
 */
export const BASELINES_1966: GameplayBaselines = {
  RUSH_AVG_GAIN: 3.9,
  RUSH_GAIN_VARIABILITY: 1, // catalog "Moderate–Higher": the distribution shape is still to calibrate
  RUSH_SHORT_YARDAGE_EFFICIENCY: 1,
  PASS_COMPLETION_RATE: 0.5,
  PASS_INTERCEPTION_RATE: 0.053,
  PASS_SACK_RATE: 0.083,
  PASS_SACK_LOSS: 8.4,
  PASS_DEPTH_TENDENCY: 10.5,
  PASS_YAC: 4.6,
  PASS_YAC_VARIABILITY: 1.3, // step 16a: 1966 completions averaged 13.4 yds (NFL) and longer in the AFL
  FUMBLE_RATE: 0.03,
  FUMBLE_RECOVERY_RATE: 0.5,
  FIELD_GOAL_ACCURACY: 0.95,
  FIELD_GOAL_DISTANCE_EFFECT: 37, // step 16b (Jeff): 1966 NFL made 49% from 30-39 and 33% from 40-49
  KICK_BLOCK_RATE: 0.038,
  PUNT_DISTANCE: 42.5,
  PUNT_BLOCK_RATE: 0.009,
  PUNT_RETURN_EFFICIENCY: 8.4,
  KICKOFF_DISTANCE: 60,
  KICKOFF_RETURN_EFFICIENCY: 22.1,
  POSSESSION_RECOVERY_RATE: 0.19,
  POSSESSION_RECOVERY_RATE_PROTECTED: 0.075, // inactive in 1966 (no protected kickoff); 1890 value
  OFFENSIVE_INFRACTION_RATE: 0.058,
  DEFENSIVE_INFRACTION_RATE: 0.044,
  SPECIAL_TEAMS_INFRACTION_RATE: 0.043,
  OFFICIATING_DETECTION_RATE: 0.85,
  OFFICIATING_ERROR_RATE: 0.02,
  PENALTY_ADMINISTRATION_DURATION: 23,
  // Replay is inactive in 1966; the 1890 placeholders stand.
  REPLAY_REVIEW_DURATION: 195,
  REPLAY_REVIEW_RATE: 0.02,
  REPLAY_CORRECTION_RATE: 0.3,
  PLAY_DURATION: 4.8,
  BETWEEN_PLAY_DURATION: 34, // step 16b (Jeff); in effect since the step 16c snap margin
  PLAY_FATIGUE: 1,
  IN_GAME_RECOVERY: 0.9,
  POST_GAME_RECOVERY: 0.32,
  GAME_INJURY_RATE: 0.53,
  PRACTICE_INJURY_RATE: 9,
  INJURY_SEVERITY: [0.46, 0.28, 0.15, 0.11],
  INJURY_RECOVERY_DURATION: 1.35,
  CAREER_ENDING_INJURY_RATE: 0.22,
}

/**
 * Draft 12's 1983 column (Start of the Modern Era): 1983 league totals (Pro Football Reference)
 * and the 1980s rows of the catalog's research sheets. A 1983 start plays under it until rule and
 * innovation effects can carry the 1890 column forward. Targets: the catalog's 1983 Targets sheet.
 */
export const BASELINES_1983: GameplayBaselines = {
  RUSH_AVG_GAIN: 4.1,
  RUSH_GAIN_VARIABILITY: 1, // catalog "Moderate–Higher": the distribution shape is still to calibrate
  RUSH_SHORT_YARDAGE_EFFICIENCY: 1,
  PASS_COMPLETION_RATE: 0.57,
  PASS_INTERCEPTION_RATE: 0.044,
  PASS_SACK_RATE: 0.075,
  PASS_SACK_LOSS: 7.6,
  PASS_DEPTH_TENDENCY: 8.7,
  PASS_YAC: 5.1,
  PASS_YAC_VARIABILITY: 1, // catalog TBD
  FUMBLE_RATE: 0.026, // Jeff, Dec 13: 2.8% ran a little high (≈ 2.0 fumbles per team-game)
  FUMBLE_RECOVERY_RATE: 0.5,
  FIELD_GOAL_ACCURACY: 0.96,
  FIELD_GOAL_DISTANCE_EFFECT: 47,
  KICK_BLOCK_RATE: 0.026,
  PUNT_DISTANCE: 41.8,
  PUNT_BLOCK_RATE: 0.007,
  PUNT_RETURN_EFFICIENCY: 8.9,
  KICKOFF_DISTANCE: 64,
  KICKOFF_RETURN_EFFICIENCY: 20.3,
  POSSESSION_RECOVERY_RATE: 0.18,
  POSSESSION_RECOVERY_RATE_PROTECTED: 0.075, // inactive in 1983 (no protected kickoff); 1890 value
  // Jeff, Dec 13: about 5.2 penalties per team-game against 1983's 6.25; all three raised ~20%, split kept.
  OFFENSIVE_INFRACTION_RATE: 0.072,
  DEFENSIVE_INFRACTION_RATE: 0.055,
  SPECIAL_TEAMS_INFRACTION_RATE: 0.054,
  OFFICIATING_DETECTION_RATE: 0.85,
  OFFICIATING_ERROR_RATE: 0.015,
  PENALTY_ADMINISTRATION_DURATION: 22,
  // Replay is inactive in 1983 (booth review from 1986); the 1890 placeholders stand.
  REPLAY_REVIEW_DURATION: 195,
  REPLAY_REVIEW_RATE: 0.02,
  REPLAY_CORRECTION_RATE: 0.3,
  PLAY_DURATION: 4.9,
  BETWEEN_PLAY_DURATION: 31, // step 16c: the 31 s the engine already played (snap margin 9 capped the catalog value)
  PLAY_FATIGUE: 1,
  IN_GAME_RECOVERY: 0.95,
  POST_GAME_RECOVERY: 0.35,
  GAME_INJURY_RATE: 0.52,
  PRACTICE_INJURY_RATE: 8,
  INJURY_SEVERITY: [0.47, 0.28, 0.15, 0.1], // Jeff, Dec 13: fewer major injuries (was 45/28/15/12)
  INJURY_RECOVERY_DURATION: 1.2,
  CAREER_ENDING_INJURY_RATE: 0.18,
}

/**
 * Draft 10's 2026 column (Into the Future start), mostly the catalog's modern reference checked
 * against 2025 league results. A 2026 start plays under it until rule and innovation effects can
 * carry the 1890 column to modern football (Draft 10 Read Me: "2026 use").
 */
export const BASELINES_2026: GameplayBaselines = {
  RUSH_AVG_GAIN: 4.4,
  RUSH_GAIN_VARIABILITY: 1, // catalog "Higher": the modern distribution shape is still to calibrate
  RUSH_SHORT_YARDAGE_EFFICIENCY: 1,
  PASS_COMPLETION_RATE: 0.65,
  PASS_INTERCEPTION_RATE: 0.022,
  PASS_SACK_RATE: 0.066,
  PASS_SACK_LOSS: 6.4,
  PASS_DEPTH_TENDENCY: 7.7,
  PASS_YAC: 5.5,
  PASS_YAC_VARIABILITY: 1, // catalog TBD
  FUMBLE_RATE: 0.015,
  FUMBLE_RECOVERY_RATE: 0.5,
  FIELD_GOAL_ACCURACY: 0.99,
  FIELD_GOAL_DISTANCE_EFFECT: 60,
  KICK_BLOCK_RATE: 0.015,
  PUNT_DISTANCE: 46.8,
  PUNT_BLOCK_RATE: 0.005,
  PUNT_RETURN_EFFICIENCY: 9.2,
  KICKOFF_DISTANCE: 64,
  KICKOFF_RETURN_EFFICIENCY: 25.4,
  POSSESSION_RECOVERY_RATE: 0.2,
  POSSESSION_RECOVERY_RATE_PROTECTED: 0.07,
  // Draft 10 says 5.5% / 4.0%; raised Dec 12 (Jeff: penalties ran ~4.3 per team-game against
  // 5.5-6.5) pending a catalog update.
  OFFENSIVE_INFRACTION_RATE: 0.068,
  DEFENSIVE_INFRACTION_RATE: 0.05,
  SPECIAL_TEAMS_INFRACTION_RATE: 0.055,
  OFFICIATING_DETECTION_RATE: 0.9,
  OFFICIATING_ERROR_RATE: 0.005,
  PENALTY_ADMINISTRATION_DURATION: 20,
  REPLAY_REVIEW_DURATION: 85,
  REPLAY_REVIEW_RATE: 0.02, // catalog TBD: keep the 1890 placeholder until calibrated (~1-2 reviews a game)
  REPLAY_CORRECTION_RATE: 0.85,
  PLAY_DURATION: 5.6,
  BETWEEN_PLAY_DURATION: 31, // step 16c: the 31 s the engine already played (snap margin 9 capped the catalog value)
  PLAY_FATIGUE: 1,
  IN_GAME_RECOVERY: 1,
  POST_GAME_RECOVERY: 0.4,
  GAME_INJURY_RATE: 0.5,
  PRACTICE_INJURY_RATE: 6,
  INJURY_SEVERITY: [0.5, 0.27, 0.13, 0.1],
  INJURY_RECOVERY_DURATION: 1,
  CAREER_ENDING_INJURY_RATE: 0.1,
}

/**
 * Draft 11's 1920 column (Start of the NFL), from the 1920s rows of the catalog's research
 * sheets. A 1920 start plays under it until rule and innovation effects can carry the 1890
 * column forward (Draft 11 Read Me: "1920 use"). Targets: the catalog's 1920 Targets sheet.
 */
export const BASELINES_1920: GameplayBaselines = {
  RUSH_AVG_GAIN: 3.2,
  RUSH_GAIN_VARIABILITY: 1, // catalog "Moderate": the distribution shape is still to calibrate
  RUSH_SHORT_YARDAGE_EFFICIENCY: 1,
  PASS_COMPLETION_RATE: 0.35,
  PASS_INTERCEPTION_RATE: 0.145,
  PASS_SACK_RATE: 0.105,
  PASS_SACK_LOSS: 9.2,
  PASS_DEPTH_TENDENCY: 12.3,
  PASS_YAC: 4,
  PASS_YAC_VARIABILITY: 1, // catalog TBD
  FUMBLE_RATE: 0.045,
  FUMBLE_RECOVERY_RATE: 0.5,
  FIELD_GOAL_ACCURACY: 0.8,
  FIELD_GOAL_DISTANCE_EFFECT: 32,
  KICK_BLOCK_RATE: 0.065,
  PUNT_DISTANCE: 38.5,
  PUNT_BLOCK_RATE: 0.025,
  PUNT_RETURN_EFFICIENCY: 9,
  KICKOFF_DISTANCE: 50,
  KICKOFF_RETURN_EFFICIENCY: 18,
  POSSESSION_RECOVERY_RATE: 0.25,
  POSSESSION_RECOVERY_RATE_PROTECTED: 0.075, // inactive in 1920 (no protected kickoff); 1890 value
  OFFENSIVE_INFRACTION_RATE: 0.035,
  DEFENSIVE_INFRACTION_RATE: 0.028,
  SPECIAL_TEAMS_INFRACTION_RATE: 0.02,
  OFFICIATING_DETECTION_RATE: 0.7,
  OFFICIATING_ERROR_RATE: 0.025,
  PENALTY_ADMINISTRATION_DURATION: 25,
  // Replay is inactive in 1920; the 1890 placeholders stand.
  REPLAY_REVIEW_DURATION: 195,
  REPLAY_REVIEW_RATE: 0.02,
  REPLAY_CORRECTION_RATE: 0.3,
  PLAY_DURATION: 4.4,
  BETWEEN_PLAY_DURATION: 26,
  PLAY_FATIGUE: 1,
  IN_GAME_RECOVERY: 0.8,
  POST_GAME_RECOVERY: 0.3,
  GAME_INJURY_RATE: 0.55,
  PRACTICE_INJURY_RATE: 10,
  INJURY_SEVERITY: [0.4, 0.3, 0.18, 0.12],
  INJURY_RECOVERY_DURATION: 1.6,
  CAREER_ENDING_INJURY_RATE: 0.35,
}

/** Catalog columns by start year. A game uses the latest column at or before its start year. */
export const BASELINE_COLUMNS: readonly (readonly [number, GameplayBaselines])[] = [
  [1890, BASELINES_1890],
  [1920, BASELINES_1920],
  [1933, BASELINES_1933],
  [1966, BASELINES_1966],
  [1983, BASELINES_1983],
  [2026, BASELINES_2026],
]
