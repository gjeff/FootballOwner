import type { GameState, RuleId, RuleValue } from '@/types/game'

// Reading the rules in force. STAND-IN until rules state is loaded from the Master Rules
// Catalog (step 7): enacted values are empty, so every rule reads as not in force.

export type RulesView = { rules: Pick<GameState['rules'], 'enacted'> }

export const ruleValue = (s: RulesView, id: RuleId): RuleValue | undefined => s.rules.enacted[id]

/**
 * Whether a rule is in force: true, a positive number, or a mode other than none/prohibited.
 * Settings and events ask by catalog id (e.g. 'DRAFT_FORMAT').
 */
export function hasRule(s: RulesView, id: RuleId): boolean {
  const v = ruleValue(s, id)
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v > 0
  return v !== undefined && !['None', 'none', 'Prohibited', 'prohibited', ''].includes(v)
}
