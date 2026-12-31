import type { PlayerAttributes } from '../types/people'
import type { ClimateType } from '../types/world'

// PROVISIONAL Football Simulation Engine constants (Detail - Football Simulation Engine, Dec 11
// 2026). Every coefficient here is a calibration input, not an approved formula: the design
// says "No illustrative numerical examples are approved production coefficients". Keep them in
// this one file so calibration has a single place to work.

/** Bump whenever a change would make the same seed and inputs produce a different game. */
export const ENGINE_VERSION = 11

type Weights = Partial<Record<keyof PlayerAttributes, number>>

// ---- Stage capabilities (§2): derived at play time from actual attributes; never stored ----

export const STAGE_WEIGHTS: Record<
  'runBlock' | 'passBlock' | 'runDisrupt' | 'passRush' | 'carry' | 'tackle' | 'coverage' | 'receive' | 'throwAccuracy' | 'throwPower' | 'security' | 'kickPower' | 'kickAccuracy' | 'returner',
  Weights
> = {
  runBlock: { runBlocking: 0.5, strength: 0.25, agility: 0.1, intelligence: 0.1, discipline: 0.05 },
  passBlock: { passBlocking: 0.55, strength: 0.2, agility: 0.1, intelligence: 0.15 },
  runDisrupt: { runDefense: 0.45, strength: 0.25, tackling: 0.1, agility: 0.1, intelligence: 0.1 },
  passRush: { passRush: 0.5, speed: 0.2, agility: 0.15, strength: 0.15 },
  carry: { ballCarrying: 0.3, speed: 0.25, agility: 0.25, strength: 0.1, intelligence: 0.1 },
  tackle: { tackling: 0.45, speed: 0.2, strength: 0.15, agility: 0.1, intelligence: 0.1 },
  coverage: { passCoverage: 0.45, speed: 0.25, agility: 0.15, intelligence: 0.15 },
  receive: { catching: 0.4, routeRunning: 0.25, speed: 0.2, agility: 0.15 },
  throwAccuracy: { passingAccuracy: 0.6, intelligence: 0.25, discipline: 0.15 },
  throwPower: { throwingPower: 0.8, strength: 0.2 },
  security: { ballCarrying: 0.6, discipline: 0.15, strength: 0.15, intelligence: 0.05, agility: 0.05 },
  kickPower: { kickingPower: 0.85, strength: 0.15 },
  kickAccuracy: { kickingAccuracy: 0.85, discipline: 0.15 },
  returner: { ballCarrying: 0.3, speed: 0.3, agility: 0.3, intelligence: 0.1 },
}

/** Sack security leans on Strength and Intelligence more (§8). */
export const SACK_SECURITY_WEIGHTS: Weights = { ballCarrying: 0.4, strength: 0.25, intelligence: 0.2, discipline: 0.15 }

/** Run-blocking weights by blocker rank (best perceived Run first); illustrative 35/25/20/12/8 for five, generalized to any count. */
export const RUN_BLOCK_RANK_DECAY = 0.72
/** Participants who are not the main matchup (backs and ends blocking, WR) count at this share. */
export const SUPPORT_BLOCK_SHARE = 0.5

// ---- Realized execution (§2, §3, §11): one draw per participant per play ----

/** Spread of a participant's realized execution around his effective capability (rating points). */
export const EXECUTION_SD = 10
/**
 * Rating-point gap that moves a matchup about halfway from neutral toward its extreme. Was 14;
 * 18 since players differ by more points (Jeff, Dec 28), which keeps teams about as close as before.
 */
export const STAGE_SCALE = 18
/** Runner versus containment moves the outcome up or down one bucket at most this often. */
export const RUNNER_BUCKET_SHIFT = 0.18

// ---- Rushing (§3) ----

/** Bucket edges (yards): loss, 0-1, 2-4, 5-9, 10-19, 20+. */
export const RUSH_BUCKETS: readonly [number, number][] = [[-5, -1], [0, 1], [2, 4], [5, 9], [10, 19], [20, 45]]
/** Illustrative opportunity distributions from the design (poor / average / excellent blocking). */
export const RUSH_SHAPES = {
  poor: [0.3, 0.35, 0.25, 0.08, 0.02, 0],
  average: [0.1, 0.2, 0.35, 0.25, 0.08, 0.02],
  excellent: [0.02, 0.08, 0.2, 0.4, 0.22, 0.08],
}
/** Long-run tail beyond 20 yards: exponential with this mean extra distance (before scaling). */
export const RUSH_TAIL_MEAN = 9
/** Short yardage (to go <= 2): reweights the buckets toward short gains (§3). Scaled by RUSH_SHORT_YARDAGE_EFFICIENCY. */
export const SHORT_YARDAGE_SHAPE = [0.55, 1, 1.4, 1.05, 0.85, 0.75]
/**
 * Mass momentum: blocking freedom above or below the level the baselines were measured under
 * (1890: 8) raises or lowers injury exposure. Neutral at the reference level.
 */
export const MASS_MOMENTUM_INJURY = { reference: 8, perLevel: 0.12 }

// ---- Passing (§3), only when legal ----

export const PASS_DEPTHS = {
  short: { air: 0.43, completion: 1.25, interception: 0.6, sack: 0.75 },
  medium: { air: 0.96, completion: 1, interception: 1, sack: 1 },
  deep: { air: 2.0, completion: 0.55, interception: 1.7, sack: 1.3 },
}
/**
 * Neutral run/pass split (§4), before team priority, adaptation and the scoreboard: base share at
 * passing freedom 1, plus per freedom step; long yardage adds, short yardage (2 or less) subtracts.
 */
export const PASS_SHARE = { base: 0.21, perFreedom: 0.035, longYardage: 0.2, shortYardage: -0.15 }
/**
 * How far the play-caller's run/pass tendency (0–100, 50 neutral) moves the pass share: the call
 * shifts by (tendency/100 − 0.5) × call; the defense reads the tendency at × read. Was 0.2 / 0.3
 * (Dec 14: raised to 0.4 / 0.6 so era-shaped coaching, COACH_PASS_TENDENCY_ANCHORS, can carry early
 * run-first play; engine version 7).
 */
export const COACH_PASS_EFFECT = { call: 0.4, read: 0.6 }
/** Share of the first-down distance still to go that makes a later down "long yardage". */
export const LONG_YARDAGE_SHARE = 0.8
/**
 * How often each depth is thrown: normally, and on long yardage (10+ to go) or when chasing the
 * game late. Shared by the play and the coach's value table so they agree.
 */
// Passes split about evenly between normal and long-yardage situations, giving roughly a third
// short, under half medium and a fifth deep; over that mix the air and completion factors average
// 1, so the mean intended depth is PASS_DEPTH_TENDENCY (catalog: mean intended air yards, not
// completed) and the league completion rate is PASS_COMPLETION_RATE.
export const PASS_DEPTH_MIX = {
  normal: { short: 0.5, medium: 0.38, deep: 0.12 },
  long: { short: 0.15, medium: 0.55, deep: 0.3 },
} as const
/** Rating-point gap (receiver's carrying against the tacklers) that halves or doubles yards after the catch. */
export const YAC_HALVING = 25
/**
 * Typical spread of the pass matchup score (z) from play to play: execution noise plus which
 * receiver and defender are involved and the teams' differences. Measured on 2026 rosters (about
 * 1.1); used so the league-average completion and interception rates stay at their baselines.
 */
export const PASS_MATCHUP_SD = 1.1
/** Logit sensitivity of completion and interception to the QB+receiver versus coverage matchup. */
export const PASS_MATCHUP_BETA = { completion: 0.8, interception: 0.7, sack: 0.9 }

// ---- Ball security (§8; Gameplay Baselines §3) ----

export const FUMBLE_CONTEXT = { rush: 1, catch: 0.8, kickoffReturn: 1.2, puntReturn: 1.5, interceptionReturn: 1.2, fumbleReturn: 1.2 }
/**
 * Fumbling team keeps the ball (Gameplay Baselines FUMBLE_RECOVERY_RATE notes). Raised Dec 12
 * (Jeff): modern football loses about 42% of fumbles (0.46 of 1.1 per team-game); was 0.475 /
 * 0.35 / 0.5 / 0.5, which lost about 55%.
 */
export const FUMBLE_RETAIN = { rush: 0.6, catch: 0.45, sack: 0.63, return: 0.63 }
/** Ball security rating-point gap that halves or doubles the fumble rate. */
export const SECURITY_HALVING = 25
/** Fatigue raises fumbles: multiplier 1 + this x (F - typical) / 100. */
export const FUMBLE_FATIGUE = { slope: 0.4, typical: 40 }
/** Return opportunity after a recovery: most fumble recoveries have little, interceptions more. */
export const RETURN_OPPORTUNITY = { fumble: 0.15, interception: 0.6 }
export const TURNOVER_RETURN_MEAN = { fumble: 4, interception: 9 }

// ---- Kicking (§9; Gameplay Baselines §4) ----

/** Snap and hold or drop-kick setback behind the line (yards). */
export const KICK_SETBACK = 7
/** Width of the field goal curve: yards over which success falls, by D50 (about 6.5 at the 1890 D50 of 25, 8.6 at the modern 60). */
export const KICK_CURVE_WIDTH = (d50: number) => 5 + 0.06 * d50
/** Kicking is less sensitive to fatigue than running and blocking (attribute sensitivity, §5). */
export const KICK_FATIGUE_SENSITIVITY = 0.5
/** Kicking rating points worth one yard of effective distance. */
export const KICK_POWER_YARDS_PER_POINT = 0.25
/** Specialist doing the other kicking duty (§9): 80% example. Non-specialists: no penalty while no specialist positions exist. */
export const OTHER_DUTY_FACTOR = 0.8
export const PUNT_SD = 7
export const KICKOFF_SD = 6
export const PUNT_OUTCOMES = { fairCatch: 0.18, outOfBounds: 0.1, onsideRecovery: 0.06, downed: 0.08 }
export const KICKOFF_OUT_OF_BOUNDS = 0.03
/** Rugby-style kickoff: the kicking team normally keeps the ball near midfield (§9). */
export const RUGBY_KICKOFF = { lossChance: 0.08, gainMean: 2, gainSd: 3, injuryExposure: 2.5 }
/** Scrimmage possession-recovery attempt: one play, this many yards to gain, from the touchback spot. */
export const SCRIMMAGE_RECOVERY_DISTANCE = 15
export const RETURN_SD_SHARE = 0.75
/** Rating points that double or halve a return, the chance of a long one, and what it adds on average. */
export const RETURN_SPREAD = { doubling: 40, breakaway: 0.04, breakawayMean: 25 }
/** Each club's best returners, whose average is the league's standard return man. */
export const RETURNERS_COMPARED = 4

// ---- Penalties (§7) ----

/** Category split of called infractions: procedural / competitive / safety-conduct. */
export const INFRACTION_SHARES = { procedural: 0.45, competitive: 0.45, safety: 0.1 }
/** Share of procedural infractions caught before the snap. */
export const PRE_SNAP_SHARE = 0.7
/** Yards by category at each PENALTY_SEVERITY band (1-3, 4-6, 7-10), plus possession forfeiture and ejection chances. */
export const PENALTY_TABLE = {
  low: { procedural: 5, competitive: 5, safety: 10, forfeit: 0, eject: 0 },
  mid: { procedural: 5, competitive: 10, safety: 15, forfeit: 0.02, eject: 0.05 },
  high: { procedural: 5, competitive: 5, safety: 25, forfeit: 0.08, eject: 0.15 },
}
/** Discipline rating points that halve or double a player's infraction rate. */
export const DISCIPLINE_HALVING = 30
/** Fatigue raises infractions: multiplier 1 + slope x (F - typical) / 100. */
export const PENALTY_FATIGUE = { slope: 0.3, typical: 40 }
/** Crowd: visitors' procedural infractions rise with occupancy and home share; subjective calls lean home. */
export const CROWD = { visitorProcedural: 0.3, subjectiveLean: 0.05 }

/** With replay adopted: share of erroneous rulings that get a formal review (abstract; no challenges, §7). */
export const REPLAY_ERROR_REVIEW_SHARE = 0.5

// ---- Clock and pace (§5; Gameplay Baselines §6) ----

export const PLAY_DURATION_BY_TYPE = { rush: 1, pass: 1.1, kick: 1.4, kneel: 0.6, return: 1.5 }
/** Live play time grows with yardage: seconds per yard gained beyond the first few. */
export const PLAY_SECONDS_PER_YARD = 0.12
export const PERIOD_BREAK_SECONDS = 120
export const TIMEOUT_SECONDS = 60
export const INJURY_STOPPAGE_SECONDS = 120
export const SCORE_STOPPAGE_SECONDS = 60
/** Clock burn uses this share of the play clock (or of 2 x baseline when unrestricted). */
export const TEMPO = { hurryUp: 0.45, hurryUpMinSeconds: 8, burn: 0.95, unrestrictedBurnFactor: 2 }
/** With a play clock, an offense in normal tempo snaps at least this many seconds before it runs out. Was 9 (Dec 12), which capped every 30- and 40-s clock at 31 s between plays whatever BETWEEN_PLAY_DURATION said; 2 since step 16c (Dec 13), with the 1983 and 2026 baselines set to the 31 s they played. */
export const SNAP_MARGIN = 2
/**
 * When the play clock starts (the rules model one number; the catalog calls the distinction
 * abstract). Clocks shorter than `endOfPlayMin` are read as starting when the ball is ready for
 * play, as the old 25- and 30-second clocks did, so the offense also has the spotting time
 * (`readySeconds`) before the count begins. The modern 40-second clock runs from the end of the
 * previous play. PROVISIONAL (Dec 12: 1920 ran ~89 plays per team-game with the margin taken
 * straight off a 25-second clock).
 */
export const PLAY_CLOCK_START = { endOfPlayMin: 35, readySeconds: 10 }
/** Chance a play ends out of bounds (matters for clock stoppages). */
export const OUT_OF_BOUNDS = { rush: 0.12, completion: 0.25, return: 0.2 }

// ---- Fatigue (§5; Gameplay Baselines §7, Fatigue Design Notes) ----

/** Workload per play by assigned role (current role, not primary position). */
export const WORKLOAD: Record<'QB' | 'RB' | 'WR' | 'TE' | 'OL' | 'DL' | 'EDGE' | 'LB' | 'DB' | 'K', number> = {
  QB: 0.6, RB: 1.2, WR: 1, TE: 1.05, OL: 1.1, DL: 1.3, EDGE: 1.25, LB: 1.15, DB: 1.1, K: 0.25,
}
/** Short-term fatigue added per play at workload 1 and average stamina (calibrated to 1890 iron-man late-game 60-75%). */
export const FATIGUE_PER_PLAY = 8.5
export const FATIGUE_FAST_SHARE = 0.65
export const FATIGUE_FAST_SECONDS = 45
export const FATIGUE_SLOW_SECONDS = 240
/** Stamina 50 = 1x load; each point lower adds 1%. */
export const STAMINA_LOAD_PER_POINT = 0.01
/** Accumulated fatigue's weight in combined fatigue (provisional). */
export const ACCUMULATED_WEIGHT = 0.5
/** Performance curve 1 - a (F/100)^2 and injury multiplier 1 + b (F/100)^2 (illustrative). */
export const FATIGUE_PERFORMANCE = 0.5
export const FATIGUE_INJURY = 2
/** Accumulated fatigue added per snap played (persists after the game; recovery is per elapsed day elsewhere). */
export const ACCUMULATED_PER_SNAP = 0.28
/** Heat above this (F) adds workload; humidity makes it worse. */
export const HEAT = { above: 80, perDegree: 0.012 }

// ---- Coaching (§4) ----

/** Tactician: up to this share of capability at the extremes, scaled by IN_GAME_COACHING_INFLUENCE. */
export const TACTICIAN_EFFECT = 0.04
export const COACHING_INFLUENCE = (level: number) => 0.25 + 0.075 * (level - 1)
/** Disciplinarian: infraction multiplier range at rating 0 and 100. */
export const DISCIPLINARIAN_RANGE: [number, number] = [1.15, 0.85]
/** Motivator: temporary capability boost after extended breaks, decaying per play. */
export const MOTIVATOR = { max: 0.03, decayPerPlay: 0.85 }
/**
 * A defense guessing wrong about run/pass loses this share of its stage strength. Guessing right
 * is the neutral state: the no-passing 1890 baseline already has defenses concentrating on the
 * rush, so a credible passing threat helps rushing only indirectly (Gameplay Baselines §1).
 */
export const DEFENSIVE_EMPHASIS = 0.12
/**
 * PROVISIONAL (Jeff, Dec 12: punting too rare): coaches are loss-averse on the last down. A
 * failed try counts this many times its shortfall against the best kick, and a missed field goal
 * this many times its shortfall against punting, so short yardage stays attractive, long yardage
 * in his own end becomes a punt and long field goals give way to punts. A candidate coach trait.
 */
export const LAST_DOWN_LOSS_AVERSION = 4
/**
 * PROVISIONAL (Dec 16): a conversion play is defended in a small space. Runs gain this share of
 * their usual yards (what the coach already expects near the goal) and passes are completed this
 * share as often, so a modern two-point try works about half the time (the NFL: about 48%). Was
 * played as an ordinary snap, which worked 72% of the time.
 */
export const CONVERSION_DEFENSE = { rushYards: 0.55, completion: 0.6 }
/**
 * PROVISIONAL: kick or play after a touchdown. The coach compares his chance of winning after
 * each, over the scoring still to come: a drive about every `driveSeconds`, ending in a touchdown
 * or a field goal this often (modern averages). Kicking is the custom, so going for it has to add
 * at least `caution` to his chance of winning.
 */
export const CONVERSION_CHOICE = { driveSeconds: 165, touchdown: 0.22, fieldGoal: 0.15, caution: 0.02 }
/** Game adaptation: plays needed before a coach trusts what he sees, and largest mix shift. */
export const ADAPTATION = { minSamples: 8, maxShift: 0.15 }
/** Noise among comparable final-down choices (points). */
export const DECISION_NOISE = 0.12

/** PROVISIONAL (GM & Coaching, Jeff Dec 13): how far a fully run- or pass-minded defensive staff shifts its read of the offense. */
export const DEFENSIVE_LEAN = 0.1
/** Coach's practice view of kicking skill: error sd at evaluation 0 and 100. */
export const KICKING_VIEW_SD: [number, number] = [14, 4]

// ---- Injuries (§6; Gameplay Baselines §8) ----

export const INJURY_ROLE_FACTOR: Record<keyof typeof WORKLOAD, number> = {
  QB: 0.8, RB: 1.25, WR: 1, TE: 1.05, OL: 1, DL: 1.1, EDGE: 1.05, LB: 1.1, DB: 0.95, K: 0.3,
}
/**
 * GAME_INJURY_RATE is the observed average; the individual multipliers (role, durability,
 * fatigue, context) redistribute risk, so their typical combined level is divided out. Calibrated
 * so the 1890 league's realized rate sits near the baseline.
 */
export const INJURY_EXPOSURE_NORMALIZER = 1.6
/** Return yards per level of Return Protection above or below 4, at the level the league started with. */
export const RETURN_PROTECTION_YARDS = { reference: 4, perLevel: 0.03 }
/** Returns carry elevated risk. */
export const RETURN_INJURY_FACTOR = 1.6
/** Durability: every this many points below 60 doubles the rate. */
export const DURABILITY_DOUBLING = 20
/** Severity windows (days): minor stays 0-6 (Jeff, Dec 11: a minor injury shouldn't normally cost the next game); others scale by INJURY_RECOVERY_DURATION. */
export const SEVERITY_DAYS: Record<'minor' | 'moderate' | 'serious' | 'major', [number, number]> = {
  minor: [0, 6], moderate: [7, 21], serious: [22, 90], major: [91, 365],
}
/** Minor injuries: share who leave the game; the rest may continue impaired. */
export const MINOR_LEAVES = 0.35
export const IMPAIRMENT = { minor: [0.05, 0.2] as [number, number] }
/** Permanent damage suggestions for the consumer to apply (§6): durability loss and physical attribute loss ranges. */
export const INJURY_DAMAGE = {
  durability: { minor: 0.5, moderate: 1.5, serious: 3, major: 6 },
  physical: { serious: [0, 3] as [number, number], major: [2, 7] as [number, number] },
}
/**
 * Career-ending injuries as a forced-retirement risk (TRIAL, Jeff Dec 11), not an automatic
 * flag: a serious or major injury gives a chance the player retires when he recovers, weighed
 * by his age against his position's Decline Age, his Durability and whether a football career
 * is still worth it (Talent Pool career attractiveness; 50 = no better than ordinary work).
 * Base = CAREER_ENDING_INJURY_RATE for a major injury at the Decline Age, Durability 50 and
 * attractiveness 50. Catastrophic outcomes are separate. The decision itself belongs at
 * recovery (step B); the engine reports the risk and the harness samples it.
 */
export const RETIREMENT_RISK = {
  seriousShare: 0.1,
  perYearPastDecline: 0.15,
  ageFactor: [0.35, 2.5] as [number, number],
  durabilityHalving: 25,
  attractivenessHalving: 50,
  factorLimits: [0.5, 2] as [number, number],
  max: 0.9,
}
/** Catastrophic incidents (death or severe permanent disability): rare, per player-snap, before exposure multipliers. The 1890 game's rate. */
export const CATASTROPHIC_PER_PLAYER_SNAP = 6e-7
export const CATASTROPHIC_DEATH_SHARE = 0.4
/**
 * PROVISIONAL (Jeff, Dec 14: three deaths and a crippling in three seasons from 1983). Safer
 * rules and better equipment make catastrophic outcomes rarer, and deaths a smaller share of
 * them. The rate halves every `contactSafetyHalving` points of Contact Safety above 1 and falls
 * by `perEquipmentLevel` per Protective Equipment level above 1; the death share falls by
 * `deathPerEquipmentLevel` per level. Rule values 1890 / 1983 / 2026 (CS 1/45/85, PE 1/5/9) give
 * rate × 1 / 0.19 / 0.04 and death share 40% / 33% / 27%: about one catastrophic injury in eight
 * seasons of a 28-team league in 1983, one in thirty in 2026.
 */
export const CATASTROPHIC_SAFETY = { contactSafetyHalving: 25, perEquipmentLevel: 0.9, deathPerEquipmentLevel: 0.95 }

// ---- Win probability, drama and highlights (§13, §15) ----

/** Final margin spread in touchdowns per sqrt(fraction of game left). */
export const WP_SIGMA_TDS = 2.2
/** Pregame strength: rating points of team capability worth one touchdown over a full game. */
export const STRENGTH_POINTS_PER_TD = 6
export const HIGHLIGHTS = { min: 8, max: 15, longGainFraction: 0.18, wpSwing: 0.12 }
/** Injuries expected to keep a player out at least this many days are mandatory highlights. */
export const MANDATORY_INJURY_DAYS = 7

// ---- Weather (temporary generator from climate and date; Jeff, Dec 11) ----

/** Monthly mean temperature (F), Jan..Dec, and chance of precipitation on a game day. */
export const CLIMATE: Record<ClimateType, { temp: number[]; precip: number[]; humidity: number; windMean: number }> = {
  northernContinental: { temp: [18, 22, 33, 46, 58, 68, 73, 71, 62, 50, 37, 24], precip: [0.3, 0.28, 0.3, 0.32, 0.33, 0.3, 0.28, 0.27, 0.28, 0.28, 0.3, 0.32], humidity: 0.5, windMean: 11 },
  temperateContinental: { temp: [28, 32, 42, 53, 63, 72, 76, 74, 67, 55, 44, 33], precip: [0.32, 0.3, 0.33, 0.34, 0.34, 0.3, 0.28, 0.27, 0.26, 0.27, 0.3, 0.32], humidity: 0.6, windMean: 10 },
  mountain: { temp: [30, 33, 40, 48, 57, 67, 73, 71, 62, 50, 38, 30], precip: [0.15, 0.16, 0.2, 0.22, 0.24, 0.18, 0.22, 0.22, 0.16, 0.15, 0.15, 0.15], humidity: 0.2, windMean: 9 },
  pacificNorthwest: { temp: [41, 44, 48, 52, 58, 63, 68, 68, 63, 54, 46, 41], precip: [0.6, 0.55, 0.55, 0.48, 0.38, 0.28, 0.12, 0.14, 0.24, 0.42, 0.6, 0.62], humidity: 0.7, windMean: 8 },
  mediterranean: { temp: [55, 57, 59, 62, 65, 69, 74, 75, 73, 68, 61, 55], precip: [0.2, 0.2, 0.17, 0.1, 0.04, 0.01, 0, 0, 0.02, 0.06, 0.12, 0.18], humidity: 0.3, windMean: 8 },
  hotHumid: { temp: [55, 59, 66, 72, 79, 84, 86, 86, 82, 74, 65, 58], precip: [0.3, 0.3, 0.28, 0.25, 0.27, 0.35, 0.4, 0.4, 0.33, 0.22, 0.25, 0.3], humidity: 1, windMean: 9 },
  hotDry: { temp: [55, 59, 64, 71, 80, 90, 94, 93, 87, 75, 63, 55], precip: [0.1, 0.1, 0.08, 0.04, 0.02, 0.02, 0.12, 0.14, 0.07, 0.06, 0.06, 0.1], humidity: 0.1, windMean: 8 },
  southernTemperate: { temp: [43, 47, 55, 63, 71, 78, 81, 80, 74, 64, 54, 46], precip: [0.32, 0.3, 0.32, 0.28, 0.28, 0.3, 0.32, 0.3, 0.25, 0.22, 0.27, 0.3], humidity: 0.8, windMean: 9 },
  semiAridContinental: { temp: [28, 33, 42, 51, 61, 72, 78, 76, 66, 53, 40, 30], precip: [0.12, 0.13, 0.18, 0.22, 0.27, 0.25, 0.22, 0.2, 0.16, 0.14, 0.12, 0.12], humidity: 0.35, windMean: 13 },
}
/**
 * PROVISIONAL (Stadium & Facilities review decision 2): artificial turf. It takes away this share
 * of rain and snow's effect on ball security and passing (no muddy field; the catalog's TURF
 * value), and early turf raises the game injury rate by this much.
 */
export const TURF = { wetShareRemoved: 0.6, injury: 1.1 }

export const WEATHER_EFFECTS = {
  /** Fumble rate multipliers when wet. */
  fumble: { rain: 1.3, heavyRain: 1.6, snow: 1.3 },
  /** Kick distance lost per mph of wind and accuracy multiplier when wet. */
  kickWindYardsPerMph: 0.15,
  kickWet: 0.92,
  passWet: 0.9,
}
