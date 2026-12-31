import { getCity } from '@/data/cities'
import { ROOM } from '@/data/relocation'
import type { GameState } from '@/types/game'
import { distanceMiles } from '../league/geo'
import { clubReach } from '../technology/transport'
import { marketPopulation } from './fans'

// The room a city has for one more club (Jeff, Dec 31: there are two clubs in New York, nobody would
// move to Newark). See ROOM. Used to judge a move, and for the crowds of a club that has moved.

export interface Room {
  /** How much of the place the other clubs leave, 0 to 1. */
  room: number
  /** Another club is so near that nobody would seriously move there. */
  tooClose: boolean
}

/** An ordinary club has this many people around it: the middle of the league. */
function usualArea(s: Pick<GameState, 'world' | 'franchises'>, leaving?: string): number {
  const sizes = s.franchises.filter((f) => f.id !== leaving).map((f) => marketPopulation(s.world, f.cityId)).sort((a, b) => a - b)
  return sizes[Math.floor(sizes.length / 2)] ?? 0
}

export function roomIn(s: Pick<GameState, 'world' | 'franchises' | 'events' | 'clock'>, cityId: string, leaving?: string): Room {
  const reach = clubReach(s)
  const at = getCity(cityId)
  const metro = s.world.cities[cityId]?.metro
  const others = s.franchises.filter((f) => f.id !== leaving)
  const inTown = others.filter((f) => s.world.cities[f.cityId]?.metro === metro)
  const around = others.filter((f) => !inTown.includes(f)).map((f) => distanceMiles(at, getCity(f.cityId))).filter((d) => d < reach).sort((a, b) => a - b)
  const near = around.reduce((t, d) => t + 1 - d / reach, 0)
  const second = inTown.length === 1 && (around[0] ?? Infinity) >= reach * ROOM.tooClose && marketPopulation(s.world, cityId) >= ROOM.giant * usualArea(s, leaving)
  return {
    room: Math.exp(-ROOM.strength * (near + (second ? 0 : inTown.length))) * (second ? ROOM.second : 1),
    tooClose: (inTown.length > 0 && !second) || (around[0] ?? Infinity) < reach * ROOM.tooClose,
  }
}
