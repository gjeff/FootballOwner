import { ABILITY } from '@/data/talent'
import type { Player, PlayerRatings } from '@/types/people'

/** A player's overall ability: the plain average of his ratings. STUB until the Player design. */
export const overallOf = (r: PlayerRatings) => (r.speed + r.strength + r.stamina + r.skill + r.awareness + r.toughness) / 6

const references = new WeakMap<readonly Player[], number>()

/**
 * The league's own standard: average overall of every contracted player. Ratings use a stable
 * scale (Talent Pool §9.5), so a weak era has low numbers; pay and value compare a player with
 * his contemporaries instead, through this. Cached per players array (state is immutable).
 */
export function leagueReferenceOverall(s: { players: readonly Player[] }): number {
  const cached = references.get(s.players)
  if (cached !== undefined) return cached
  let total = 0
  let n = 0
  for (const p of s.players) {
    if (!p.teamId) continue
    total += overallOf(p.ratings)
    n++
  }
  const value = n ? total / n : ABILITY.reference
  references.set(s.players, value)
  return value
}
