import type { Phase } from './game'

// Events, News & Innovations (see "Detail - Events & News"). Definitions are configuration
// (src/data/events/*.json); everything under "Saved state" lives in the game save.

// ---- Configuration ----

export interface RequirementDefinition {
  checkFunction: string
  parameterList: unknown[]
}

export interface ActionDefinition {
  actionFunction: string
  parameterList: unknown[]
}

export type EventType = 'World' | 'Cultural' | 'Innovation' | 'Rule' | 'Opportunity' | 'League' | 'News' | 'Gameplay' | 'NonGameInjury'
export type TriggerType = 'Scheduled' | 'Random' | 'Conditional' | 'Triggered' | 'Weighted' | 'Explicit'
export type WorldEventMode = 'Unrestricted' | 'Historical' | 'Fictional'
export type Importance = 'Dialog' | 'Alert' | 'Major' | 'Minor' | 'Normal' | 'Invisible'
export type TargetType = 'Player' | 'Coach' | 'Franchise' | 'League' | 'Economy' | 'None'
export type EffectDirection = 'Positive' | 'Negative' | 'Neutral'
export type NewsCategory = 'player' | 'coach' | 'franchise' | 'league' | 'world' | 'innovation'

export interface VariableDefinition {
  name: string
  /** A Variable Source id, or a built-in: randomInteger, randomTeam, randomCity. */
  source: string
  parameterList?: unknown[]
  /** References whose values may not be picked again, e.g. ["$var.aggressorCountry"]. */
  exclude?: string[]
}

export interface TriggerData {
  triggerEventId?: string
  triggerSignal?: string
  /** Whole League Years after the trigger before this becomes eligible. */
  minimumDelay?: number
  /** Optional end of the eligibility window, in League Years after the trigger. */
  maximumDelay?: number
  /** Forced at the last evaluation in the window if it hasn't happened (hard requirements still apply). */
  guaranteedByDeadline?: boolean
}

/** A frequency multiplier that applies while its requirements hold. */
export interface FrequencyModifier {
  requirementsList: RequirementDefinition[]
  multiplier: number
}

export interface ContinuingActionBlock {
  phaseAllowed?: Phase[]
  requirementsList?: RequirementDefinition[]
  actionList: ActionDefinition[]
}

export interface NewsData {
  category?: NewsCategory
  /** Not published at all, even when relevant. Effects still apply. */
  silent?: boolean
}

export interface HistoryData {
  retainCompletion?: boolean
  includeInInnovationHistory?: boolean
  /** 0-100. Long-term significance, separate from presentation importance. */
  historicalImportance?: number
}

/** Innovation-specific data: what the innovation does to background factors as it spreads. */
export interface InnovationData {
  category: string
  /** Years from occurrence to full adoption (an S-curve). 0 = immediate. */
  adoptionYears?: number
  /** Added to the reach of each fan level at full adoption (Popularity §14.3). */
  reach?: { market?: number; national?: number }
  /** Added to news exposure at full adoption (§18.7). */
  exposure?: number
  /**
   * Talent Pool effects at full adoption (§15.7, §15.8): years added to Peak Development and
   * Decline Ages, points added to the Football Development Environment, and the share of a
   * career's value no longer lost to injury.
   */
  talent?: { peakAge?: number; declineAge?: number; development?: number; injury?: number }
  /** Added to Fan Travel Accessibility of each tier at full adoption (T&I §4.6–4.7). */
  fanTravel?: { metro?: number; market?: number; national?: number }
  /** Share of the Travel Cost Index removed at full adoption, 0-1 (T&I §4.3). Effects multiply. */
  travelCost?: number
  /**
   * Gameplay Baselines effects at full adoption (§3.4, §8, §9.3, §10.5): shares of game injury
   * chance and severity removed, a boost to strategic adaptation rates, the share of rain and snow
   * effects a better surface removes, and team travel speed added, in mph.
   */
  gameplay?: { injuryRate?: number; injurySeverity?: number; adaptation?: number; surface?: number; travelSpeed?: number }
  /** Starts an electronic medium's public accessibility curve (T&I §5.3–5.4). */
  accessibility?: {
    medium: 'radio' | 'television' | 'cable' | 'internet'
    /** Share of the population with access in the year it arrives. */
    seed: number
    /** Logistic growth rate per year in a normal economy. */
    growth: number
    /** Saturation level the share approaches. */
    ceiling: number
  }
}

export interface EventDefinition {
  id: string
  eventType: EventType
  triggerType: TriggerType
  eventFamily?: string
  headlines?: string[]
  descriptions?: string[]
  consequenceDescription?: string
  historicalComment?: string
  variableList?: VariableDefinition[]
  phaseAllowed?: Phase[]
  requirementsList?: RequirementDefinition[]
  frequencyPerYear?: number
  frequencyModifiers?: FrequencyModifier[]
  /** Real-world year. Drives Scheduled timing and what a later-era start counts as done. */
  historicalYear?: number
  /** Scheduled only: ± years under Made-Up Events (Real and No Major Events use the year). */
  madeUpJitter?: number
  triggerData?: TriggerData
  worldEventMode?: WorldEventMode
  maxOccurrences?: number
  /** Minimum League Years between occurrences. */
  cooldown?: number
  importance?: Importance
  actionList?: ActionDefinition[]
  affectedFactors?: string[]
  continuationRequirementsList?: RequirementDefinition[]
  continuingActionList?: ContinuingActionBlock[]
  conclusionActionList?: ActionDefinition[]
  newsData?: NewsData
  historyData?: HistoryData
  innovationData?: InnovationData
}

/** Starts the News-specific generation process (§17.2). */
export interface NewsGenerationProfile {
  id: string
  targetType: TargetType
  effectDirection: EffectDirection
  severityRange: [number, number]
  frequencyPerYear: number
  /** Eligible entities at which frequencyPerYear applies; scales with league size (§18.2). */
  referencePopulation: number
  phaseAllowed?: Phase[]
  /** Off-field incidents follow the season-phase multipliers (§18.3). */
  usePhaseMultipliers?: boolean
  frequencyModifiers?: FrequencyModifier[]
  requirementsList?: RequirementDefinition[]
}

export interface NewsStoryDefinition {
  id: string
  targetType: TargetType
  effectDirection: EffectDirection
  severityRange: [number, number]
  selectionWeight?: number
  headlines: string[]
  descriptions: string[]
  consequenceDescription?: string
  historicalComment?: string
  variableList?: VariableDefinition[]
  phaseAllowed?: Phase[]
  requirementsList?: RequirementDefinition[]
  importance?: Importance
  actionList?: ActionDefinition[]
  /** False when actionList replaces the standard effects (§19.4). Default true. */
  applyDefaultEffects?: boolean
}

export type VariableRecord = Record<string, unknown> & { name: string; weight?: number; requires?: RequirementDefinition[] }

export interface EventCatalog {
  definitions: EventDefinition[]
  profiles: NewsGenerationProfile[]
  stories: NewsStoryDefinition[]
  variables: Record<string, VariableRecord[]>
}

// ---- Saved state ----

export interface EventInstance {
  id: string
  definitionId: string
  startYear: number
  startPhase: Phase
  /** ISO simulation date. */
  startDate: string
  vars: Record<string, unknown>
  targetType?: TargetType
  targetId?: string
  severity?: number
  /** ISO simulation date, when the event has one. */
  expirationDate?: string
  /** Free-form event-specific state. */
  data: Record<string, unknown>
  /** Phase key (year:phase) whose continuing actions already ran, so the first phase isn't run twice. */
  lastContinued?: string
}

export interface CompletionRecord {
  occurrenceCount: number
  firstOccurrenceYear: number
  lastOccurrenceYear: number
}

/** A Triggered event waiting for its window, with the context of what activated it. */
export interface PendingTrigger {
  definitionId: string
  activatedYear: number
  context: Record<string, unknown>
}

export interface NewsItem {
  id: string
  headline: string
  description: string
  consequence?: string
  historicalComment?: string
  category: NewsCategory
  /**
   * Ticker emphasis (Draft 14): gameplay developments (innovations, rule discoveries) are
   * accented, real-life informational news with no gameplay effect is subdued. Absent: normal.
   */
  tone?: 'development' | 'info'
  /** A story from real football or world history: full stories say "News from Real Life". */
  fromRealLife?: boolean
  /**
   * A game story (upset, comeback) belongs to the Game Week it happened in: the ticker shows it
   * only until the next week is played (Jeff, Dec 13). The season's lastWeek key.
   */
  week?: string
  /** A management screen the story points to (route name), e.g. a suggestion's screen. */
  link?: { route: string; label: string }
  year: number
  phase: Phase
  /** When it happened (ISO): the event's own date, or a day within its phase. Just the year
   *  ("1920") for innovation history entries, which only record the year. */
  date: string
  /** How it was presented; Dialog items are queued until acknowledged. */
  display: 'dialog' | 'breaking' | 'normal'
  /** Breaking News keeps preferential ticker placement while the game is in this phase. */
  presentedIn: string
  teamId?: string
  relevance: number
  /** The ticker drops the story after this date (ISO); it stays in the news history. */
  expires?: string
  /** Which catalog event or story this was (definition id), for the review screen. */
  kind?: string
  /** A minor off-field story: at most one is shown per review (Jeff, Dec 15). */
  light?: boolean
  /**
   * The ticker carries only the outside world (Jeff, Dec 15): real life, real-life football,
   * changes to football, and world events. Absent: the story belongs to the review screen.
   */
  ticker?: TickerKind
  /** The ticker label adds the year of a story looked back on ("In Real-Life Football, 1958"). */
  lookBack?: number
  /** Opened by the player: off the ticker for good. */
  read?: boolean
}

export type TickerKind = 'life' | 'football' | 'changes' | 'world'

export interface InnovationHistoryEntry {
  definitionId: string
  year: number
  headline: string
  historicalImportance: number
}

export interface EventsState {
  /**
   * World and cultural events, decided ahead of time (Economy §9.5): past, current and future
   * (undisclosed). Fictional events are generated through scheduledThrough (null = none are);
   * majorEvents is false under No Major Events, when only sports and cultural events happen.
   */
  /** Scheduled definitions: the League Year each will happen (jittered under Made-Up Events). */
  scheduledYears: Record<string, number>
  active: EventInstance[]
  completed: Record<string, CompletionRecord>
  pending: PendingTrigger[]
  news: NewsItem[]
  /** News ids waiting for the player to acknowledge, oldest first. */
  dialogQueue: string[]
  /** Franchise Management Suggestion template -> earliest League Year it may come up again. */
  suggestionCooldowns: Record<string, number>
  innovationHistory: InnovationHistoryEntry[]
  /** Explicit events requested by other subsystems, run at the next processing point (§6.8). */
  requests: { definitionId: string; context: Record<string, unknown> }[]
  /** Processing keys already run (year:phase:stage), to prevent duplicates. Current year only. */
  processed: string[]
  nextId: number
  /** Off-field news about players this League Year, for Man of the Year: severity of the good less the bad, and the best good story. */
  deeds?: Record<string, { points: number; best: number; headline?: string }>
  /** Real-life stories already used, by id: none is told twice. Absent in older saves. */
  realLifeShown?: string[]
}
