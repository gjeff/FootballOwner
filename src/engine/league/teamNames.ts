import { MASCOT_STADIUM_CHANCE, MASCOTS, STADIUM_SUFFIXES } from '@/data/teamNames'
import type { Franchise } from '@/types/game'
import type { Rng } from '../util/rng'

/** Mascots for AI teams, none repeated and none matching one already taken. */
export function pickMascots(count: number, taken: string[], rng: Rng): string[] {
  const pool = MASCOTS.filter((m) => !taken.includes(m))
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    if (!pool.length) pool.push(...MASCOTS) // list exhausted: repeats are better than blanks
    const m = rng.pick(pool)
    pool.splice(pool.indexOf(m), 1)
    out.push(m)
  }
  return out
}

/** "Canton Gridiron", "Bulldogs Park". Use this whenever a stadium is founded or built. */
export function stadiumName(team: Pick<Franchise, 'name' | 'mascot'>, enclosed: boolean, rng: Rng): string {
  const suffixes = STADIUM_SUFFIXES.filter((s) => enclosed || !s.enclosedOnly)
  const suffix = rng.pick(suffixes).name
  const place = team.mascot && rng.next() < MASCOT_STADIUM_CHANCE ? team.mascot : team.name
  return `${place} ${suffix}`
}

export const teamFullName = (team: Pick<Franchise, 'name' | 'mascot'>) =>
  team.mascot ? `${team.name} ${team.mascot}` : team.name
