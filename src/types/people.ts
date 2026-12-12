/**
 * Positional groups (Football Simulation Engine §2): no named line slots and no separate
 * returner, snapper or holder positions. Screens show era labels (positionLabel); 1890 rosters
 * use QB, RB, TE (ends) and OL, with DL, EDGE, LB and DB as their two-way secondary positions.
 */
export const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'EDGE', 'LB', 'DB', 'K', 'P'] as const
export type Position = (typeof POSITIONS)[number]
export const OFFENSIVE_POSITIONS: readonly Position[] = ['QB', 'RB', 'WR', 'TE', 'OL']
export const DEFENSIVE_POSITIONS: readonly Position[] = ['DL', 'EDGE', 'LB', 'DB']
export const KICKING_POSITIONS: readonly Position[] = ['K', 'P']
/** Named coaching jobs (Talent Pool §20). A coach isn't tied to one; it's the job he holds. */
export type CoachRole = 'HC' | 'OC' | 'DC'

export interface Person {
  id: string
  firstName: string
  lastName: string
  birthYear: number // age is derived (year - birthYear), so it never needs updating
}

export interface RetiredPerson {
  id: string
  kind: 'player' | 'coach' | 'gm'
  firstName: string
  lastName: string
  birthYear: number
  retiredYear: number
  /** Players only. */
  position?: Position
  /** Seasons on a contracted roster (players) or in a named job (staff). */
  seasons?: number
  /** Voluntary, or involuntary: a former professional who couldn't find work (Talent Pool §17.2). */
  reason?: 'voluntary' | 'involuntary' | 'injury' | 'disability' | 'deceased'
}

// Ratings below are ACTUAL values on a 1-100 scale. The owner never sees them; decisions use
// perceptions (Player Attributes & Perceptions §1-§4).

/** Universal and position-relevant technical attributes (§2). Character lives on `Player`. */
export interface PlayerAttributes {
  strength: number
  speed: number
  agility: number
  stamina: number
  /** Football Intelligence. */
  intelligence: number
  /** Execution and avoiding mistakes; absorbs composure. */
  discipline: number
  /** Long-term physical resilience (§7). Not part of football capability. */
  durability: number
  throwingPower: number
  passingAccuracy: number
  ballCarrying: number
  catching: number
  routeRunning: number
  runBlocking: number
  passBlocking: number
  runDefense: number
  passRush: number
  passCoverage: number
  tackling: number
  kickingPower: number
  kickingAccuracy: number
}

export interface CoachRatings {
  offense: number
  defense: number
  discipline: number
  motivation: number
  tactics: number
  development: number
}

export interface GmRatings {
  playerEvaluation: number
  talentIdentification: number
  tradeNegotiation: number
  rosterManagement: number
  contractManagement: number
}

/** A simulation calendar date, ISO YYYY-MM-DD (Events & News §4). Never the system clock. */
export type GameDate = string

export type UnavailabilityType = 'INJURY' | 'SUSPENSION' | 'STRIKE'

/** One reason a player can't take part (Labor Relations §17). A player may have several at once. */
export interface PlayerUnavailability {
  type: UnavailabilityType
  startDate: GameDate
  /** Null = until resolved (a strike ending, a lifetime suspension). */
  expirationDate: GameDate | null
  /** What caused it, e.g. the strike event id, so resolving it removes only its own records. */
  sourceId?: string
  /** Injuries: severity, and the chance he retires once recovered (decided at the End of League Year). */
  severity?: 'minor' | 'moderate' | 'serious' | 'major'
  retirementRisk?: number
}

export interface Player extends Person {
  position: Position
  /**
   * The other side of the ball (Simulation Engine §2, Jeff Dec 11): set once at creation by the
   * automatic opposite-side assignment (Gameplay Baselines §9). Null for a one-way specialist.
   * Relevant technical skills are the union of both positions'.
   */
  secondaryPosition: Position | null
  attributes: PlayerAttributes
  /** Descriptive only (§2): never used in gameplay, injury, development or valuation. */
  heightInches: number
  weightPounds: number
  /** 0-100 positive relationship with the public: popularity, reputation, star appeal (Events & News §20.2). */
  fame: number
  /** 0-100 actual predisposition toward good or bad behavior (§20.1). Perceived Character comes with Scouting. */
  character: number
  teamId: string | null // null = free agent
  /** 0-100 satisfaction with his own situation (Labor Relations §4). Persistent; moves gradually. */
  happiness: number
  /** Follows the player through every employment change. Availability is derived from it. */
  unavailability: PlayerUnavailability[]
  /** Last League Year he held a contracted roster spot; null = never (Talent Pool §17.3). */
  lastContractYear: number | null
  /** Seasons completed on a contracted roster: his professional career length so far. */
  seasons: number
  /** Accumulated fatigue 0-100 (Simulation Engine §5): persists between games, recovers by elapsed days. */
  fatigue: number
}

/** Named staff: coaches and General Managers (Talent Pool §20-25). */
export interface Staff extends Person {
  teamId: string | null // null = available to hire
  /** League Year he entered the candidate pool. Stands in for named employment until he has some. */
  entryYear: number
  /** Last League Year he held a named franchise job; null = never (§25.7). */
  lastNamedYear: number | null
  /** League Years in a named job. */
  seasons: number
}

export interface Coach extends Staff {
  /** The named job he holds now; null while unattached. */
  role: CoachRole | null
  ratings: CoachRatings
}

export interface Gm extends Staff {
  ratings: GmRatings
}
