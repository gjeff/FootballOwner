import { RULE_CATALOG } from '@/data/rules/catalog'
import type { GameState, RuleId, RuleValue, RulesState } from '@/types/game'
import type { RuleBound, RuleDefinition, RuleRequirement } from '@/types/rules'
import { structureFits } from '../league/alignment'

// Reading the rules in force (Rules & Innovations §2). Definitions come from the Master Rules
// Catalog; enacted values live in GameState.rules. A rule whose prerequisites aren't met is
// inactive but keeps its value, so switching its parent back on restores it.

/** What rule reads need. Gate events are checked here directly to keep events → rules one-way. */
export type RulesView = {
  rules: Pick<RulesState, 'enacted'>
  events?: Pick<GameState['events'], 'completed'>
  franchises?: readonly unknown[]
}

const BY_ID = new Map(RULE_CATALOG.map((d) => [d.id, d]))

export function getRule(id: RuleId): RuleDefinition {
  const def = BY_ID.get(id)
  if (!def) throw new Error(`Unknown rule: ${id}`)
  return def
}
export const isRuleId = (id: string) => BY_ID.has(id)

/** A rule's enacted value for a game starting in `startYear`: the catalog's column for that year, else its 1890 value. */
export function startValue(def: RuleDefinition, startYear?: number): RuleValue {
  const key = startYear === undefined ? undefined : String(startYear)
  return key !== undefined && def.startValues && key in def.startValues ? def.startValues[key]! : def.initial
}

/**
 * A new league's rulebook: every catalog rule at its value for the start year (Draft 18: 1890 and
 * 2026 columns). A later start counts every change as made before the game began (no history,
 * no reversal windows, no cooldowns).
 */
export function initialRules(startYear?: number): RulesState {
  return {
    enacted: Object.fromEntries(RULE_CATALOG.map((d) => [d.id, startValue(d, startYear)])),
    pending: [],
    proposals: [],
    history: [],
    cooldowns: {},
  }
}

/** The enacted value, active or not. Unknown ids read as undefined. */
export const ruleValue = (s: RulesView, id: RuleId): RuleValue | undefined => s.rules.enacted[id]

/** Whether one requirement holds, against the given enacted values. */
export function meets(s: RulesView, req: RuleRequirement, enacted = s.rules.enacted): boolean {
  if ('future' in req) return false
  if ('event' in req) return !!s.events?.completed[req.event]
  const v = enacted[req.rule]
  if (req.is !== undefined && v !== req.is) return false
  if (req.not !== undefined && v === req.not) return false
  if (req.atLeast !== undefined && !(typeof v === 'number' && v >= req.atLeast)) return false
  // A parent that is itself inactive deactivates its dependents too.
  return isActive(s, req.rule, enacted)
}

/** Prerequisites met: the rule is in force (its value applies) and can be edited. */
export function isActive(s: RulesView, id: RuleId, enacted = s.rules.enacted): boolean {
  return getRule(id).requires.every((r) => meets(s, r, enacted))
}

/** Whether an option of an options rule is available now. A division structure the league is too small for isn't (Schedule Generation review §3). */
export function isOptionAvailable(s: RulesView, id: RuleId, option: string, enacted = s.rules.enacted): boolean {
  const def = getRule(id)
  if (def.kind !== 'options') return false
  if (id === 'DIVISION_STRUCTURE' && s.franchises && !structureFits(option, s.franchises.length)) return false
  return (def.optionRequires?.[option] ?? []).every((r) => meets(s, r, enacted))
}

/**
 * Whether a rule is in force with an effect: active, and true, a positive number, or an option
 * other than none/prohibited. Settings and events ask by catalog id (e.g. 'FORWARD_PASS_ALLOWED').
 */
export function hasRule(s: RulesView, id: RuleId): boolean {
  if (!isRuleId(id) || !isActive(s, id)) return false
  const v = ruleValue(s, id)
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v > 0
  return typeof v === 'string' && !['None', 'Prohibited', 'No Championship Game', 'No Blackouts'].includes(v)
}

/** A number rule's value in force, or `fallback` when it is off (null) or inactive. */
export function numberRule(s: RulesView, id: RuleId, fallback: number): number {
  const v = ruleValue(s, id)
  return isActive(s, id) && typeof v === 'number' ? v : fallback
}

/** An options rule's value in force, or `fallback` when inactive. */
export function optionRule(s: RulesView, id: RuleId, fallback: string): string {
  const v = ruleValue(s, id)
  return isActive(s, id) && typeof v === 'string' ? v : fallback
}

/** Resolve a bound that may depend on other rules or league size. */
export function resolveBound(s: RulesView, bound: RuleBound, enacted = s.rules.enacted): number {
  if (typeof bound === 'number') return bound
  if ('leagueSize' in bound) return s.franchises?.length ?? 0
  if ('perEvent' in bound) return Math.min(bound.cap, bound.base + bound.perEvent.filter((id) => s.events?.completed[id]).length)
  const v = enacted[bound.rule]
  return (typeof v === 'number' ? v : 0) * (bound.factor ?? 1) + (bound.offset ?? 0)
}

/**
 * Gate events a later start's rulebook relies on (Into the Future §6): for every rule that starts
 * away from its 1890 value, the discoveries that make the rule, and the option chosen, available.
 * A takeover start marks them as already happened, so nothing enacted is inactive on day one.
 */
export function startingGateEvents(enacted: RulesState['enacted']): string[] {
  const out = new Set<string>()
  const events = (reqs: RuleRequirement[] | undefined) => {
    for (const r of reqs ?? []) if ('event' in r) out.add(r.event)
  }
  for (const def of RULE_CATALOG) {
    const v = enacted[def.id]
    if (v === undefined || v === def.initial) continue
    events(def.requires)
    if (def.kind === 'options' && typeof v === 'string') events(def.optionRequires?.[v])
  }
  return [...out].sort()
}
