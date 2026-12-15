import type { GameState, PendingDecision } from '@/types/game'

// A new owner sets his Team Settings before he hires anyone (Jeff, Dec 15): the first decision of
// every new game, ahead of the GM. Like a job whose prerequisite is open, the staff vacancies wait
// for it. The game store raises it, so simulations and saves from before it are unaffected.

const KIND = 'teamDirection'

export const teamDirectionOf = (s: GameState): PendingDecision | null => s.decisions.find((d) => d.kind === KIND) ?? null

export function raiseTeamDirection(s: GameState): GameState {
  if (!s.userFranchiseId || teamDirectionOf(s)) return s
  const decision: PendingDecision = {
    id: `direction-${s.userFranchiseId}`,
    kind: KIND,
    mandatory: true,
    createdOn: s.clock.date,
    refs: { franchiseId: s.userFranchiseId },
  }
  return { ...s, decisions: [decision, ...s.decisions] }
}

/** The owner is done with his Team Settings (they can still change at any time): hiring can begin. */
export function confirmTeamDirection(s: GameState): GameState {
  return teamDirectionOf(s) ? { ...s, decisions: s.decisions.filter((d) => d.kind !== KIND) } : s
}
