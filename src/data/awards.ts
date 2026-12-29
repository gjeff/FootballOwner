import type { AwardId } from '@/types/awards'

// Monthly and season honors (Jeff, Dec 29). Every number is PROVISIONAL.

export const AWARD_TITLES: Record<AwardId, string> = {
  mvp: 'Most Valuable Player', poy: 'Player of the Year', opoy: 'Offensive Player of the Year', dpoy: 'Defensive Player of the Year', stpoy: 'Special Teams Player of the Year',
  hc: 'Coach of the Year', oc: 'Offensive Coordinator of the Year', dc: 'Defensive Coordinator of the Year', man: 'Man of the Year',
  roy: 'Rookie of the Year', oroy: 'Offensive Rookie of the Year', droy: 'Defensive Rookie of the Year', comeback: 'Comeback Player of the Year',
}
/** Order on the awards screen. */
export const AWARD_ORDER: AwardId[] = ['mvp', 'poy', 'opoy', 'dpoy', 'stpoy', 'hc', 'oc', 'dc', 'man', 'roy', 'oroy', 'droy', 'comeback']

export const AWARDS = {
  /** Share of his team's games a man must play. */
  minGames: 0.5,
  /** MVP: total value, times this much at no wins and that much more at all wins. */
  mvpTeam: { base: 0.6, perWinPct: 0.8 },
  /** Offensive Player of the Year is value against his own position; quarterbacks win it rarely, and the MVP only when it isn't close. */
  opoyQb: 0.8,
  opoyMvp: 0.75,
  /** The same for Player of the Year in two-way football, and how far a position's usual output is taken out of defense. */
  dpoyPosition: 0.7,
  /** All-Pro voters favor the MVP a little at his position. */
  mvpAllPro: 1.1,
  /** Blockers: worth per block and per point of what he added (the engine's contribution). */
  blocking: { perBlock: 0.2, perContribution: 0.25, perSackAllowed: 2, perPenalty: 1 },
  /** Tight ends block too, for a small part of their value. */
  tightEndBlocking: 0.25,
  /** Rookies: a quarterback who plays at all carries more. A lineman is rarely named. */
  rookie: { qb: 1.15, line: 0.65, minimum: 0.45 },
  /**
   * Comeback: last year under `lowYear` of a typical starter at his position, after a year of at
   * least `goodYear` before that, and back to at least `goodYear` now. The biggest rise wins.
   */
  comeback: { lowYear: 0.5, goodYear: 0.85, veteranSeasons: 4 },
  /**
   * Coaches: how far results beat what the talent that actually played would be expected to do
   * (so an injury he overcame counts), plus a share of the results themselves.
   */
  coach: { results: 0.35, improvement: 0.15, minWinPct: 0.5, unitResults: 0.6 },
  /** Special teams, in points: against a league-average man given the same chances. */
  special: { perFieldGoal: 3, perTry: 0.3, perPuntYard: 0.06, perReturnYard: 0.06, returnTd: 5, minPunts: 1, minReturns: 1 },
  /** Man of the Year: the year's good news about him (severity, less the bad), plus this per point of character above 50. */
  man: { character: 0.6 },
  /** A coach's standing in the industry, in consensus points. */
  consensus: { hc: 2.5, oc: 2.5, dc: 2.5 } as Partial<Record<AwardId, number>>,
}

/** Fame gained, shrinking toward the ceiling. A man with several honors gets the largest and this share of the rest. */
export const AWARD_FAME = {
  ceiling: 95,
  others: 0.4,
  awards: { mvp: 12, poy: 7, opoy: 7, dpoy: 7, stpoy: 4, man: 6, roy: 6, oroy: 6, droy: 6, comeback: 5 } as Partial<Record<AwardId, number>>,
  first: 4,
  second: 2,
  teamMonth: 1.5,
  leagueMonth: 4,
}

/** Player of the Month: a month with fewer regular-season weeks than this joins its neighbor. */
export const MONTH_MIN_WEEKS = 2
/** Over a month a quarterback's numbers would win nearly every time; this gives the others a turn. */
export const MONTH_QB = 0.75
