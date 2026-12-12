import type { Anchor } from '@/engine/util/interpolate'

// PROVISIONAL Team Settings defaults (approved for the baseline implementation, Dec 2026).
// The design wants league baselines derived from the current rules and Gameplay Baselines;
// until that environment exists these stand in. Every value here is a tuning placeholder.

/** The league default for a new franchise: the player's starting point and the AI's center. */
export const TEAM_SETTINGS_DEFAULTS = {
  allocation: { offense: 45, defense: 45, specialTeams: 10 },
  // 1890 defaults: run-heavy football with no forward pass. To be derived from the rules in
  // force and Gameplay Baselines rather than the calendar year.
  offensivePhilosophy: 15,
  defensivePhilosophy: 15,
  winNowVsFuture: 50,
  depthVsStarPower: 50,
}

/**
 * Budgets grow with the sport: little organized scouting or support staff in 1890. Values are on
 * the squared spending curve, chosen to buy the same spend as the earlier defaults did (scouting
 * 5/15/40/55 on a ^1.3 curve; Coaching Support 5/15/40/55 linear), so the curve change alone
 * didn't move franchise budgets.
 */
export const BUDGET_ANCHORS: Record<'coachingSupportBudget' | 'scoutingBudget', Anchor[]> = {
  // 2026 (Into the Future §7.3): the 1890→2000 trend continued.
  scoutingBudget: [[1890, 14], [1920, 29], [1960, 55], [2000, 68], [2026, 70]],
  coachingSupportBudget: [[1890, 22], [1920, 39], [1960, 63], [2000, 74], [2026, 76]],
}

/**
 * PROVISIONAL: offensive and defensive philosophy defaults by start year until they are derived
 * from the rules in force. A 2026 league passes on most downs (about 58% of plays).
 */
export const PHILOSOPHY_ANCHORS: Anchor[] = [[1890, 15], [2026, 55]]

/** How far AI franchises vary around the defaults (standard deviations, 0-100 scale). */
export const AI_SETTINGS_SPREAD = {
  offenseShare: 8,
  specialTeamsShare: 3,
  philosophy: 8,
  preference: 12,
  budget: 12,
}
