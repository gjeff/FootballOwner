import type { GameState } from '@/types/game'
import type { FranchiseFinances } from '@/types/finance'
import { createRng } from '../../util/rng'
import { generateOpportunities, getMediaCategory } from '../media'
import { fireEvent } from '../../events/engine'
import { foundFranchise } from '../yearStart'
import { exclusiveCategories, respondLeague } from './media'
import { refreshShares } from './yearStart'
import { releaseFans } from '../../world/popularity'

/** League decisions are made at the Start of League Year only, by the player alone. */
const canEdit = (s: GameState) => s.clock.phase === 'StartOfLeagueYear' && !s.gameOver

/** The smallest league the player may shrink to. Placeholder until the failure design settles it. */
export const MIN_TEAMS = 2

export function setLeagueMarketing(s: GameState, value: number): GameState {
  const lf = s.leagueFinances
  if (!lf || !canEdit(s)) return s
  return { ...s, leagueFinances: { ...lf, marketing: Math.round(Math.min(100, Math.max(0, value))) } }
}

export function setFootballEducation(s: GameState, value: number): GameState {
  const lf = s.leagueFinances
  if (!lf || !canEdit(s)) return s
  return { ...s, leagueFinances: { ...lf, footballEducation: Math.round(Math.min(100, Math.max(0, value))) } }
}

/**
 * Accept a league media proposal, or decline the opportunity with proposalId null.
 * An exclusive deal withdraws every franchise's unanswered local offers of that type;
 * local deals already signed run out their term.
 */
export function respondToLeagueMedia(s: GameState, opportunityId: string, proposalId: string | null): GameState {
  const lf = s.leagueFinances
  if (!lf || !canEdit(s)) return s
  const next = respondLeague(lf, s.clock.leagueYear, opportunityId, proposalId)
  const signed = next.media.agreements.length > lf.media.agreements.length ? next.media.agreements.at(-1) : undefined
  const blocked = exclusiveCategories(next, s.clock.leagueYear)
  const finances: Record<string, FranchiseFinances> = {}
  for (const [id, fin] of Object.entries(s.finances)) {
    const opportunities = fin.media.opportunities.filter((o) => !blocked.has(o.category))
    finances[id] = opportunities.length === fin.media.opportunities.length ? fin : { ...fin, media: { ...fin.media, opportunities } }
  }
  const updated = { ...s, leagueFinances: next, finances }
  if (!signed) return updated
  const label = getMediaCategory(signed.category)?.label ?? signed.category
  return fireEvent(updated, 'LEAGUE_MEDIA_AGREEMENT', {
    categoryLabel: label,
    categoryLabelLower: label.toLowerCase(),
    organization: signed.organization,
    duration: signed.duration,
  })
}

/** Decision id for a failed franchise, one per League Year. */
export const failureDecisionId = (year: number, teamId: string) => `failure-${year}-${teamId}`

/**
 * Franchise failures are mandatory decisions (Draft 13 §7): one per AI franchise that ended the
 * year at the lowest rating with debt, raised at the Start of League Year.
 */
export function raiseFailureDecisions(s: GameState): GameState {
  const failures = s.leagueFinances?.failures ?? []
  const fresh = failures
    .map((teamId) => failureDecisionId(s.clock.leagueYear, teamId))
    .filter((id) => !s.decisions.some((d) => d.id === id))
  if (!fresh.length) return s
  return {
    ...s,
    decisions: [
      ...s.decisions,
      ...fresh.map((id, i) => ({
        id,
        kind: 'franchiseFailure' as const,
        mandatory: true,
        createdOn: s.clock.date,
        refs: { franchiseId: failures[i]! },
      })),
    ],
  }
}

function withoutFailure(s: GameState, teamId: string): GameState {
  const lf = s.leagueFinances
  const decisions = s.decisions.filter((d) => d.id !== failureDecisionId(s.clock.leagueYear, teamId))
  return lf ? { ...s, decisions, leagueFinances: { ...lf, failures: lf.failures.filter((id) => id !== teamId) } } : s
}

export const canShrink = (s: GameState) => s.franchises.length > MIN_TEAMS

/**
 * Shrink the League: the failed franchise leaves. Its people become free agents.
 * (What happens to its debt and assets is deferred to the franchise failure design.)
 */
/** The alignment without one franchise. STAND-IN until automatic realignment (Schedule Generation). */
const withoutTeam = (a: GameState['league']['alignment'], teamId: string): GameState['league']['alignment'] => ({
  conferences: a.conferences.map((c) => ({ ...c, divisions: c.divisions.map((d) => ({ ...d, teamIds: d.teamIds.filter((id) => id !== teamId) })) })),
})

export function shrinkLeague(s: GameState, teamId: string): GameState {
  if (!canEdit(s) || !s.leagueFinances?.failures.includes(teamId) || !canShrink(s)) return s
  const finances = { ...s.finances }
  delete finances[teamId]
  const release = <T extends { teamId: string | null }>(p: T): T => (p.teamId === teamId ? { ...p, teamId: null } : p)
  const next: GameState = {
    ...s,
    // Its fans go back to the unaffiliated pool; some of its die-hards give up on the league.
    world: releaseFans(s.world, s.franchises, teamId),
    franchises: s.franchises.filter((t) => t.id !== teamId),
    // Kept for history (Draft 13: retain historical franchise results).
    foldedFranchises: [...s.foldedFranchises, { ...s.franchises.find((t) => t.id === teamId)!, foldedYear: s.clock.leagueYear }],
    league: { ...s.league, alignment: withoutTeam(s.league.alignment, teamId) },
    finances,
    players: s.players.map(release),
    coaches: s.coaches.map(release),
    gms: s.gms.map(release),
  }
  return refreshShares(withoutFailure(next, teamId))
}

/**
 * Find New Franchise. PLACEHOLDER for the Expansion workflow: new ownership takes over the same
 * market with fresh capital, the roster stays, and the league pays no incentive. The failed
 * owner's debt goes with them. As a new franchise it gets the average distribution weight.
 */
export function replaceFranchise(s: GameState, teamId: string): GameState {
  const team = s.franchises.find((t) => t.id === teamId)
  const old = s.finances[teamId]
  if (!canEdit(s) || !team || !old || !s.leagueFinances?.failures.includes(teamId)) return s
  const rng = createRng(s.rngState)
  let fin: FranchiseFinances = { ...foundFranchise(s, team, rng), stadium: old.stadium, media: { agreements: old.media.agreements, opportunities: [] }, stadiumLoans: [] }
  fin = { ...fin, media: { ...fin.media, opportunities: generateOpportunities(s, teamId, fin, rng) } }
  const next: GameState = { ...s, finances: { ...s.finances, [teamId]: fin }, rngState: rng.state() }
  return refreshShares(withoutFailure(next, teamId))
}
