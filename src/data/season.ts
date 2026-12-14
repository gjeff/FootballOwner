// PROVISIONAL Game Week orchestration constants (Football Simulation Engine §14; Gameplay
// Baselines §7-§8). Calibration inputs, not approved formulas.

/** Practice sessions per in-season week (equivalent exposures for PRACTICE_INJURY_RATE). */
export const PRACTICE_SESSIONS_PER_WEEK = 3
/** CONTACT_PRACTICE_RESTRICTIONS workload multipliers (Gameplay Baselines PRACTICE_FATIGUE notes: 1/.75/.5/.25). */
export const CONTACT_PRACTICE: Record<string, number> = { Unrestricted: 1, Moderate: 0.75, Limited: 0.5, 'No Full Contact': 0.25 }
/** Practice injuries skew minor: minor / moderate / serious / major. */
export const PRACTICE_SEVERITY: [number, number, number, number] = [0.55, 0.3, 0.1, 0.05]
/** Accumulated fatigue added per in-season practice session at full contact. */
export const PRACTICE_FATIGUE_PER_SESSION = 2

/** Attendance on the day: the demand estimate times weather (no same-game circularity, §13). */
export const ATTENDANCE_WEATHER = { rain: 0.88, heavyRain: 0.75, snow: 0.82, coldBelow: 25, cold: 0.9 }
/** A neutral-site championship draws this multiple of the better finalist's usual crowd; each finalist keeps 40% of the gate (Rules §9). */
export const CHAMPIONSHIP_CROWD = 1.2
/**
 * PROVISIONAL: how game importance (IMPORTANCE) draws a crowd, as a multiple of an ordinary game's
 * demand, interpolated between [importance, multiple] points. The regular season averages about 1,
 * so the yearly projections hold. Below 1 it is a share of an ordinary crowd (preseason about 40%);
 * above 1 more people want in, which fills a stadium that isn't already full (see gameCrowd).
 */
export const ATTENDANCE_IMPORTANCE: [number, number][] = [[0.15, 0.4], [0.4, 0.93], [0.75, 1.07], [1, 1.5]]
/**
 * PROVISIONAL: the economy's pull on crowds. Each point of real growth above or below normal moves
 * demand by `perPoint` points, within `limits` (a depression empties seats even at lower prices).
 */
export const ATTENDANCE_ECONOMY = { perPoint: 2, limits: [0.75, 1.08] as [number, number] }
export const CHAMPIONSHIP_GATE_SHARE = 0.4

/** Game importance (frozen before the week's games): regular season rises toward the end; postseason is 1. */
export const IMPORTANCE = { regularStart: 0.4, regularEnd: 0.75, preseason: 0.15, postseason: 1 }

/** Physical attribute shares of a permanent loss from a serious or major injury. */
export const PHYSICAL_LOSS_SHARES = { speed: 0.35, agility: 0.3, strength: 0.2, stamina: 0.15 }
/** Injury severity as a 0-1 number for the medical reassessment (reassessAfterInjury). */
export const SEVERITY_WEIGHT = { minor: 0.2, moderate: 0.5, serious: 0.8, major: 1 }
