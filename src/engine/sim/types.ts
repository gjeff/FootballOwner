import type { GameplayBaselines } from '@/data/gameplayBaselines'
import type { RuleAdjustments } from '@/data/rules/effects'
import type { PlayerAttributes, Position } from '@/types/people'

// Football Simulation Engine contract (Detail - Football Simulation Engine §1). The engine is
// standalone: plain inputs in, results out. No Vue, no persistence, no GameState, no writes.
// The adapter (adapter.ts) builds inputs from a saved league; Game Week orchestration (step B)
// will apply the outputs through the systems that own them.

// ---- Inputs ----

/** Active rules for one game, read from the enacted rules (never from the calendar year). */
export interface SimRules {
  fieldLength: number
  fieldWidth: number
  endZoneDepth: number
  gameMinutes: number
  periods: 2 | 3 | 4
  overtime: 'none' | 'suddenDeath' | 'fixedPeriod' | 'equalPossession'
  overtimeMinutes: number
  downs: number
  firstDownDistance: number
  forwardPass: boolean
  passingFreedom: number
  blockingFreedom: number
  /** Contact safety rules (points) and protective equipment (level): catastrophic injuries fall with both. */
  contactSafety: number
  protectiveEquipment: number
  inGameCoaching: number
  /** 0-1 share of the field width the ball can be spotted across. */
  hashMarkWidth: number
  points: { touchdown: number; fieldGoal: number; safety: number; kickConversion: number; playConversion: number }
  /** Yards beyond which a field goal is worth a point more; null = disabled. */
  fieldGoalBonusDistance: number | null
  /** Yard line for kick conversions; null = unrestricted (the kicker picks). */
  kickConversionDistance: number | null
  playConversionDistance: number
  goalpostWidthFeet: number
  goalpostAtEndLine: boolean
  kickoffLocation: number
  touchbackLocation: number
  kickoffTouchbackLocation: number
  kickoffFormat: 'rugby' | 'traditional' | 'protected' | 'none'
  puntFormat: 'onside' | 'traditional' | 'prohibited'
  /** Where the defense takes over after a missed (not blocked) field goal (MISSED_FG_POSSESSION). */
  missedFieldGoal: 'touchback' | 'lineOfScrimmage' | 'spotOfKick'
  possessionRecovery: 'none' | 'onside' | 'scrimmage' | 'both'
  officials: number
  replay: 'none' | 'officialReview' | 'coachChallenges'
  substitution: 'noReentry' | 'limitedReentry' | 'restricted' | 'unlimited'
  playersOnField: number
  penaltySeverity: number
  clockStoppage: 'continuous' | 'limited' | 'traditional' | 'extended' | 'everyPlay'
  /** Seconds; null = unrestricted. */
  playClock: number | null
  timeoutsPerHalf: number
  halftimeMinutes: number
}

export interface SimPlayer {
  id: string
  name: string
  position: Position
  secondaryPosition: Position | null
  age: number
  /** Actual attributes: execution only. Selection never reads them. */
  attributes: PlayerAttributes
  character: number
  fame: number
  /** The head coach's perceptions (coordinators share them, §4). */
  perceived: { pass: number; run: number }
  /** Coach's practice view of kicking (no perceived technical catalog; see KICKING_VIEW_SD). */
  perceivedKicking: number
  /** Shared organizational medical view. */
  medicalDurability: number
  /** His position's Decline Age (retirement risk after serious injuries). */
  declineAge: number
  /** Accumulated fatigue 0-100 coming into the game. */
  fatigue: number
  /** Temporary impairment 0-1 from an active injury when medically cleared to play. */
  impairment: number
}

/** The coaching staff as the engine sees it (General Management & Coaching §5-§6): HC and coordinators already combined. */
export interface SimCoach {
  /** Each unit's Tactician (play selection, adjustments, a very small execution edge), specialty applied. */
  tactician: { offense: number; defense: number }
  /** The head coach's own game management (final-down decisions, clock): role-specific, not blended. */
  gameManagement: number
  /** Each unit's Disciplinarian: penalties and mental mistakes. */
  disciplinarian: { offense: number; defense: number }
  /** Start-of-game and after-break lift. */
  motivator: number
  /** Staff Player Evaluation (the kicking read). */
  evaluation: number
  /** Pass/Run Tendency, 0 run … 100 pass; 50 = the era's convention under the rules in force (§5.7). */
  passTendency: number
  /** Defensive lean, 0 defend the run … 100 defend the pass. */
  defendPassTendency: number
}

export interface SimTeam {
  id: string
  name: string
  abbreviation: string
  /** Medically available players only (§6: medical availability is absolute). */
  players: SimPlayer[]
  coach: SimCoach
}

export interface Weather {
  temperature: number
  precipitation: 'none' | 'rain' | 'heavyRain' | 'snow'
  windMph: number
  humidity: number
  indoors: boolean
}

/** League-wide reference levels so absolute-scale outcomes (kicks, fumbles) stay calibrated to "average". */
export interface LeagueReference {
  kickPower: number
  kickAccuracy: number
  security: number
  returner: number
  discipline: number
  tackle: number
}

export interface GameInput {
  gameId: string
  /** Date of the game (ISO), for presentation only. */
  date: string
  home: SimTeam
  away: SimTeam
  neutralSite: boolean
  rules: SimRules
  baselines: GameplayBaselines
  /** What rule changes move outside the baselines (fair catches, commercials...). Missing = nothing. */
  adjustments?: RuleAdjustments
  reference: LeagueReference
  weather: Weather
  /** Playing surface (Stadium & Facilities §7). Missing = natural grass. */
  surface?: 'grass' | 'turf'
  /** Attendance and capacity (atmosphere and crowd effects); attendance is set before the game. */
  attendance: number
  capacity: number
  /** Share of the crowd supporting the home team, 0-1. */
  homeShare: number
  /** Talent Pool career attractiveness (0-100; 50 = no better than ordinary work). */
  careerAttractiveness: number
  /** Fixed before simultaneous games (§13, §14). */
  importance: number
  /** Elimination games must produce a winner (§10). */
  elimination: boolean
  /** Early-down punts and field goals: computed once per game from rules and environment (§4). */
  earlyKicks?: boolean
  /** Owner's franchise, for highlight status colors; null = neutral. */
  ownerTeamId: string | null
  seed: number
  /** Keep a full play-by-play trace (developer diagnostics). Plays are always kept for the current game. */
  detailed?: boolean
}

// ---- Outputs ----

export type StatKey =
  | 'gp' | 'gs' | 'snapsOff' | 'snapsDef' | 'snapsSt'
  | 'fumbles' | 'fumblesLost' | 'penalties' | 'penaltyYds'
  | 'passAtt' | 'passComp' | 'passYds' | 'passTd' | 'passInt' | 'passLong' | 'sacksTaken' | 'sackYdsLost' | 'passConv'
  | 'rushAtt' | 'rushYds' | 'rushTd' | 'rushLong' | 'rushFirstDowns' | 'rushConv'
  | 'targets' | 'rec' | 'recYds' | 'recTd' | 'recLong' | 'yac' | 'recFirstDowns' | 'recConv'
  | 'blockOpps' | 'blockExec' | 'blockContrib' | 'sacksAllowed'
  | 'tackles' | 'tfl' | 'sacks' | 'sackYds' | 'passesDefended' | 'int' | 'intYds' | 'intTd' | 'forcedFumbles' | 'fumbleRec' | 'fumbleRecYds' | 'fumbleRecTd' | 'safeties'
  | 'fga' | 'fgm' | 'fgLong' | 'fgBlocked' | 'convKickAtt' | 'convKickMade' | 'kickoffs' | 'kickoffYds' | 'kickoffTouchbacks' | 'kickoffOob' | 'onsideAtt' | 'onsideRec'
  | 'punts' | 'puntGross' | 'puntNet' | 'puntLong' | 'puntsBlocked' | 'puntTouchbacks' | 'puntsInside20' | 'puntRecoveries'
  | 'kr' | 'krYds' | 'krTd' | 'krLong' | 'pr' | 'prYds' | 'prTd' | 'prLong' | 'fairCatches' | 'stTackles' | 'kicksBlocked'
  /** Team player of the game, overall (season/playersOfGame.ts). */
  | 'pog'
  | 'perfOpp' | 'perfExec' | 'perfExp' | 'perfContrib'

/** Sparse per-player game line. Rates are derived from raw totals; "Long" keys keep the max. */
export type StatLine = Partial<Record<StatKey, number>>

export type Severity = 'minor' | 'moderate' | 'serious' | 'major'

export interface InjuryOutcome {
  playerId: string
  teamId: string
  severity: Severity
  /** Days unavailable from the game date (0 = can play the next game). */
  days: number
  /** Sampled from retirementRisk for testing; the real decision is made at recovery (step B). */
  careerEnding: boolean
  /** Chance the player retires when he recovers (0 for minor and moderate injuries). */
  retirementRisk: number
  catastrophic: 'death' | 'disability' | null
  /** Stayed in the game impaired (minor only). */
  continued: boolean
  /** Suggested permanent consequences for Player Development to apply (§6). */
  durabilityLoss: number
  physicalLoss: number
  playIndex: number
}

export interface PlayerCondition {
  playerId: string
  teamId: string
  snaps: number
  /** Short-term fatigue at the final whistle (in-game only; not persisted). */
  shortTermFatigue: number
  /** Accumulated fatigue after the game, before postgame recovery days. */
  accumulatedFatigue: number
}

export type PlayType = 'rush' | 'pass' | 'sack' | 'kneel' | 'punt' | 'fieldGoal' | 'kickoff' | 'rugbyKickoff' | 'conversionKick' | 'conversionPlay' | 'penalty' | 'scrimmageRecovery'

export interface HighlightTag {
  text: string
  title?: string
  /** Relative to the owner's franchise. */
  titleStatus: 'Green' | 'Red' | 'Yellow' | 'Neutral'
  icon: 'touchdown' | 'fieldGoal' | 'safety' | 'turnover' | 'bigPlay' | 'injury' | 'stop' | 'leadChange' | 'catastrophe'
}

export interface PlayRecord {
  index: number
  period: number
  /** Seconds left in the period at the snap. */
  clock: number
  offense: 0 | 1 // 0 home, 1 away
  down: number
  toGo: number
  /** From the offense's own goal line. */
  ballOn: number
  type: PlayType
  yards: number
  text: string
  /** Scoring on this play (team index and points), conversion included. */
  score?: { team: 0 | 1; points: number; kind: 'touchdown' | 'fieldGoal' | 'safety' | 'conversion' }
  turnover?: 'fumble' | 'interception' | 'downs' | 'puntRecovery' | 'kickoff'
  penalty?: { team: 0 | 1; yards: number; accepted: boolean; category: 'procedural' | 'competitive' | 'safety'; nullified: boolean; playerId?: string }
  injuries?: string[]
  /** Home win probability after the play. */
  wp: number
  scoreAfter: [number, number]
  highlight?: HighlightTag
  badCall?: boolean
}

export type DriveResult = 'touchdown' | 'fieldGoal' | 'missedFieldGoal' | 'punt' | 'downs' | 'fumble' | 'interception' | 'safety' | 'endOfHalf' | 'endOfGame' | 'puntRecovered'

export interface DriveRecord {
  team: 0 | 1
  period: number
  startClock: number
  endClock: number
  endPeriod: number
  /** From the driving team's own goal line. */
  startBallOn: number
  endBallOn: number
  plays: number
  yards: number
  result: DriveResult
  scoreAfter: [number, number]
  firstPlay: number
  lastPlay: number
  /** Per-player stat changes during the drive (sparse). */
  statDeltas: Record<string, StatLine>
}

export interface TeamTotals {
  points: number
  periodPoints: number[]
  plays: number
  firstDowns: number
  rushAtt: number
  rushYds: number
  passAtt: number
  passComp: number
  passYds: number
  sacksTaken: number
  rushYdsAllowed: number
  passYdsAllowed: number
  fumbles: number
  giveaways: number
  takeaways: number
  penalties: number
  penaltyYds: number
  punts: number
  fga: number
  fgm: number
  possessionSeconds: number
  drives: number
  scoringOpportunities: number
}

export interface EnjoymentInputs {
  scoringPlays: number
  scoringOpportunities: number
  /** Distinct play types weighted by use, 0-1. */
  variety: number
  explosivePlays: number
  elapsedSeconds: number
  liveSeconds: number
  interruptionSeconds: number
  calledPenalties: number
  badCalls: number
  /** Contact intensity proxy (rushes with mass momentum, tackles). */
  physicality: number
  injuries: number
  seriousInjuries: number
  catastrophic: number
  drama: GameDrama
}

export interface GameDrama {
  leadChanges: number
  lateLeadChanges: number
  /** Sum of absolute win probability swings. */
  uncertainty: number
  /** Largest deficit the winner overcame (points). */
  comeback: number
  /** Winner's pregame win probability (lower = bigger upset). */
  winnerPregameWp: number
  decisiveMoments: number
}

export interface CandidateEvent {
  kind: 'catastrophicInjury' | 'upset' | 'comeback' | 'shutout'
  teamId?: string
  playerId?: string
  detail: string
  /** Numbers for the story, e.g. a comeback's deficit and the score and period when it was deepest. */
  data?: Record<string, number>
}

export interface GameResult {
  engineVersion: number
  gameId: string
  seed: number
  homeId: string
  awayId: string
  score: [number, number]
  periodScores: [number[], number[]]
  overtimePeriods: number
  winner: 0 | 1 | null
  /** Decided by coin flip after pathological scoreless overtime (should never happen in normal rules). */
  decidedByLot: boolean
  plays: PlayRecord[]
  drives: DriveRecord[]
  playerStats: Record<string, StatLine>
  /** Players who started (by team index). */
  starters: [string[], string[]]
  team: [TeamTotals, TeamTotals]
  injuries: InjuryOutcome[]
  condition: PlayerCondition[]
  enjoyment: EnjoymentInputs
  events: CandidateEvent[]
  pregameWp: number
  weather: Weather
  attendance: number
  /** Calibration-only measurements for the test harness (§12, §16). */
  diagnostics: { lateGamePerformance: number; averagePerformance: number }
}
