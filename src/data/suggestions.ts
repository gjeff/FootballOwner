// PROVISIONAL: Franchise Management Suggestions (Owner Interaction §8). Advice from the owner's
// own employees, fans and players, carried by the news and pointing to an existing screen. Never
// a rating, never a penalty for ignoring it, never an interruption. Numbers are placeholders.

export const SUGGESTIONS = {
  /** Expected suggestions a League Year (the design proposes one to three). */
  perYear: 2,
  /** Years before the same kind of suggestion can come up again. */
  cooldownYears: 3,
} as const

/**
 * Thresholds against the league average (other franchises), on the 0-100 settings. A season
 * counts as poor below `poorRecord` winning percentage.
 */
export const SUGGESTION_TRIGGERS = {
  poorRecord: 0.5,
  badRecord: 0.4,
  budgetGap: 8,
  allocationGap: 20,
  policyGap: 10,
  unhappyPlayers: 50,
  veryUnhappyPlayers: 45,
} as const
