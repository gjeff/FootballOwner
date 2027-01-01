import type { Anchor } from '@/engine/util/interpolate'
import type { Position } from '@/types/people'

// PROVISIONAL Player Acquisition & Roster Management constants (Draft 1 build, Dec 13 2026).
// Temporary numbers per the rebuild working rule: centralized here, to be tuned through the
// simulation. Mechanics come from the design doc and Jeff's review answers.

/** Expanded offseason roster target: the regular-season roster × this (Jeff, Dec 13). A target, not a requirement. */
export const OFFSEASON_ROSTER_FACTOR = 1.25

/** Longest contract a GM offers, by League Year (Jeff: about 1-3 years in 1890 rising to 5). */
export const MAX_CONTRACT_YEARS: Anchor[] = [[1890, 3], [1950, 4], [1990, 5]]

export const CONTRACT = {
  /**
   * The age cliff (Jeff, Dec 13): no contract runs past this many years beyond his position's
   * Decline Age, so nobody offers a 41-year-old five years. Past it, one year at a time.
   */
  yearsPastDecline: 0,
  /** Perceived relative value (1 = league standard) needed for a long deal, and the span to the maximum. */
  longDealValue: 0.8,
  longDealSpan: 0.8,
}

/** Player self-worth (§3): actual-ability market value × a modest, fixed upward bias. */
export const SELF_WORTH = {
  mean: 1.05,
  sd: 0.06,
  /** Per Discipline point above 50 (more realistic) and per Character point above 55. */
  perDiscipline: -0.001,
  perCharacter: -0.0008,
  /** Per year past his Decline Age: veterans overrate what they have left. */
  perYearPastDecline: 0.01,
  min: 0.9,
  max: 1.3,
}

/** What a player will accept, as a share of his self-worth (§3 offer acceptance, §5 unsigned decline). */
export const ACCEPTANCE = {
  /** Opening floor before Bargaining Power: a player may accept less than his perceived value. */
  base: 0.82,
  /** Bargaining Power 0 → 100 adds up to this. */
  bargaining: 0.16,
  /** Each completed market round without a contract lowers the floor by this share. */
  declinePerRound: 0.05,
  floor: 0.4,
  /** Staying put: up to this discount from happiness and tenure (renewals). */
  loyalty: 0.08,
  loyaltyPerSeason: 0.01,
}

/** How a player compares offers (§3): salary first, then playing time, winning and home. */
export const OFFER_UTILITY = {
  starter: 0.08,
  /** Per point of last season's win share above .500 (0.5 → +0.05). */
  winning: 0.1,
  /** Staying with his own franchise, by happiness above 50. */
  home: 0.05,
}

/** Franchise money valuation (§2, §4). */
export const VALUATION = {
  /** Marginal usefulness by expected role: starter, backup, deep reserve. */
  role: { starter: 1, backup: 0.6, deep: 0.35 },
  /** Several comparable alternatives (within `comparable` points) lower urgency; none raises it. */
  comparable: 3,
  alternativesDiscount: 0.92,
  onlyChoicePremium: 1.05,
  /** Philosophy reaches backups only up to this multiplier: no premiums for marginal depth. */
  depthPhilosophyCap: 1,
  /** GM Negotiation 0 → 100 keeps up to this share of the surplus above the player's floor. */
  negotiation: 0.25,
  /** With no competing offer the GM still pays this share of the way from the floor to his own limit. */
  uncontested: 0.2,
  /** PROVISIONAL (Jeff, Dec 18): replacing a starter by less than this many value points is tagged a small upgrade, not "Would start". */
  smallUpgrade: 3,
}

/**
 * PROVISIONAL (Jeff, Dec 29), measured with the game engine (4,000 to 5,000 games each in 1966,
 * 1983 and 2026 leagues): the points a game a team gains when one starter is 10 points better. A
 * defensive back moves games as much as a receiver, a quarterback a little under twice as much,
 * and backs count for less as passing grows. By League Year. Two-platoon football only; before it
 * everyone counts alike.
 */
export const POSITION_IMPACT: Record<Position, Anchor[]> = {
  QB: [[1966, 2.05], [1983, 2.3], [2026, 1.9]],
  RB: [[1966, 1.9], [1983, 1.45], [2026, 1.2]],
  WR: [[1966, 1.2], [1983, 1.2], [2026, 1.1]],
  TE: [[1966, 1.6], [1983, 1.3], [2026, 1.05]],
  OL: [[1966, 1.05], [1983, 1.05], [2026, 0.75]],
  DL: [[1966, 1.25], [1983, 1.05], [2026, 0.9]],
  EDGE: [[1966, 1.45], [1983, 1.3], [2026, 1]],
  LB: [[1966, 0.75], [1983, 0.95], [2026, 0.65]],
  DB: [[1966, 1.45], [1983, 1.4], [2026, 1.05]],
  K: [[1966, 0.7]],
  P: [[1966, 0.5]],
}

/**
 * PROVISIONAL (Jeff, Dec 29: his starter had won MVP and the first round still offered him two
 * quarterbacks). How much of a starter's part the first backup at a position really plays: his
 * share of the snaps in simulated seasons, a little more for injuries and the years ahead (less for backs, whose careers are short). Was 0.6
 * for everyone. Anyone deeper counts `deep` of the backup's share.
 */
export const BENCH_SHARE = {
  position: { QB: 0.05, RB: 0.4, WR: 0.15, TE: 0.15, OL: 0.15, DL: 0.25, EDGE: 0.2, LB: 0.15, DB: 0.3, K: 0, P: 0 } as Record<Position, number>,
  onePlatoon: 0.3,
  deep: 0.25,
  /** The value anyone can sign for next to nothing, as a share of the league's standard: a player is only worth having above it. */
  freeLevel: 0.85,
}

/** Soft payroll target (§4): operating money for players × this, by Player Compensation 0-100. */
export const PAYROLL_TARGET = {
  low: 0.8,
  high: 1.25,
  /** Share of positive cash an aggressive owner (above 50) will also put into payroll. */
  cashShare: 0.25,
  /** Never below the required roster at this share of the average salary. */
  rosterFloorShare: 0.6,
  /** Money kept back per still-empty required roster spot, as a share of the average salary. */
  reservePerSpot: 0.5,
}

/** Open-market rounds per League Year before the market closes (§5). */
export const MARKET_ROUNDS = 8

/** An owner decision is important when a starter costs this many average salaries (or is a QB or famous). */
export const IMPORTANCE = {
  salaryShare: 1.5,
  fame: 60,
  /** Alternatives shown, when that many are viable (§4: about three to five). */
  maxOptions: 5,
  minOptions: 2,
  /** A preseason cut is important when the GM and head coach disagree by this many value points. */
  cutDisagreement: 4,
}

/**
 * Brand-new league (§9; Jeff, Dec 13): the owner must make two picks, then keeps choosing (or
 * asks his GM to Fill out the Roster) until his roster is complete.
 */
export const FOUNDING_PICKS = { required: 2, options: 3 }

/**
 * PROVISIONAL (Jeff, Dec 17): a brand-new league's first market, where every player is free at
 * once. Franchises sign in turns, and Player Compensation moves an offer this share of its usual
 * amount. Without these the most generous owners win nearly every star
 * (claude/New League Balance - Findings and Options.md).
 */
export const FOUNDING_MARKET = { compensationWeight: 0.5 }

/** Comparable Market Value from actual contracts (Labor §9): signed within this many years, at least this many. */
export const COMPARABLES = { years: 2, minimum: 10 }

/** A player sitting out under reserve rights retires after this many seasons without playing (Jeff, Dec 13). */
export const RESERVE_SITOUT_SEASONS = 2

/**
 * Starting contracts for an established league's rosters (Into the Future takeover): price noise, and
 * the share of the league's revenue they add up to, 0-1. 0 = off: every era starts from the same fixed
 * wage (BASE.playerSalary), which pays far too little once there is real money about. Waiting on Jeff
 * (Jan 1); it can be tried on the dev Financial Simulation screen.
 */
export const TAKEOVER_CONTRACTS = { salarySd: 0.12, revenueShare: 0 }

/** The Draft (§6). */
export const DRAFT = {
  /** A brand-new league's first Draft class, as a share of the league's roster places: an ordinary year's (about 240 in a 28-team 1983 league). */
  foundingClass: 0.18,
  /**
   * Rules catalog: each selection commits 50% of the minimum salary, or 10% of the average salary
   * without one, credited toward his pay. With pre-negotiated terms that is the least a drafted
   * player is paid.
   */
  commitmentOfMinimum: 0.5,
  commitmentOfAverage: 0.1,
  /** Comparable prospects (within VALUATION.comparable points) likely still there at his next pick lower urgency. */
  laterDiscount: 0.92,
  /** PROVISIONAL (Jeff, Dec 29): a useful kicker or punter can always be had late, so an early pick on one counts this much of what he'd add. */
  specialist: 0.35,
  /** Money kept back during Free Agency per draft selection the franchise holds, as a share of the average salary. */
  reservePerPick: 0.3,
  /** On top of that, in a brand-new league with a salary cap, where the whole roster is signed first: together about what a prospect costs. */
  foundingCapRoomPerPick: 0.6,
  /** The owner's choices include the best prospect at a Team Needs position unless he is this many value points below the weakest choice shown. */
  needValueGap: 8,
  /**
   * PROVISIONAL (Jeff, Dec 29): a team with a good defense was offered hardly anyone but offense, year
   * after year. Each side of the ball gets at least this much of its Team Philosophy share of the
   * choices shown: two of five at 49/49/2.
   */
  sideShare: 0.8,
  /** Share of the year's remaining scouting capacity spent on prospects just before the Draft (the rest stays in reserve). */
  preDraftFocus: 0.6,
  /** What a franchise will pay over the chart to move up for a prospect who would start for it now. */
  tradeUpPremium: 1.15,
}

/**
 * Draft pick value (§6): a Jimmy Johnson-style declining chart, points by NFL-equivalent
 * selection (a league's pick n is placed at n × 32 / teams, so its first round spans the NFL's).
 * Anchors approximate the classic chart; values between are interpolated.
 */
export const PICK_CHART: [number, number][] = [
  [1, 3000], [2, 2600], [3, 2200], [5, 1700], [10, 1300], [16, 1000], [20, 850], [25, 720], [32, 590],
  [40, 500], [48, 420], [64, 270], [80, 190], [96, 116], [128, 52], [160, 27], [192, 13], [224, 2], [400, 1],
]

/** Trades (§7). */
export const TRADES = {
  /** Chart points per average salary of surplus value: the common currency for players and picks. */
  pointsPerAverageSalary: 500,
  /** Future picks lose this share a year; a Future-leaning owner (Win Now/Future 100) discounts less, a Win Now one more. */
  futureDiscount: 0.15,
  futureDiscountRange: 0.1,
  /** Future years of a player's surplus value, discounted the same way. */
  /** Each side must gain at least this many average salaries (no churn for marginal improvements). */
  minimumGain: 0.25,
  /** Players past their Decline Age lose this share of their worth each future year. */
  declinePerYear: 0.15,
  /** Future draft years that can be traded. */
  futureYears: 2,
  /**
   * PROVISIONAL (Jeff, Dec 14: too many trade stories): a trade between other clubs makes the
   * news only if a player in it ranks in this top share at his position, league-wide.
   */
  newsTopShare: 0.1,
  /** Trade stories leave the ticker this many days after the trade. */
  newsDays: 7,
  /** Trades between AI franchises per window: one per this many franchises (at least one). Was 8 (Jeff, Dec 14: less trading). */
  teamsPerTrade: 12,
  /**
   * PROVISIONAL (Jeff, Dec 14): how far a GM trusts his rating of another team's player above the
   * league standard, at no certainty (rising to full trust at certainty 100).
   */
  certaintyFloor: 0.35,
  /** PROVISIONAL (Jeff, Dec 14): chance a window that finds a deal for one of the owner's players brings it to him. */
  incomingChance: 0.4,
  /** No trades after this share of the regular season, nor in the postseason (PROVISIONAL deadline: no catalog rule yet). */
  deadlineShare: 0.6,
  /** In-season trade windows: every this many Game Weeks. */
  inSeasonEvery: 2,
  /** An owner need is major when his starter's perceived value is this far below the league's typical starter there. */
  majorNeedGap: 6,
  /** Alternatives shown for owner requests and GM-initiated trades. */
  maxResults: 5,
  /**
   * PROVISIONAL (Jeff, Dec 28: nobody ever offered anything for a star). A fair salary doesn't make
   * a good player worthless in a trade: clubs also pay for talent they can't sign elsewhere. A
   * player who would start is worth, on top of his contract, `scale` average salaries for each
   * point of relative value above `above` (1 = the league's standard), times what his position
   * pays; in full when he beats the man he'd replace by `fullUpgrade` value points. A contract in
   * its last year counts `lastYear` of it, one with a year to go halfway between. Buyer and seller
   * use the same rule, each with its own opinion of him.
   */
  star: { above: 1.05, scale: 5, fullUpgrade: 6, lastYear: 0.6 },
  /** Relative value from which the owner's staff call a starter one they'd never trade for less than he's worth. */
  starStanding: 1.2,
  /** A player the owner shops around: how much deeper the other clubs' scouts look before answering, and the share of his worth a buyer keeps for itself. */
  shopping: { looks: 3, buyerKeeps: 0.12, picks: 10 },
  /**
   * PROVISIONAL (Jeff, Dec 30): asking another club for one of its players. The side that gets the
   * best man usually wins a trade, so a pile of ordinary players never buys a star. `premium` is
   * what the club wants for a starter, as a multiple of what he is worth, by his relative value
   * (1 = the league's standard). `weights` is how much each piece offered counts, best first, so
   * the seventh hardly matters. A star (from `star`) also takes one piece worth at least `anchor`
   * of what he is, and men below `ordinary` relative value count only `filler` of theirs toward him.
   */
  asking: {
    premium: [[1, 1.1], [1.15, 1.25], [1.3, 1.5], [1.5, 1.9], [1.7, 2.2], [1.9, 2.4]] as [number, number][],
    weights: [1, 0.9, 0.8, 0.65, 0.5, 0.35, 0.2],
    star: 1.3, anchor: 0.4, ordinary: 1.15, filler: 0.3,
    /**
     * A big contract doesn't make a good player cheap: a starter is never worth less to his club
     * than this many average salaries for each point of relative value above 1 (`lastYear` of it
     * when his contract is about to run out). And a club that is asked about a man wonders why:
     * its opinion moves this share of the way up to that of the club asking, and down toward it
     * for the men it is offered. The same goes for a man the owner shops around, and for the ones
     * he would take in return (Jeff, Dec 31).
     */
    floor: 2.8, lastYear: 0.7, listens: 0.6,
    /** Pieces considered from the owner's side, and offers built around each of his best ones. */
    players: 16, picks: 12, anchors: 6,
  },
  /** Draft-day trade-down offers shown beside the prospects. */
  tradeDownOffers: 2,
}
