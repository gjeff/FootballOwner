import type { GameState } from '@/types/game'
import { estimateTickets, estimateYear } from '../finance/estimators'
import { keyedRng } from '../staff/staff'
import { AI_STADIUM, aiStadiumProject, applyProject, namingOffer, sellNamingRights } from './stadium'

/**
 * Start of League Year, after the franchises' books open: each AI franchise makes its venue
 * decision for the year (Stadium & Facilities §9), under the same rules as the owner, and may
 * sell naming rights once the league allows them. The owner decides on the Stadium screen.
 */
export function aiStadiumYear(state: GameState): GameState {
  // A franchise founded this year has only just chosen its venue.
  if (state.clock.leagueYear === state.league.foundedYear) return state
  let s = state
  for (const team of s.franchises) {
    const fin = s.finances[team.id]
    if (!fin?.owner) continue
    const tickets = estimateTickets(s, team.id, fin, fin.policies.ticketPricing)
    const est = estimateYear(s, team.id)
    const revenue = est ? est.revenue.tickets + est.revenue.media + est.revenue.other : 0
    const project = aiStadiumProject(s, team.id, { demand: tickets.demand, revenue })
    if (project) s = applyProject(s, team.id, project)
    if (namingOffer(s, team.id) && keyedRng(team.id, 'naming', String(s.clock.leagueYear)).next() < AI_STADIUM.sellNaming) s = sellNamingRights(s, team.id)
  }
  return s
}
