import type { GameState } from '@/types/game'
import { MEDIA_CATEGORIES } from '@/data/finance'
import { replaceFranchise } from './finance/league/edit'
import { respondToMediaOpportunity } from './finance/edit'
import { scoreOffer } from './finance/media'
import { closeFinancialYear } from './finance/yearEnd'
import { closeSeason } from './season/close'
import { advance, closeDecision } from './phases/advance'
import { canFill, hireFromShortlist } from './staff/hiring'
import { createNewGame } from './league/newGame'

// Test helpers only. Long simulations stop for decisions like a player would; these act as a
// hands-off owner so a test can play years unattended.

/** Options for the play helpers. */
export interface PlayOptions {
  /**
   * Test-only financial support: the owner's franchise can't go bankrupt. For long-running
   * tests of other subsystems (innovations, demographics, talent, popularity, events), so they
   * don't depend on an unmanaged franchise staying solvent. Finance and Game Over tests don't
   * use it.
   */
  supported?: boolean
}

/** Financial support for long-running subsystem tests. */
export const SUPPORTED: PlayOptions = { supported: true }

/**
 * Test-only: just before the year-end close, cover exactly the owner's pre-interest shortfall,
 * found by a dry run of the (pure) close. Year-end cash lands at zero: no interest, and no
 * investment income to inflate league revenue. Revenue and expense records are untouched; the
 * support only adds cash. Never part of production code paths.
 */
export function supportFinances(s: GameState): GameState {
  if (s.clock.phase !== 'EndOfLeagueYear') return s
  const id = s.userFranchiseId
  const record = closeFinancialYear(closeSeason(s)).finances[id]?.history.at(-1)
  if (!record || record.year !== s.clock.leagueYear) return s
  const shortfall = -(record.endingCash + record.interestExpense)
  if (shortfall <= 0) return s
  const fin = s.finances[id]!
  return { ...s, finances: { ...s.finances, [id]: { ...fin, cash: fin.cash + shortfall } } }
}

/** Fill the owner's staff vacancies in order, taking each recommendation (else the first candidate). */
export function hireStaffAsSuggested(s: GameState): GameState {
  for (let guard = 0; guard < 12; guard++) {
    const d = s.decisions.find((x) => x.kind === 'staffVacancy' && canFill(s, x))
    if (!d) break
    const ids = Array.isArray(d.refs.candidateIds) ? d.refs.candidateIds : []
    const pick = String(d.refs.suggestedId || ids[0] || '')
    const next = pick ? hireFromShortlist(s, d.id, pick) : s
    s = next.decisions.some((x) => x.id === d.id) ? closeDecision(next, d.id) : next
  }
  return s
}

/** A new game whose owner has already hired from his shortlists, as a hands-off owner would. */
export const createStaffedGame = (...args: Parameters<typeof createNewGame>): GameState => hireStaffAsSuggested(createNewGame(...args))

/** Resolve every open decision the way a hands-off owner would. */
export function resolveDecisions(s: GameState): GameState {
  s = hireStaffAsSuggested(s)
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
export function nextPhase(s: GameState, opts: PlayOptions = {}): GameState {
  const ready = answerMediaOffers(resolveDecisions(s))
  return advance(opts.supported ? supportFinances(ready) : ready, { kind: 'endOfPhase' }).state
}

/** Advance phase by phase into the next League Year. */
export function finishYear(s: GameState, opts: PlayOptions = {}): GameState {
  const year = s.clock.leagueYear
  while (s.clock.leagueYear === year && !s.gameOver) s = nextPhase(s, opts)
  return s
}

/** Advance until the given League Year has started. */
export function playTo(s: GameState, year: number, opts: PlayOptions = {}): GameState {
  while (s.clock.leagueYear < year && !s.gameOver) s = nextPhase(s, opts)
  return s
}
