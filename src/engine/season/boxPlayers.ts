import { positionLabel } from '../league/positions'
import type { GameResult } from '../sim/types'
import type { BoxPlayer } from '@/components/game/GameBoxScore.vue'
import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'

/** Everyone who took the field, named the way the roster shows them ("B. Nix"). */
export function boxPlayers(s: GameState, r: GameResult): BoxPlayer[] {
  const people = new Map<string, { firstName: string; lastName: string; position?: Position }>()
  for (const p of s.players) people.set(p.id, p)
  for (const p of s.retired) if (!people.has(p.id)) people.set(p.id, p)
  return r.condition.map((c) => {
    const p = people.get(c.playerId)
    return { id: c.playerId, name: p ? `${p.firstName.charAt(0)}. ${p.lastName}` : 'Unknown', position: p?.position ? positionLabel(s, p.position) : '', team: c.teamId === r.homeId ? 0 : 1 }
  })
}
