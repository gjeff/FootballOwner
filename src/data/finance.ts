// Finance tuning. Only what the world already needs is here; the rest of the first draft's
// finance tuning arrives with the finance port (step 5). Every number is a placeholder.

export const MARKET = {
  /** How strongly local spending (ticket prices, concessions) follows real income. */
  spendingElasticity: 0.8,
  /** How strongly pay follows real income. 1 = in step with the economy's wages. */
  wageElasticity: 1,
  /** A market fan (outside the home metro) is worth this much of a metro fan to media and sponsors. */
  marketAudienceWeight: 0.3,
}
