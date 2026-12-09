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

/** Budgets grow with the sport: little organized scouting or support staff in 1890. */
export const BUDGET_ANCHORS: Record<'coachingSupportBudget' | 'scoutingBudget', Anchor[]> = {
  // The first draft's scouting curve.
  scoutingBudget: [[1890, 5], [1920, 15], [1960, 40], [2000, 55]],
  // Provisional: assistants and conditioning staff professionalize on the same path.
  coachingSupportBudget: [[1890, 5], [1920, 15], [1960, 40], [2000, 55]],
}

/** How far AI franchises vary around the defaults (standard deviations, 0-100 scale). */
export const AI_SETTINGS_SPREAD = {
  offenseShare: 8,
  specialTeamsShare: 3,
  philosophy: 8,
  preference: 12,
  budget: 12,
}
