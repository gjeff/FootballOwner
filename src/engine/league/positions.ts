import { optionRule, type RulesView } from '@/engine/rules/rules'
import type { Position } from '@/types/people'

// Era display labels for the stored positional groups (Jeff, Dec 11: store the engine groups,
// show era labels). One-platoon football (substitution limited to no or limited re-entry) uses
// the period's own names: backs, ends and linemen, each playing both ways. PROVISIONAL wording.

const ONE_PLATOON: Partial<Record<Position, string>> = { RB: 'Back', TE: 'End', OL: 'Line', DL: 'Line', EDGE: 'End' }

export const isOnePlatoon = (s: RulesView) => ['No Re-entry', 'Limited Re-entry'].includes(optionRule(s, 'SUBSTITUTION_RULE', 'No Re-entry'))

/** Display order: offense first, then defense and kickers. */
export const POSITION_ORDER: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'EDGE', 'LB', 'DB', 'K', 'P']

export function positionLabel(s: RulesView, position: Position): string {
  return (isOnePlatoon(s) ? ONE_PLATOON[position] : undefined) ?? position
}

/** Primary label, plus the other side in two-platoon football ("RB/LB"). */
export function positionPairLabel(s: RulesView, position: Position, secondary: Position | null): string {
  if (isOnePlatoon(s) || !secondary) return positionLabel(s, position)
  return `${position}/${secondary}`
}
