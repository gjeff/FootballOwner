import type { RuleId, RuleValue } from './game'

// League Rules definitions (Rules & Innovations §2). The definitions are data
// (data/rules/catalog.ts, generated from the Master Rules Catalog); the enacted values live in
// GameState.rules.

/**
 * A bound that depends on other rules, the league or discoveries: kickoff spot ≤ half the field,
 * playoff teams ≤ league size, Protective Equipment ≤ 1 + helmet discoveries.
 */
export type RuleBound =
  | number
  | { rule: RuleId; factor?: number; offset?: number }
  | { leagueSize: true }
  | { base: number; perEvent: string[]; cap: number }

/**
 * What must hold for a rule (or one of its options) to be in force and editable.
 * - rule: another rule's enacted value (`is`, `not`, or `atLeast` for numbers)
 * - event: a discovery or technology event that must have happened (Draft 14 Event Gates).
 *   Ids starting TBD_ are gated in the catalog with no gate event yet, so never met.
 * - future: not obtainable yet in any game
 */
export type RuleRequirement =
  | { rule: RuleId; is?: RuleValue; not?: RuleValue; atLeast?: number }
  | { event: string }
  | { future: true }

/**
 * How an enacted change can be undone. Rules marked `always` can be changed back freely;
 * `window` changes are locked in for a number of years, by whole rule, individual adopted
 * proposal, or individual option transition.
 */
export type RuleReversal =
  | { kind: 'always'; scope?: 'proposal' }
  | { kind: 'window'; years: number; scope: 'rule' | 'proposal' | 'transition' }

/**
 * direct: the commissioner sets the value. composite: the value moves only through individual
 * adopted proposals. proposal: ordinal levels moved by proposals.
 */
export type RuleControl = 'direct' | 'composite' | 'proposal'

interface RuleBase {
  id: RuleId
  name: string
  category: string
  control: RuleControl
  /** Catalog implementation type (engine parameter, baseline adjustment, workflow, finance...). */
  implementation: string
  /** 1890 enacted value. null is the rule's off state (None, Disabled, Unrestricted). */
  initial: RuleValue
  /**
   * Enacted value for a game starting in a later era, keyed by start year (Draft 18 adds 2026).
   * Missing years start at `initial`.
   */
  startValues?: Record<string, RuleValue>
  /** Value used when the rule is first switched on or becomes active. */
  defaultValue?: RuleValue
  requires: RuleRequirement[]
  reversal: RuleReversal
  /** Labor concessions may change it during a strike (Rules §6). */
  strikeEligible: boolean
  effects: string | null
  notes: string | null
  /** Catalog text the structured fields were read from. */
  catalog: { availability: string; initial: string; step: string; limits: string; reversibility: string; startValues?: Record<string, string> }
}

export interface NumberRule extends RuleBase {
  kind: 'number'
  unit: string
  min: RuleBound
  max: RuleBound
  /** Changes are whole multiples of this. */
  step: number
  /** Largest net change from the enacted value in one League Year; null = no annual limit. */
  annualLimit: number | null
  /** Present when the rule can be switched off; the label for that state. */
  noneLabel?: string
}

export interface OptionsRule extends RuleBase {
  kind: 'options'
  /** At most one transition a League Year. */
  options: string[]
  /** Options with requirements of their own; unlisted options are available with the rule. */
  optionRequires?: Record<string, RuleRequirement[]>
}

export interface BooleanRule extends RuleBase {
  kind: 'boolean'
}

export type RuleDefinition = NumberRule | OptionsRule | BooleanRule

// ---- Proposals (Draft 13 §8) ----

/** One change a proposal makes: set a value, move by a delta, or step toward a target within the annual limit. */
export type ProposalChange =
  | { ruleId: RuleId; set: RuleValue }
  | { ruleId: RuleId; delta: number }
  | { ruleId: RuleId; target: number }

/** A reusable proposal from the catalog's Rule Proposals sheet (data/rules/proposals.ts). */
export interface ProposalTemplate {
  id: string
  title: string
  changes: ProposalChange[]
  /** Proposal-level gates (Event Gates sheet). */
  requires: { event: string }[]
  /** When the real-life equivalent happened, if it did; weights offers under Real-World events. */
  historicalYear: number | null
  historicalNote: string | null
  catalog: { change: string; availability: string | null; status: string | null }
}
