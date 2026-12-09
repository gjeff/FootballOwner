import type { GameState } from '@/types/game'
import type { Person, RetiredPerson } from '@/types/people'
import { createRng, type Rng } from '../../util/rng'

// Placeholder curves: tune after watching a few simulated decades.
const playerChance = (age: number) =>
  age <= 27 ? 0.02 : age <= 29 ? 0.05 : Math.min(0.9, 0.1 + (age - 30) * 0.15)
const staffChance = (age: number) =>
  age <= 55 ? 0.01 : Math.min(0.9, 0.05 + (age - 56) * 0.1)

function sweep<T extends Person>(
  people: T[], kind: RetiredPerson['kind'], chanceFor: (age: number) => number, year: number, rng: Rng,
) {
  const active: T[] = []
  const retired: RetiredPerson[] = []
  for (const p of people) {
    if (rng.next() < chanceFor(year - p.birthYear)) {
      retired.push({
        id: p.id, kind, firstName: p.firstName, lastName: p.lastName,
        birthYear: p.birthYear, retiredYear: year,
      })
    } else {
      active.push(p)
    }
  }
  return { active, retired }
}

export function processRetirements(state: GameState): GameState {
  const rng = createRng(state.rngState)
  const p = sweep(state.players, 'player', playerChance, state.clock.leagueYear, rng)
  const c = sweep(state.coaches, 'coach', staffChance, state.clock.leagueYear, rng)
  const g = sweep(state.gms, 'gm', staffChance, state.clock.leagueYear, rng)
  return {
    ...state,
    players: p.active,
    coaches: c.active,
    gms: g.active,
    retired: [...state.retired, ...p.retired, ...c.retired, ...g.retired],
    rngState: rng.state(),
  }
}
