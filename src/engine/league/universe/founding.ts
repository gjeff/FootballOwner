import type { GameState } from '@/types/game'
import type { CoachRole, Position } from '@/types/people'
import { createRng } from '../../util/rng'
import { coachRolesFor } from './roles'

/**
 * Deals unattached people onto teams to fill each roster template and staff slot.
 * TEMPORARY: to be replaced by a founding variation of Free Agency driven by Team Settings.
 */
export function assignFoundingTeams(state: GameState): GameState {
  const cfg = state.league.universe
  const rng = createRng(state.rngState)
  const taken = new Set<string>()
  const owner = new Map<string, { teamId: string; role?: CoachRole }>() // person id -> job

  const deal = <T extends { id: string; teamId: string | null }>(
    people: T[], fits: (p: T) => boolean, teamId: string, role?: CoachRole,
  ) => {
    const candidates = people.filter((p) => p.teamId === null && !taken.has(p.id) && fits(p))
    if (!candidates.length) return
    const chosen = rng.pick(candidates)
    taken.add(chosen.id)
    owner.set(chosen.id, { teamId, role })
  }

  const roles = coachRolesFor(state)
  for (const team of state.franchises) {
    for (const [position, count] of Object.entries(cfg.roster) as [Position, number][]) {
      for (let i = 0; i < count; i++) deal(state.players, (p) => p.position === position, team.id)
    }
    for (const role of roles) deal(state.coaches, () => true, team.id, role)
    if (cfg.hasGms) deal(state.gms, () => true, team.id)
  }

  const year = state.clock.leagueYear
  return {
    ...state,
    players: state.players.map((p) => {
      const job = owner.get(p.id)
      return job ? { ...p, teamId: job.teamId, lastContractYear: year } : p
    }),
    coaches: state.coaches.map((c) => {
      const job = owner.get(c.id)
      return job ? { ...c, teamId: job.teamId, role: job.role ?? 'HC', lastNamedYear: year } : c
    }),
    gms: state.gms.map((g) => {
      const job = owner.get(g.id)
      return job ? { ...g, teamId: job.teamId, lastNamedYear: year } : g
    }),
    rngState: rng.state(),
  }
}
