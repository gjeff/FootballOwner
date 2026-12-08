// The save contract: everything a saved game holds. DRAFT for review (rebuild step 1).
//
// Source of truth: Draft 13 (Owner Interaction & Personnel Management) plus the Rules &
// Innovations and Gameplay Baselines consolidations. Where this file and a doc disagree,
// the doc wins and this file gets fixed.
//
// Conventions
//  - Ids are neutral strings ('t12', 'p481'), never derived from a city or name: franchises
//    relocate, and a city can host several franchises.
//  - Money is stored in the year's own (nominal) dollars unless a field says otherwise.
//  - Anything that can be derived is derived, not stored (ages, availability, baselines).
//  - Records that must persist forever (champions, season results, enactment history) are
//    small; transient data (plays, drives) is never saved.

import type { YearPlan } from './calendar'
import type { EconomyState, FranchiseDemographics, WorldEventsState, WorldState } from './world'

export const SAVE_VERSION = 2

// ---------------------------------------------------------------------------------------
// Calendar and phases
// ---------------------------------------------------------------------------------------

/** A simulation calendar date, ISO YYYY-MM-DD. Never the system clock. */
export type GameDate = string

/**
 * Internal phases (Draft 13 §6). The player can advance through several in one go; each still
 * runs its background work, and advancement stops whenever a decision needs the owner.
 */
export const PHASES = [
  'StartOfLeagueYear', // Mar 1
  'FreeAgency', // Mar 15
  'Draft', // Apr 15, skipped while the draft is disabled
  'OffseasonWorkouts', // May 15
  'TrainingCamp', // Jul 1
  'Preseason', // Jul 2 earliest
  'RegularSeason', // Aug 1 earliest, Sep 1 preferred, ends by Jan 31
  'Playoffs',
  'Championship', // by Feb 27
  'EndOfLeagueYear', // Feb 28: awards, retirement, year-end close
] as const
export type Phase = (typeof PHASES)[number]

/** What the player sees. Ids above are code-only and saved, so don't rename them casually. */
export const PHASE_TITLES: Record<Phase, string> = {
  StartOfLeagueYear: 'Start of League Year',
  FreeAgency: 'Free Agency',
  Draft: 'Draft',
  OffseasonWorkouts: 'Offseason Workouts',
  TrainingCamp: 'Training Camp',
  Preseason: 'Preseason',
  RegularSeason: 'Regular Season',
  Playoffs: 'Playoffs',
  Championship: 'Championship Game',
  EndOfLeagueYear: 'End of League Year',
}

export interface Clock {
  /** The League Year runs Mar 1 to Feb 28, so it differs from the calendar year Jan-Feb. */
  leagueYear: number
  date: GameDate
  phase: Phase
  /**
   * Game Week within the current phase (preseason, regular season, playoffs), 1-based; null
   * outside them. Game Weeks need not be seven days (calendar compression).
   */
  gameWeek: number | null
}

// ---------------------------------------------------------------------------------------
// New game options
// ---------------------------------------------------------------------------------------

export type Difficulty = 'easy' | 'normal' | 'hard' | 'custom'
export type Complexity = 'simple' | 'standard' | 'full'
export type EventSource = 'real' | 'made-up' | 'none'

/** Max significant acquisition decisions per window (Draft 13 §5). A maximum, not a quota. */
export type PersonnelInvolvement = 'delegated' | 'light' | 'standard' | 'detailed' | 'extensive'

export interface GameOptions {
  difficulty: Difficulty
  /** Later: hides or defaults screens for new players. */
  complexity: Complexity
  /** 1 = baseline. Set by difficulty, not directly. */
  injuryFrequency: number
  /** 1 = baseline, higher = more accurate. Set by difficulty, not directly. */
  scoutingAccuracy: number
  allowTeamsToFold: boolean
  /** Shown as "Allow strikes"; the internal name stays in case lockouts ever arrive. */
  allowLaborStoppages: boolean
  events: EventSource
  /** Separate allowances for free agency (incl. important renewals/releases) and the draft. */
  personnelInvolvement: { freeAgency: PersonnelInvolvement; draft: PersonnelInvolvement }
  // Removed: finances.initialCapital. No personal wealth; shortfalls go to automatic borrowing.
}

// ---------------------------------------------------------------------------------------
// League, franchises, alignment
// ---------------------------------------------------------------------------------------

export interface League {
  id: string
  name: string
  foundedYear: number
  /** Generated automatically on expansion, contraction or structure change (never manual). */
  alignment: Alignment
}

/**
 * Single league, divisions, conferences, or conferences and divisions. A flat league is one
 * conference holding one division; empty names mean "don't show this level".
 */
export interface Alignment {
  conferences: { id: string; name: string; divisions: { id: string; name: string; teamIds: string[] }[] }[]
}

export interface Franchise {
  id: string
  /** Key into the cities data and the world's metros. Changes on relocation. */
  cityId: string
  /** Location name shown to the player; usually the city, but the player can change it. */
  name: string
  mascot: string
  stadiumName: string
  foundedYear: number
  /** Set when the franchise folds; folded franchises stay for history, out of the alignment. */
  foldedYear: number | null
  /** Named employees by person id; null = vacancy (a required vacancy stops advancement). */
  staff: { gm: string | null; hc: string | null; oc: string | null; dc: string | null }
  settings: TeamSettings
  controls: FranchiseControls
  /** Casual and die-hard fan percentages by geographic level (Demographics §8). */
  fans: FranchiseDemographics
  // Ported later: finances (step 5).
}

// ---------------------------------------------------------------------------------------
// Owner settings (Draft 13 §2, plus the franchise marketing control): fixed fields on purpose.
// League Rules are the opposite: a generic, catalog-driven model (see RulesState).
// ---------------------------------------------------------------------------------------

/**
 * Team Settings: 7 groups, 9 displayed values, 8 independent. All 0-100. Same shape for AI
 * franchises, which vary around the league baseline. Persist without annual confirmation.
 */
export interface TeamSettings {
  /** Strong soft priority, not a payroll split. Three values summing to 100; 0-100 extremes allowed. */
  allocation: { offense: number; defense: number; specialTeams: number }
  /** 0 = rushing, 100 = passing. Guides GM and scouts, not play calls. Era/rule dependent. */
  offensivePhilosophy: number
  /** 0 = defend the run, 100 = defend the pass. */
  defensivePhilosophy: number
  /** 0 = win now, 100 = build for the future. Also drives risk preference and practice allocation. */
  winNowVsFuture: number
  /** 0 = depth, 100 = star power. */
  depthVsStarPower: number
  /** Abstract assistants, analysts, conditioning. Named HC/OC/DC/GM salaries are separate contracts. */
  coachingSupportBudget: number
  /** Buys the year's scouting capacity. */
  scoutingBudget: number
}

/** Franchise financial controls. 0-100 with 50 = the league norm. */
export interface FranchiseControls {
  ticketPricing: number
  /** Willingness to pay versus bargain seeking. Contract length is the GM's call. */
  playerCompensation: number
  stadiumFacilities: number
  /** The franchise's own marketing, separate from the league's marketing budget. */
  marketing: number
}

/** League financial controls: the commissioner's, set on League Finances. */
export interface LeagueControls {
  marketing: number
  /** Inflation-adjusted investment, not a rule. Annual cost shown with its revenue share. */
  footballEducation: number
}

// ---------------------------------------------------------------------------------------
// Rules (Rules & Innovations §2-§6; values and limits live in the Master Rules Catalog)
// ---------------------------------------------------------------------------------------

/** Stable catalog id, e.g. 'R-031'. */
export type RuleId = string
export type RuleValue = number | string | boolean

/**
 * Generic on purpose: rule definitions (ids, ranges, limits, prerequisites, reversal policy)
 * come from the Master Rules Catalog as data, so adding a rule is a catalog edit, not code.
 * Innovations are the same idea and live with Events (step 7).
 */
export interface RulesState {
  /** Enacted value of every rule in force, including inactive dependents (values are kept). */
  enacted: Record<RuleId, RuleValue>
  /** Edits waiting for next March 1. Validated as one batch, never one edit at a time. */
  pending: PendingRuleChange[]
  /** Suggestions currently on offer (about three a year, spread through the season). */
  proposals: RuleProposal[]
  /** Every enactment, oldest first. Drives reversal windows and the historical rulebook. */
  history: RuleEnactment[]
  /** Template id -> earliest League Year it may be offered again. */
  cooldowns: Record<string, number>
}

export interface PendingRuleChange {
  ruleId: RuleId
  value: RuleValue
  /** Present when the change came from accepting a proposal. */
  proposalId?: string
}

export interface RuleProposal {
  id: string
  templateId: string
  /** Who is pushing it: fans, players, coaches, owners, broadcasters, journalists, ... */
  proponent: string
  changes: { ruleId: RuleId; value: RuleValue }[]
  offeredOn: GameDate
  /** News story carrying the arguments; no hidden quality label is stored. */
  newsId?: string
}

export interface RuleEnactment {
  leagueYear: number
  ruleId: RuleId
  from: RuleValue
  to: RuleValue
  proposalId?: string
  /** Strike packages take effect immediately and bypass annual limits (not bounds). */
  viaStrikePackage?: boolean
}

// ---------------------------------------------------------------------------------------
// Annual references, frozen at March 1 before any roster change (Rules §5)
// ---------------------------------------------------------------------------------------

export interface AnnualReferences {
  leagueYear: number
  /** Prior year, external revenue only (internal league<->team transfers excluded). */
  consolidatedRevenue: number
  franchiseCount: number
  payroll: number
  averageSalary: number
  medianSalary: number
  playerCount: number
  /** Current year. */
  civilianSalary: number
  priceIndex: number
}

// ---------------------------------------------------------------------------------------
// Decisions that stop advancement (Draft 13 §7)
// ---------------------------------------------------------------------------------------

export type DecisionKind =
  | 'staffVacancy'
  | 'personnelAcquisition' // up to three firm alternatives
  | 'importantRelease'
  | 'tradeOffer'
  | 'mediaOfferExpiring'
  | 'strikeOnset'
  | 'financialCritical'
  | 'injuryRosterNeed'
  | 'franchiseFailure' // AI franchise at D with debt: replace, shrink, ...

export interface PendingDecision {
  id: string
  kind: DecisionKind
  /** Mandatory decisions block advancement; the rest can be acknowledged and passed. */
  mandatory: boolean
  createdOn: GameDate
  /** Expiring decisions resolve themselves (as declined) after this date. */
  expiresOn?: GameDate
  /** Kind-specific payload: candidate ids, offer ids, the injured player, ... */
  refs: Record<string, string | string[]>
}

// ---------------------------------------------------------------------------------------
// Results kept permanently (Draft 13 §6 proposed retention)
// ---------------------------------------------------------------------------------------

export interface GameResult {
  id: string
  leagueYear: number
  phase: 'Preseason' | 'RegularSeason' | 'Playoffs' | 'Championship'
  gameWeek: number
  date: GameDate
  homeId: string
  awayId: string
  /** Neutral-site championship: venue isn't kept, only the result. */
  neutral: boolean
  homeScore: number
  awayScore: number
  // Team stats per game land with the Game Simulation Engine design.
}

export interface Champion {
  leagueYear: number
  franchiseId: string
}

// ---------------------------------------------------------------------------------------
// The save
// ---------------------------------------------------------------------------------------

export interface GameState {
  version: number
  id: string
  createdAt: string
  /** Resume point of the seeded RNG. */
  rngState: number
  /** Counter behind every generated id. */
  nextEntityId: number

  clock: Clock
  /** This League Year's calendar, built at March 1. Null only before the first one. */
  yearPlan: YearPlan | null
  options: GameOptions
  league: League
  leagueControls: LeagueControls
  franchises: Franchise[]
  userFranchiseId: string

  rules: RulesState
  references: AnnualReferences | null
  decisions: PendingDecision[]

  /** Overall Economy, updated each March 1. */
  economy: EconomyState
  /** Population, regional economy and general fan demographics for every area. */
  world: WorldState
  /** Historical and fictional World Events, scheduled ahead of time. */
  worldEvents: WorldEventsState

  results: GameResult[]
  champions: Champion[]

  /** Set when the owner's franchise ends a year at D with debt still owed. */
  gameOver: { leagueYear: number; reason: 'bankruptcy' } | null

  // Ported in later steps, each with its own types file:
  //  step 5  finances: Record<string, FranchiseFinances>, leagueFinances: LeagueFinances,
  //          popularity (it runs inside the world's March 1 step, between growth and the record)
  //  step 6  gameplay: GameplayState (strategy proficiency, baseline inputs), tradition
  //  step 7  events: EventsState, technology: TechnologyState, labor, talent: TalentState
  //  step 8  players, coaches, gms, retired, evaluations (per-evaluator perceived ratings
  //          with certainty and last evaluation date), scouting capacity
}
