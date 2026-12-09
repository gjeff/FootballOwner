import type { GameState, PendingDecision } from '@/types/game'

// Expiring media offers are advancement interruptions (Draft 13 §7): optional decisions that
// stop advancement once when they appear. Answering an offer closes its decision; offers still
// unanswered lapse when the Start of League Year ends, as before, and their decisions go too.

const PREFIX = 'media-'
export const mediaDecisionId = (opportunityId: string) => `${PREFIX}${opportunityId}`

/** One optional decision per media opportunity awaiting the owner (franchise) or commissioner (league). */
export function raiseMediaDecisions(s: GameState): GameState {
  const franchise = (s.finances[s.userFranchiseId]?.media.opportunities ?? []).map((o) => ({ id: o.id, scope: 'franchise' }))
  const league = (s.leagueFinances?.media.opportunities ?? []).map((o) => ({ id: o.id, scope: 'league' }))
  const fresh: PendingDecision[] = [...franchise, ...league]
    .filter((o) => !s.decisions.some((d) => d.id === mediaDecisionId(o.id)))
    .map((o) => ({
      id: mediaDecisionId(o.id),
      kind: 'mediaOfferExpiring',
      mandatory: false,
      createdOn: s.clock.date,
      // Lapses when the Start of League Year ends.
      expiresOn: s.yearPlan?.phases.FreeAgency.start,
      refs: { opportunityId: o.id, scope: o.scope },
    }))
  return fresh.length ? { ...s, decisions: [...s.decisions, ...fresh] } : s
}

/** Drop media decisions whose opportunity is gone (answered or lapsed). */
export function dropSettledMediaDecisions(s: GameState): GameState {
  const open = new Set([
    ...(s.finances[s.userFranchiseId]?.media.opportunities ?? []).map((o) => o.id),
    ...(s.leagueFinances?.media.opportunities ?? []).map((o) => o.id),
  ])
  const decisions = s.decisions.filter((d) => !d.id.startsWith(PREFIX) || open.has(String(d.refs.opportunityId)))
  return decisions.length === s.decisions.length ? s : { ...s, decisions }
}
