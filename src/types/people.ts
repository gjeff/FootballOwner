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
  /** Coaches: career wins as a head coach, for records (General Management & Coaching §15). */
  careerWins?: number
  /** Staff: the job he retired from, so his franchise can be told why it is open. */
  job?: { teamId: string; role: StaffRole }
  /** What the owner changed about his face (Edit Player), so he still looks like himself. */
  look?: PlayerLook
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

/**
 * Named coaching skills (General Management & Coaching §5). ACTUAL values, hidden; the owner and
 * every franchise see only Industry Consensus. Offense/Defense Specialty and the tendencies are
 * known characteristics, kept separately on the coach.
 */
export const COACH_ATTRIBUTES = ['evaluation', 'development', 'tactician', 'motivator', 'disciplinarian'] as const
export type CoachAttribute = (typeof COACH_ATTRIBUTES)[number]
export type CoachRatings = Record<CoachAttribute, number>

/** General Manager skills (§4). Hidden like the coaches'. */
export const GM_ATTRIBUTES = ['evaluation', 'scoutingOperations', 'negotiation', 'rosterManagement'] as const
export type GmAttribute = (typeof GM_ATTRIBUTES)[number]
export type GmRatings = Record<GmAttribute, number>

/** Industry Consensus on one ability (§3, §7): the visible estimate and how sure the industry is (± points). */
export interface ConsensusValue {
  value: number
  uncertainty: number
}

export type StaffRole = 'GM' | CoachRole

/** One League Year in a named job (§7 career results). */
export interface StaffSeason {
  year: number
  teamId: string
  role: StaffRole
  wins: number
  losses: number
  ties: number
  champion: boolean
  /** Finished the season as interim head coach. */
  interim?: boolean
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

/** CONTRACT_GUARANTEES options (Rules catalog). */
export type GuaranteeLevel = 'Game-by-Game' | 'Season Guaranteed' | 'Fully Guaranteed'

/**
 * A player contract (Player Acquisition §3): flat annual salary in the dollars of the year it was
 * signed, no raises, bonuses or options. Guarantees are the league rule at signing and stay with
 * the contract when the rule changes. A traded player's contract goes with him unchanged.
 */
export interface Contract {
  salary: number
  startYear: number
  /** Last League Year covered. */
  endYear: number
  guarantee: GuaranteeLevel
}

/** How a player came to a franchise (Jeff, Dec 28). Drafted details are in `Player.drafted`. */
export interface PlayerMove {
  how: 'draft' | 'signed' | 'trade' | 'expansion'
  teamId: string
  year: number
  /** Where in the year: the phase, and the Game Week when there was one. */
  phase: string
  week?: number
  /** Signed for this much a year. */
  salary?: number
  /** Traded from. */
  from?: string
}

/**
 * What the owner changed about a player's drawn face (Edit Player; Jeff, Dec 28). Counters, each
 * naming one of the endless drawn versions; absent or 0 is his own.
 */
export interface PlayerLook {
  /** A whole new face. */
  face?: number
  hair?: number
  /** Eyes, nose, mouth, beard, shape of the head. */
  features?: number
  /** One of SKIN_TONES (utils/playerFace). */
  skin?: string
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
  /** Current contract; null while unsigned. An expired one stays until Free Agency settles him. */
  contract: Contract | null
  /**
   * Reserve rights (FREE_AGENCY = Reserve, or Limited/Service-Based matching): the franchise
   * that still holds him while he sits out unsigned (Jeff, Dec 13). Absent = free to sign anywhere.
   */
  reservedBy?: string
  /** 0-100 satisfaction with his own situation (Labor Relations §4). Persistent; moves gradually. */
  happiness: number
  /** Follows the player through every employment change. Availability is derived from it. */
  unavailability: PlayerUnavailability[]
  /** Last League Year he held a contracted roster spot; null = never (Talent Pool §17.3). */
  lastContractYear: number | null
  /** Seasons completed on a contracted roster: his professional career length so far. */
  seasons: number
  /** League Year he entered the talent pool as part of a rookie class (absent for the founding population). */
  entryYear?: number
  /** Where he was drafted (Player Acquisition §6). */
  drafted?: { year: number; round: number; overall: number; teamId: string; /** Place within the round. */ pick?: number }
  /** Every time he joined a franchise, oldest first (absent in older saves and for an established league's first rosters). */
  moves?: PlayerMove[]
  look?: PlayerLook
  /** The last League Year he was under contract in Training Camp: part of that year's growth came then (engine/season/trainingCamp.ts). */
  campYear?: number
  /** Accumulated fatigue 0-100 (Simulation Engine §5): persists between games, recovers by elapsed days. */
  fatigue: number
}

/** Named staff: coaches and General Managers (Talent Pool §20-25; General Management & Coaching). */
export interface Staff extends Person {
  teamId: string | null // null = available to hire
  /** League Year he entered the candidate pool. Stands in for named employment until he has some. */
  entryYear: number
  /** Last League Year he held a named franchise job; null = never (§25.7). */
  lastNamedYear: number | null
  /** League Years in a named job. */
  seasons: number
  /** Known Offense/Defense Specialty (§4.5, §5.6): 0 = all defense, 100 = all offense; zero-sum focus, never absolute. */
  specialty: number
  /**
   * Annual salary in real terms: 2000 dollars before era overhead, so General Salary Inflation is
   * automatic (staffSalary gives the year's dollars). 0 while unattached (§11).
   */
  salary: number
  /** League Year his consecutive tenure in this franchise and role began (Tenure Premium); null while unattached. */
  roleSince: number | null
  /** Named seasons, oldest first. */
  career: StaffSeason[]
}

export interface Coach extends Staff {
  /** The named job he holds now; null while unattached. */
  role: CoachRole | null
  /** Interim head coach after a mid-season dismissal (Jeff, Dec 13): the coordinator job he steps back into. */
  interimFrom?: 'OC' | 'DC'
  ratings: CoachRatings
  consensus: Record<CoachAttribute, ConsensusValue>
  /** Consensus when he was hired into his current job (§7); null while unattached. */
  consensusAtHire: Record<CoachAttribute, ConsensusValue> | null
  /** Known Pass/Run Tendency (§5.7): 0 run … 100 pass, 50 = the era's convention under current rules. */
  passTendency: number
  /** Known defensive lean: 0 defend the run … 100 defend the pass (Jeff, Dec 13). */
  defenseTendency: number
}

export interface Gm extends Staff {
  ratings: GmRatings
  consensus: Record<GmAttribute, ConsensusValue>
  consensusAtHire: Record<GmAttribute, ConsensusValue> | null
}
