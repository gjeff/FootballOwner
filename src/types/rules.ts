import type { RuleId, RuleValue } from './game'

// League Rules definitions (Rules & Innovations §2). The definitions are data
// (data/rules/catalog.ts, generated from the Master Rules Catalog); the enacted values live in
// GameState.rules.

/** A bound that depends on other rules or the league, e.g. kickoff spot ≤ half the field. */
export type RuleBound = number | { rule: RuleId; factor?: number; offset?: number } | { leagueSize: true }

/**
 * What must hold for a rule (or one of its options) to be in force and editable.
 * - rule: another rule's enacted value (`is`, `not`, or `atLeast` for numbers)
 * - concept: an idea the league must have discovered first (discovery arrives with proposals)
 * - innovation: a technology from Events & Innovations
 * - future: not obtainable yet in any game
 */
export type RuleRequirement =
  | { rule: RuleId; is?: RuleValue; not?: RuleValue; atLeast?: number }
  | { concept: string }
  | { innovation: string }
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
  /** Value used when the rule is first switched on or becomes active. */
  defaultValue?: RuleValue
  requires: RuleRequirement[]
  reversal: RuleReversal
  /** Labor concessions may change it during a strike (Rules §6). */
  strikeEligible: boolean
  effects: string | null
  notes: string | null
  /** Catalog text the structured fields were read from. */
  catalog: { availability: string; initial: string; step: string; limits: string; reversibility: string }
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
