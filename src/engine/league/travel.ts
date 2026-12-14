import { getCity } from '@/data/cities'
import type { Franchise, GameState } from '@/types/game'
import { distanceMiles } from './geo'

// Miles for a trip between two franchises' cities: travel costs and travel fatigue. With
// Standardized City Populations (Jeff, Dec 14) every trip is the league's average distance, so
// a remote club is neither punished nor helped by where it plays. Scheduling and alignment
// still use the real map.

const averages = new WeakMap<Franchise[], number>()

/** Average distance between the league's franchises, over every pair. */
export function averageTripMiles(franchises: Franchise[]): number {
  const hit = averages.get(franchises)
  if (hit !== undefined) return hit
  let total = 0
  let pairs = 0
  for (let i = 0; i < franchises.length; i++) {
    for (let j = i + 1; j < franchises.length; j++) {
      total += distanceMiles(getCity(franchises[i]!.cityId), getCity(franchises[j]!.cityId))
      pairs++
    }
  }
  const avg = pairs ? total / pairs : 0
  averages.set(franchises, avg)
  return avg
}

export function tripMiles(s: Pick<GameState, 'options' | 'franchises'>, fromCityId: string, toCityId: string): number {
  if (s.options.standardCities) return averageTripMiles(s.franchises)
  return distanceMiles(getCity(fromCityId), getCity(toCityId))
}
