// PROVISIONAL: how rule proposals are offered (Draft 13 §8). About three meaningful proposals a
// year, spread through the season, not a quota. Every number is a placeholder for tuning.

export const PROPOSALS = {
  /** Expected offers per League Year, spread across phases by their share of the calendar. */
  perYear: 3,
  /** Most proposals waiting on the League Rules screen at once. */
  maxOpen: 5,
  /** Years before a rejected or lapsed proposal can be offered again. */
  cooldownYears: 3,
  /** An unanswered proposal lapses after this many League Years. */
  lapseYears: 2,
  /**
   * Weighting by real-life date under Real-World events: around its historical year it is most
   * likely; long before, rare; after, still possible. Made-Up and No events weight all proposals
   * alike, so histories diverge.
   */
  historical: { near: 6, nearYears: 5, after: 2, before: 0.25 },
} as const
