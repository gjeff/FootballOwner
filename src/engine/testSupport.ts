import type { GameOptions, GameState } from '@/types/game'
import { MEDIA_CATEGORIES } from '@/data/finance'
import { replaceFranchise } from './finance/league/edit'
import { respondToMediaOpportunity } from './finance/edit'
import { scoreOffer } from './finance/media'
import { advance, closeDecision } from './phases/advance'

// Test helpers only. Long simulations stop for decisions like a player would; these act as a
// hands-off owner so a test can play years unattended.

/**
 * A financially sustainable test configuration: the owner's franchise starts with enough
 * capital that decades of unmanaged losses can't end the game. For long-running tests of other
 * subsystems (innovations, demographics, talent, popularity, events), so they don't depend on
 * an unmanaged franchise staying solvent. Finance and Game Over tests use normal capital.
 */
export const sustainable = (options: GameOptions): GameOptions => ({
  ...options,
  finances: { ...options.finances, initialCapital: 1_000_000_000 },
})

/** Resolve every open decision the way a hands-off owner would. */
export function resolveDecisions(s: GameState): GameState {
  for (const d of s.decisions) {
    const teamId = d.refs.franchiseId
    s = d.kind === 'franchiseFailure' && typeof teamId === 'string' ? replaceFranchise(s, teamId) : s
    s = closeDecision(s, d.id)
  }
  return s
}

/** Sign the best worthwhile offer for each of the owner's media opportunities, as an AI owner would. */
export function answerMediaOffers(s: GameState): GameState {
  for (const opp of s.finances[s.userFranchiseId]?.media.opportunities ?? []) {
    const typical = MEDIA_CATEGORIES.find((c) => c.id === opp.category)?.typicalAmount ?? 1
    const best = [...opp.offers].sort((a, b) => scoreOffer(b, 1, typical) - scoreOffer(a, 1, typical))[0]
    s = respondToMediaOpportunity(s, s.userFranchiseId, opp.id, best && scoreOffer(best, 1, typical) > 0 ? best.id : null)
  }
  return s
}

/** One phase forward, acting on whatever needs the owner first. */
export function nextPhase(s: GameState): GameState {
  return advance(answerMediaOffers(resolveDecisions(s)), { kind: 'endOfPhase' }).state
}

/** Advance phase by phase into the next League Year. */
export function finishYear(s: GameState): GameState {
  const year = s.clock.leagueYear
  while (s.clock.leagueYear === year && !s.gameOver) s = nextPhase(s)
  return s
}

/** Advance until the given League Year has started. */
export function playTo(s: GameState, year: number): GameState {
  while (s.clock.leagueYear < year && !s.gameOver) s = nextPhase(s)
  return s
}
