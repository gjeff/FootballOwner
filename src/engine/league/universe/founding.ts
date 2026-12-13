import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'
import { createRng } from '../../util/rng'

/**
 * Deals unattached players onto teams to fill each roster template. Named staff are hired from
 * shortlists instead (General Management & Coaching §12-§13): the AI franchises at the first
 * Start of League Year, the owner from his own shortlists.
 * TEMPORARY: to be replaced by a founding variation of Free Agency driven by Team Settings.
 */
export function assignFoundingTeams(state: GameState): GameState {
  const cfg = state.league.universe
  const rng = createRng(state.rngState)
  const taken = new Set<string>()
  const owner = new Map<string, { teamId: string }>() // player id -> team

  const deal = <T extends { id: string; teamId: string | null }>(people: T[], fits: (p: T) => boolean, teamId: string) => {
    const candidates = people.filter((p) => p.teamId === null && !taken.has(p.id) && fits(p))
    if (!candidates.length) return
    const chosen = rng.pick(candidates)
    taken.add(chosen.id)
    owner.set(chosen.id, { teamId })
  }

  for (const team of state.franchises) {
    for (const [position, count] of Object.entries(cfg.roster) as [Position, number][]) {
      for (let i = 0; i < count; i++) deal(state.players, (p) => p.position === position, team.id)
    }
  }

  const year = state.clock.leagueYear
  return {
    ...state,
    players: state.players.map((p) => {
      const job = owner.get(p.id)
      return job ? { ...p, teamId: job.teamId, lastContractYear: year } : p
    }),
    rngState: rng.state(),
  }
}
