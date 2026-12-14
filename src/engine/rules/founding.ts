import { RULE_CATALOG } from '@/data/rules/catalog'
import type { GameState, PendingRuleChange, RuleId, RuleValue } from '@/types/game'
import { eventsCompletedBy } from '../events/engine'
import { initialRules, startingGateEvents } from './rules'
import { isDirectlyEditable, proposedRules, validatePending, type RuleIssue, type ValidationView } from './validate'

// A new league's starting rulebook (Jeff, Dec 14). Starting a brand-new league, the owner may set
// any rule he could ever set to any value possible from the start: the era's discoveries and each
// rule's prerequisites, options, bounds and combinations still apply; yearly limits, reversal
// windows and the year-to-year steps don't. Rules that move only through proposals keep their
// era values. An existing league's rulebook is the one it has.

/** What deciding the starting rules is judged against: the era's rulebook and discoveries. */
export function foundingRuleView(startYear: number, events: GameState['options']['events'], teamCount: number): ValidationView {
  const enacted = initialRules(startYear).enacted
  const done = new Set([...eventsCompletedBy(startYear, events), ...startingGateEvents(enacted)])
  const completed = Object.fromEntries([...done].map((id) => [id, { occurrenceCount: 1, firstOccurrenceYear: startYear - 1, lastOccurrenceYear: startYear - 1 }]))
  return {
    rules: { enacted, history: [] },
    events: { completed } as ValidationView['events'],
    franchises: Array.from({ length: teamCount }),
    clock: { leagueYear: startYear - 1 },
  }
}

/** The changes from the era's rulebook, as pending changes (only rules set directly). */
export function foundingChanges(view: ValidationView, chosen: Record<RuleId, RuleValue>): PendingRuleChange[] {
  return Object.entries(chosen)
    .filter(([id, v]) => RULE_CATALOG.some((d) => d.id === id && isDirectlyEditable(d)) && v !== view.rules.enacted[id])
    .map(([ruleId, value]) => ({ ruleId, value }))
}

export function foundingIssues(view: ValidationView, chosen: Record<RuleId, RuleValue>): RuleIssue[] {
  return validatePending(view, foundingChanges(view, chosen), { founding: true })
}

/**
 * The starting rulebook with the owner's choices, leaving out any that don't hold (as March 1
 * does with a pending batch). Returns the enacted values.
 */
export function foundingRulebook(view: ValidationView, chosen: Record<RuleId, RuleValue>): Record<RuleId, RuleValue> {
  let changes = foundingChanges(view, chosen)
  for (;;) {
    const issues = validatePending(view, changes, { founding: true })
    if (!issues.length) break
    const bad = new Set(issues.map((i) => i.ruleId))
    const next = changes.filter((c) => !bad.has(c.ruleId))
    if (next.length === changes.length) return view.rules.enacted
    changes = next
  }
  return proposedRules(view.rules.enacted, changes)
}
