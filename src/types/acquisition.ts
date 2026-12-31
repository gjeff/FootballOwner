import type { GuaranteeLevel } from './people'

// Player Acquisition & Roster Management (Draft 1): the League Year's market and the owner's
// share of its decisions. Contracts themselves live on the Player.

/** One firm alternative in an owner decision (§4 personnel decision presentation). */
export interface AcquisitionOption {
  playerId: string
  /**
   * sign: a free agent; resign: his own expiring player; release: a preseason cut; draft: a
   * prospect at this selection; tradeDown: this selection traded for later picks (`trade`).
   */
  kind: 'sign' | 'resign' | 'release' | 'draft' | 'tradeDown'
  /** Annual salary (sign/resign) or the guaranteed money still owed on release. */
  salary: number
  years: number
  guarantee: GuaranteeLevel
  /** The GM's concise pros and cons. */
  pros: string[]
  cons: string[]
  /** A trade-down: the trade itself (the owner's franchise is side `a`). */
  trade?: TradeProposal
}

/** Money a franchise still owes a released player (guarantees), by League Year (§3). */
export interface ReleaseObligation {
  teamId: string
  playerId: string
  year: number
  amount: number
}

/** A draft selection by its origin: the original franchise's pick in a round of a year's Draft. */
export interface PickRef {
  year: number
  round: number
  /** The franchise the pick originally belonged to (its place in the order). */
  original: string
  /** A new club's extra pick at the end of the round (Jeff, Dec 31). */
  extra?: true
}

/** A traded pick and who holds it now. Picks never traded stay with their original franchise. */
export interface PickOwnership extends PickRef {
  owner: string
}

/** What one franchise sends in a trade. */
export interface TradeSide {
  teamId: string
  players: string[]
  picks: PickRef[]
}

/** A trade between two franchises: each sends its side to the other (§7). */
export interface TradeProposal {
  a: TradeSide
  b: TradeSide
}

export interface TradeRecord extends TradeProposal {
  year: number
  date: string
}

/** One selection in the Draft (§6). A pass leaves playerId null. */
export interface DraftSelection {
  round: number
  /** Overall selection number, from 1. */
  overall: number
  teamId: string
  playerId: string | null
}

/** The League Year's Draft (§6): its order, how far it has got and what was chosen. */
export interface DraftState {
  year: number
  format: string
  rounds: number
  /** The original franchise of each selection, every round (traded picks are used by their owner). */
  order: string[]
  /** Selections in each round, when some clubs have extra ones; otherwise one per club. Extra ones end the round. */
  sizes?: number[]
  /** Next selection (index into order). */
  next: number
  selections: DraftSelection[]
  done: boolean
  /** The owner asked his GM to complete the Draft: no more selections come to him. */
  ownerDone?: boolean
}

/** Where new clubs pick in each round of the Draft, the year they join. */
export type RookiePlace = 'first' | 'middle' | 'last'

export interface ExpansionPick {
  teamId: string
  from: string
  playerId: string
}

/** Clubs that joined this League Year, and how they fill their rosters (Jeff, Dec 31). */
export interface ExpansionState {
  year: number
  teamIds: string[]
  /** The Expansion Draft: how many players each club protects, how many more after each one it loses, how many each new club picks, and the most a club can lose. Null without one. */
  draft: { protect: number; more: number; picks: number; lose: number } | null
  rookies: RookiePlace
  extraPicks: boolean
  /** The players the owner protects; the other clubs decide when the draft is held. */
  protected: string[] | null
  selections: ExpansionPick[]
  done: boolean
}

export interface AcquisitionState {
  /** League Year this state belongs to. */
  year: number
  /** Open-market rounds completed this League Year (§5). */
  round: number
  /** Retention of expiring contracts done for the year. */
  retained: boolean
  /** The open market has finished for the year; later signings are routine. */
  closed: boolean
  /** Owner decisions used this year (Personnel Involvement maxima, §8). */
  used: { freeAgency: number; cuts: number }
  /**
   * A brand-new league's first rosters (§9): foundational picks the owner has made, and whether
   * he is done (two picks, then a third or Auto-fill). `turn` is the franchises that have signed
   * someone this turn, so it carries on where it stopped after the owner chooses.
   */
  founding: { picks: number; done: boolean; turn?: string[] } | null
  /** Firm terms behind each open owner decision, by decision id. */
  offers: Record<string, AcquisitionOption[]>
  /** Players the owner turned down this year: his GM doesn't pursue them again. */
  passed: string[]
  /** Players in trades the owner declined this year: no more offers involving them (Jeff, Dec 14). */
  declinedTrades?: string[]
  /** Soft payroll targets by franchise, set when Free Agency opens (§4). */
  targets: Record<string, number>
  /** Limited / Service-Based free agency: player id → franchise with the right to match. */
  matchRights: Record<string, string>
  obligations: ReleaseObligation[]
  /** New clubs this year. Absent in most years. */
  expansion?: ExpansionState
  /** This League Year's Draft, once it opens (null with no Draft). */
  draft: DraftState | null
  /** Draft selections the owner has made himself this year. */
  usedDraft: number
  /** Traded draft picks, this year's and future ones (kept across League Years). */
  picks: PickOwnership[]
  /** Trades completed this League Year. */
  trades: TradeRecord[]
  /** The alternatives behind each open trade decision, by decision id. */
  tradeOffers: Record<string, TradeProposal[]>
  /** Trade windows already run this year, so a window runs once. */
  windows: string[]
  /**
   * The prices of the market round the owner's open choice paused (Jeff, Dec 18), so the round
   * resumes on the same terms: prices read the contracted players, and some sign before he chooses.
   */
  roundPricing?: {
    round: number
    average: number
    ctx: { referenceSalary: number; reference: number; meanValue: number; averageCompensation: number; positionScale: Record<string, number> }
  }
}
