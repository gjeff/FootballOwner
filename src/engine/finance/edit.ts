import type { GameState } from '@/types/game'
import type { FranchiseFinances, PolicyKey } from '@/types/finance'
import { respond } from './media'
import { exclusiveCategories } from './league/media'
import { policyNorms } from './policies'

/** Policies and media decisions are made at the Start of League Year only. */
const canEdit = (s: GameState) => s.clock.phase === 'StartOfLeagueYear' && !s.gameOver

function withTeam(s: GameState, teamId: string, fin: FranchiseFinances): GameState {
  return { ...s, finances: { ...s.finances, [teamId]: fin } }
}

export function setPolicy(s: GameState, teamId: string, key: PolicyKey, value: number): GameState {
  const fin = s.finances[teamId]
  if (!fin || !canEdit(s)) return s
  const v = Math.round(Math.min(100, Math.max(0, value)))
  return withTeam(s, teamId, { ...fin, policies: { ...fin.policies, [key]: v } })
}

/** Put the given policies back to this year's league norm. */
export function resetPolicies(s: GameState, teamId: string, keys: PolicyKey[]): GameState {
  const fin = s.finances[teamId]
  if (!fin || !canEdit(s)) return s
  const norms = policyNorms(s.clock.leagueYear)
  const policies = { ...fin.policies }
  for (const k of keys) policies[k] = norms[k]
  return withTeam(s, teamId, { ...fin, policies })
}

/** Accept an offer, or pass null to decline them all. */
export function respondToMediaOpportunity(s: GameState, teamId: string, opportunityId: string, offerId: string | null): GameState {
  const fin = s.finances[teamId]
  if (!fin || !canEdit(s)) return s
  const opp = fin.media.opportunities.find((o) => o.id === opportunityId)
  // An exclusive league deal rules out new local deals of the same type.
  if (offerId && opp && exclusiveCategories(s.leagueFinances, s.clock.leagueYear).has(opp.category)) return s
  return withTeam(s, teamId, respond(fin, s.clock.leagueYear, opportunityId, offerId))
}

/** STUB: renovation, new stadium and relocation proposals come from the City and League systems. */
export function stadiumProposals(_s: GameState, _teamId: string): never[] {
  return []
}
