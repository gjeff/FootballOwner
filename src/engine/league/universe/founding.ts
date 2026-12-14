import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'
import { getEra } from '@/data/eras'
import { createRng } from '../../util/rng'
import { footballCapability } from './ratings'

/** A takeover era without its own setting deals at random-like spread. */
const TAKEOVER_ROSTER_SPREAD_DEFAULT = 3

/**
 * An established league's rosters at a takeover start: deals unattached players onto teams to
 * fill each roster template (contracts are seeded once the first year's salary reference exists).
 * A brand-new league builds its rosters in Free Agency instead (Player Acquisition §9).
 * STAND-IN until existing-league initialization (simulating a prior season) is designed.
 */
export function assignFoundingTeams(state: GameState): GameState {
  const cfg = state.league.universe
  const rng = createRng(state.rngState)
  const spread = getEra(state.league.foundedYear).takeover?.rosterSpread ?? TAKEOVER_ROSTER_SPREAD_DEFAULT
  const owner = new Map<string, string>() // player id -> team id
  const teams = state.franchises.map((f) => f.id)

  for (const [position, count] of Object.entries(cfg.roster) as [Position, number][]) {
    const pool = state.players.filter((p) => p.teamId === null && p.position === position).map((p) => ({ id: p.id, ability: footballCapability(p) }))
    const mean = pool.reduce((t, p) => t + p.ability, 0) / Math.max(1, pool.length)
    const sd = Math.sqrt(pool.reduce((t, p) => t + (p.ability - mean) ** 2, 0) / Math.max(1, pool.length)) || 1
    // Ability plus noise sets the order; the best `count × teams` go out in snake rounds.
    const ranked = pool.map((p) => ({ ...p, key: p.ability + rng.normal(0, spread * sd) })).sort((a, b) => b.key - a.key)
    const shuffled = [...teams] // so no team always picks first (K and P are one round)
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = rng.int(0, i)
      ;[shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]
    }
    let next = 0
    for (let round = 0; round < count; round++) {
      const order = round % 2 === 0 ? shuffled : [...shuffled].reverse()
      for (const teamId of order) {
        const pick = ranked[next++]
        if (pick) owner.set(pick.id, teamId)
      }
    }
  }

  const year = state.clock.leagueYear
  return {
    ...state,
    players: state.players.map((p) => {
      const teamId = owner.get(p.id)
      return teamId ? { ...p, teamId, lastContractYear: year } : p
    }),
    rngState: rng.state(),
  }
}
