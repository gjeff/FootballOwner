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

import type { SeasonAwards } from './awards'
import type { TrainingCampState } from './camp'
import type { AcquisitionState } from './acquisition'
import type { Review } from './review'
import type { ScoutingState } from './scouting'
import type { YearPlan } from './calendar'
import type { EconomyState, FranchiseDemographics, WorldEventsState, WorldState } from './world'
import type { EventsState } from './events'
import type { TechnologyState } from './technology'
import type { Coach, Gm, Player, Position, RetiredPerson } from './people'
import type { TalentState } from './talent'
import type { SeasonState, StatsHistory, TeamSeasonTotals } from './season'
import type { FranchiseFinances } from './finance'
import type { LeagueFinances } from './league'

export const SAVE_VERSION = 22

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
  /** The player's founding venue choice at New Game (Stadium & Facilities §5): a foundingOptions id. */
  stadiumOption?: string
  /** Later: hides or defaults screens for new players. */
  complexity: Complexity
  /** 1 = baseline. Set by difficulty, not directly. */
  injuryFrequency: number
  /** 1 = baseline, higher = more accurate. Set by difficulty, not directly. */
  scoutingAccuracy: number
  /**
   * Standardized City Populations (Jeff, Dec 14): every city the same population and every
   * market the same size, and every trip the league's average distance, so where a club plays
   * gives it no built-in edge. Off by default.
   */
  standardCities?: boolean
  allowTeamsToFold: boolean
  /** Shown as "Allow strikes"; the internal name stays in case lockouts ever arrive. */
  allowLaborStoppages: boolean
  events: EventSource
  /** Separate allowances for free agency (incl. important renewals/releases) and the draft. */
  personnelInvolvement: { freeAgency: PersonnelInvolvement; draft: PersonnelInvolvement }
  finances: {
    /** Initial Franchise Capital: the player's franchise starting cash, in the start year's
     *  dollars. Not personal wealth (removed): there is no later re-investment, and shortfalls
     *  are covered by automatic borrowing. */
    initialCapital: number
  }
}

// ---------------------------------------------------------------------------------------
// League, franchises, alignment
// ---------------------------------------------------------------------------------------

export interface League {
  id: string
  name: string
  foundedYear: number
  /**
   * The game continued an existing league (New Game: Continue an Existing League) rather than
   * starting a new one. Missing in older saves: a takeover era's start was an existing league.
   */
  established?: boolean
  /** Generated automatically on expansion, contraction or structure change (never manual). */
  alignment: Alignment
  /** Each completed season's alignment, by League Year, so past standings group teams as they were (Schedule Generation review §4). */
  alignmentHistory?: Record<number, Alignment>
  /** STAND-IN for roster rules (first-draft Talent Pool): roster template and pool size. */
  universe: UniverseConfig
  /** Cities good enough for a club that don't have one, and the year each was first seen to be: investors come forward long after (Jeff, Dec 31). */
  readyCities?: Record<string, number>
  /** Who last became football's highest-paid coach, so the news runs once per new holder (GM & Coaching §15). */
  highestPaidCoachId?: string
}

export interface UniverseConfig {
  /** Players per team, by position. */
  roster: Partial<Record<Position, number>>
  hasGms: boolean
  /** Extra people beyond the team slots, as a fraction of those slots. */
  buffer: { players: number; coaches: number; gms: number }
}

/**
 * Single league, divisions, conferences, or conferences and divisions. A flat league is one
 * conference holding one division; empty names mean "don't show this level".
 */
export interface Alignment {
  conferences: { id: string; name: string; divisions: { id: string; name: string; teamIds: string[] }[] }[]
}

/** A franchise's colors, as CSS hex strings. */
export interface TeamColors {
  primary: string
  accent: string
}

/** A club's move from one city to another. */
export interface FranchiseMove {
  year: number
  from: string
  to: string
  /** What it was called before. */
  name: string
  mascot: string
  /** Help from the new city, part of it paid back if the club leaves before `stayUntil`. */
  assistance: number
  stayUntil: number
}

/** A club that joined a league already playing (Jeff, Dec 31): what its owner paid the league, and what its city put in. */
export interface FranchiseEntry {
  year: number
  fee: number
  assistance: number
  stayUntil: number
}

export interface Franchise {
  id: string
  /** Key into the cities data and the world's metros. Changes on relocation. */
  cityId: string
  /** Location name shown to the player; usually the city, but the player can change it. */
  name: string
  mascot: string
  /** Two or three letters ("CLE"), unique in the league; set at New Game, defaulted from the city. */
  abbreviation: string
  /** Main and accent colors (Jeff, Dec 14). Missing in older saves: teamColorsOf supplies a stable default. */
  colors?: TeamColors
  foundedYear: number
  /** Display only: when an established franchise of a takeover league was founded, before the game began. */
  establishedYear?: number
  /** Every move to another city, oldest first (Jeff, Dec 31). Absent for a club that never moved. */
  moves?: FranchiseMove[]
  /** Set when it joined by expansion. */
  joined?: FranchiseEntry
  /** Set when the franchise folds and moves to GameState.foldedFranchises. */
  foldedYear: number | null
  // Named employees (GM, HC, OC, DC) are found from the people: each holds teamId and, for
  // coaches, role. One source of truth; a missing role is a vacancy.
  settings: TeamSettings
  /** Casual and die-hard fan percentages by geographic level (Demographics §8). */
  fans: FranchiseDemographics
  /** Completed seasons, oldest first: the permanent record (Draft 13 §6 retention). */
  seasons: SeasonResult[]
  // The franchise's money, stadium and financial controls live in GameState.finances.
}

// ---------------------------------------------------------------------------------------
// Owner settings (Draft 13 §2): fixed fields on purpose. League Rules are the opposite: a
// generic, catalog-driven model (see RulesState). The financial controls (ticket pricing,
// player compensation, stadium & facilities, franchise marketing; league marketing and
// Football Education) live with the money: FranchiseFinances.policies and LeagueFinances.
// ---------------------------------------------------------------------------------------

/**
 * Team Settings: 7 groups, 9 displayed values, 8 independent. All 0-100. Same shape for AI
 * franchises, which vary around the league baseline. Persist without annual confirmation.
 */
export interface TeamSettings {
  /** Strong soft priority, not a payroll split. Three values summing to 100; 0-100 extremes allowed. */
  allocation: { offense: number; defense: number; specialTeams: number }
  /** 0 = rushing, 100 = passing. Guides GM and scouts, not play calls (the coaches' tendencies call plays). Era/rule dependent. */
  offensivePhilosophy: number
  /** 0 = defend the run, 100 = defend the pass. Roster investment only; the coaches decide how the defense plays. */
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


// ---------------------------------------------------------------------------------------
// Rules (Rules & Innovations §2-§6; values and limits live in the Master Rules Catalog)
// ---------------------------------------------------------------------------------------

/** Stable catalog id, e.g. 'R-031'. */
export type RuleId = string
/** null is a rule's off state: None, Disabled, Unrestricted. */
export type RuleValue = number | string | boolean | null

/**
 * Generic on purpose: rule definitions (ids, ranges, limits, prerequisites, reversal policy)
 * come from the Master Rules Catalog as data, so adding a rule is a catalog edit, not code.
 * Innovations are the same idea and live with Events.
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
  /** Proposals whose accepted changes make up this value (composite rules can take several). */
  proposalIds?: string[]
}

/** Someone quoted on a rule proposal: a name, what he is, and his player card when he is a player. */
export interface RuleVoice {
  name: string
  role: string
  teamId?: string
  playerId?: string
}

export interface RuleProposal {
  id: string
  templateId: string
  /** Who is pushing it: fans, players, coaches, owners, broadcasters, journalists, ... */
  proponent: string
  /** Who argues for and against. Missing in older saves: picked when shown. */
  voices?: { for: RuleVoice; against: RuleVoice }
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
  proposalIds?: string[]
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
  | 'teamDirection' // a new game's first step: Team Settings, before any hiring (Jeff, Dec 15)
  | 'staffVacancy'
  | 'personnelAcquisition' // three to five firm alternatives, renewals and founding picks (Player Acquisition §4, §9)
  | 'importantRelease' // a preseason cut the owner weighs in on (§8)
  | 'tradeOffer'
  | 'mediaOfferExpiring'
  | 'strikeOnset'
  | 'financialCritical'
  | 'injuryRosterNeed'
  | 'franchiseFailure' // AI franchise at D with debt: replace, shrink, ...
  | 'relocationAdvice' // the New Year's one club that should think about moving (Jeff, Dec 31)
  | 'expansionProtect' // the owner names the players the new clubs can't have (Jeff, Dec 31)
  | 'expansionBid' // investors in a city that has long been ready want a club (Jeff, Dec 31)
  | 'catastrophicInjury' // acknowledgement only: stops automatic advancement once (Simulation Engine §6)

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

export interface SeasonResult {
  year: number
  wins: number
  losses: number
  ties: number
  champion: boolean
  pointsFor: number
  pointsAgainst: number
  /** Compact team totals for sortable standings (Simulation Engine §12). */
  totals?: TeamSeasonTotals
  /** Final competitive ranking (Schedule Generation §12), 1 = first: league-wide, in the conference and in the division. */
  rank?: { league: number; conference: number; division: number }
  /** Original playoff seed in its bracket, when the team qualified (§15). */
  seed?: number
  /** Final status markers (§17): x berth, y division, z top seed, e eliminated, c championship appearance. */
  status?: StandingsMark[]
}

/** Standings status markers (Schedule Generation §17). */
export type StandingsMark = 'x' | 'y' | 'z' | 'e' | 'c'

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
  /** Active franchises only. */
  franchises: Franchise[]
  /** Franchises that folded, kept for their history. */
  foldedFranchises: Franchise[]
  userFranchiseId: string

  rules: RulesState
  references: AnnualReferences | null
  decisions: PendingDecision[]
  /** What happened in the latest Game Week or phase (types/review.ts). Absent before the first, and in older saves. */
  review?: Review | null

  /** Overall Economy, updated each March 1. */
  economy: EconomyState
  /** Population, regional economy and general fan demographics for every area. */
  world: WorldState
  /** Historical and fictional World Events, scheduled ahead of time. */
  worldEvents: WorldEventsState
  /** Events, News & Innovations: what has happened, what is pending, and the news. */
  events: EventsState
  /** Technology & Infrastructure: travel costs and media accessibility. */
  technology: TechnologyState

  // People (first-draft Talent Pool model, to be replaced by the Player Attributes and
  // Coaching & GM designs).
  players: Player[]
  coaches: Coach[]
  gms: Gm[]
  retired: RetiredPerson[]
  /** Talent Pool & Development: athletic baseline, participation and the derived measures. */
  talent: TalentState
  /** Each franchise's perceptions of players and its scouting capacity (Player Attributes §4-§5). */
  scouting: ScoutingState
  /** The year's player market, the owner's personnel decisions and release obligations (Player Acquisition). */
  acquisition: AcquisitionState

  /** Each franchise's money, stadium, financial controls and media deals, by franchise id. */
  finances: Record<string, FranchiseFinances>
  /** The league's own books, media deals, marketing, Football Education and labor relations. */
  leagueFinances: LeagueFinances | null

  /** Final scores, permanently. */
  results: GameResult[]
  champions: Champion[]
  /** Season awards and All-Pro teams, oldest first (Jeff, Dec 29). Absent before the first, and in older saves. */
  awards?: SeasonAwards[]
  /** This year's Training Camp: everyone's plans, then how it went (Jeff, Dec 30). Absent in older saves. */
  trainingCamp?: TrainingCampState
  /** The season being played: schedule, box scores, standings, the latest Game Week's plays. */
  season: SeasonState | null
  /** Last season's per-game detail, kept through the offseason until the next regular season begins. */
  lastSeason: SeasonState | null
  /** Permanent player season lines and league annual totals. */
  stats: StatsHistory

  /** Set when the owner's franchise ends a year at D with debt still owed. */
  gameOver: { leagueYear: number; reason: 'bankruptcy' } | null

  // Ported in later steps, each with its own types file:
  //  step 7  gameplay: GameplayState, tradition (with rules state)
}
