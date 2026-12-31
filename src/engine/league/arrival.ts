import type { Franchise } from '@/types/game'

// Clubs that came to their city during the game, by moving there or by joining the league (Jeff, Dec
// 31). A town warms to them slowly, and people near other clubs are already spoken for.

/** The year the club came to where it is now; undefined for one that was there when the game or league began. */
export const arrivedIn = (team: Pick<Franchise, 'moves' | 'joined'>): number | undefined => team.moves?.at(-1)?.year ?? team.joined?.year

/** What its city gave it, and how long it promised to stay for that. */
export function promiseOf(team: Pick<Franchise, 'moves' | 'joined'>): { year: number; assistance: number; stayUntil: number } | undefined {
  return team.moves?.at(-1) ?? team.joined
}
