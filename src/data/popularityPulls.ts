// The Helping and Hurting lists under the popularity charts (Jeff, Dec 31). PROVISIONAL: only what is
// worth telling an owner and how to word it. The effects themselves are in data/popularity.ts.

export const PULLS = {
  /** Smallest yearly effect worth listing, as a share of today's fans, and the most listed on each side. */
  least: 0.0015, most: 5,
  medium: 0.005, big: 0.02,
  /** Fame from which a player is named as a reason people come. */
  star: 35,
  /** How far from half his games a club must have won over the years to be known for winning or losing. */
  streak: 0.05,
  /** Below this share of the area's league fans without a team, there are few left to win over. */
  fewOpen: 0.35,
  /** A new club is news for this many seasons. */
  newSeasons: 4,
  /** Share of a folded club's fans the league loses, near enough (FOLD_LEAGUE_LOSS). */
  foldLoss: 0.75,
  /** A league is near its natural size at this share of the saturation point, and covers the country when this share of football fans live near a club. */
  full: 0.9, covered: 0.45,
  /** Years after an event ends that its lasting effect is still put down to it. */
  eventYears: 5,
  /** Enjoyment from one cause that is enough to name it. */
  reason: 0.02,
}
