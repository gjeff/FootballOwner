import { CAPABILITY_MIX, CAPABILITY_WEIGHTS, defenseRole, offenseRole } from '@/data/players'
import { ABILITY } from '@/data/talent'
import type { Player, PlayerAttributes, Position } from '@/types/people'

// Actual derived capabilities (Player Attributes & Perceptions §3). Pass and Run on offense are
// contribution to passing and rushing; on defense, stopping them. They read only football
// attributes: Character, Fame and Durability are separate. Effective game ability (condition,
// fatigue) comes with the game simulation.

export interface Capabilities {
  offenseRun: number
  offensePass: number
  defenseRun: number
  defensePass: number
}

type Rated = Pick<Player, 'position' | 'attributes'> & { secondaryPosition?: Position | null }

const weighted = (a: PlayerAttributes, w: Partial<Record<keyof PlayerAttributes, number>>) =>
  Object.entries(w).reduce((t, [k, v]) => t + a[k as keyof PlayerAttributes] * (v ?? 0), 0)

export function capabilities(p: Rated): Capabilities {
  const W = CAPABILITY_WEIGHTS
  const o = offenseRole(p)
  const d = defenseRole(p)
  return {
    offenseRun: weighted(p.attributes, W.offenseRun[o]),
    offensePass: weighted(p.attributes, W.offensePass[o]),
    defenseRun: weighted(p.attributes, W.defenseRun[d]),
    defensePass: weighted(p.attributes, W.defensePass[d]),
  }
}

/**
 * Football capability: one number on the Talent Pool ABILITY scale (offense and defense count
 * equally while football is one-platoon). Rookie quality, dilution and the market pay reference
 * read it. Not Organizational Value and not anyone's perception.
 */
export function footballCapability(p: Rated): number {
  // Asked thousands of times a year; a player's attributes are replaced, never changed in place.
  const known = capabilitiesKnown.get(p.attributes)
  const second = p.secondaryPosition ?? null
  if (known && known.position === p.position && known.second === second) return known.value
  const value = mixed(p)
  capabilitiesKnown.set(p.attributes, { position: p.position, second, value })
  return value
}
const capabilitiesKnown = new WeakMap<PlayerAttributes, { position: Position; second: Position | null; value: number }>()

function mixed(p: Rated): number {
  const c = capabilities(p)
  const m = CAPABILITY_MIX
  return c.offenseRun * m.offenseRun + c.offensePass * m.offensePass + c.defenseRun * m.defenseRun + c.defensePass * m.defensePass
}

/** Capability of a set of attributes at a position (used while generating a player). */
export const capabilityAt = (position: Position, secondaryPosition: Position | null, attributes: PlayerAttributes) =>
  mixed({ position, secondaryPosition, attributes })

const references = new WeakMap<readonly Player[], number>()

/**
 * The league's own standard: average capability of every contracted player. Ratings use a
 * stable scale (Talent Pool §9.5), so a weak era has low numbers; pay and value compare a
 * player with his contemporaries instead, through this. Cached per players array (state is immutable).
 */
export function leagueReferenceCapability(s: { players: readonly Player[] }): number {
  const cached = references.get(s.players)
  if (cached !== undefined) return cached
  let total = 0
  let n = 0
  for (const p of s.players) {
    if (!p.teamId) continue
    total += footballCapability(p)
    n++
  }
  const value = n ? total / n : ABILITY.reference
  references.set(s.players, value)
  return value
}
