import type { AwardId } from '@/types/awards'

// How great a career was (Jeff, Dec 30): the Greatest Players list on the History screen, and later
// the Hall of Fame. PROVISIONAL. In points: an ordinary starter's season is worth about 6.

export const LEGACY = {
  /** A season is measured against a typical starter at his position (1). Below this he added nothing. */
  replacement: 0.4,
  /** Points per 1.0 above that, and the most one season's work can be measured at. */
  perSeason: 10,
  best: 2.5,
  /**
   * With separate offenses and defenses. A quarterback carries more of a game; the rest even out
   * positions where the best stand further above the typical starter (receivers) or less (backs).
   */
  position: { QB: 1.25, RB: 1.25, WR: 0.85, OL: 0.9, DL: 1.1, DB: 1.1 } as Partial<Record<string, number>>,
  /** Kickers, punters: a season's worth, and per point added over an average leg. */
  kicking: { season: 2, perPoint: 0.25, most: 8 },
  /** Playoff games count this many times their share of a season. */
  postseason: 2,
  honors: { mvp: 15, poy: 10, opoy: 9, dpoy: 9, stpoy: 4, man: 2, roy: 3, oroy: 3, droy: 3, comeback: 1 } as Partial<Record<AwardId, number>>,
  first: 6,
  second: 3,
  /** A championship, for a man who played at least half his team's games. */
  title: 3,
}
