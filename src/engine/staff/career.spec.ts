import { describe, expect, it } from 'vitest'
import type { GameState } from '@/types/game'
import type { StaffSeason } from '@/types/people'
import { careerRows } from './view'

// The Career table's rank and award mark (Jeff, Dec 29), on a league of three made by hand.

const team = (id: string, gained: number, allowed: number, games = 10) => ({
  id, locationName: id, teamName: 'T',
  seasons: [{ year: 1950, totals: { games, rushYds: gained / 2, passYds: gained / 2, rushYdsAllowed: allowed / 2, passYdsAllowed: allowed / 2 } }],
})
const season = (over: Partial<StaffSeason>): StaffSeason => ({ year: 1950, teamId: 'a', role: 'OC', wins: 6, losses: 4, ties: 0, champion: false, ...over })
const man = (...career: StaffSeason[]) => ({ id: 'c1', career }) as unknown as Parameters<typeof careerRows>[1]
// The folded team gained the most, and played one game fewer than the rest.
const s = {
  franchises: [team('a', 3000, 2000), team('b', 2900, 2500)],
  foldedFranchises: [team('c', 2990, 3000, 9)],
  awards: [{ year: 1950, winners: { oc: { id: 'c1', teamId: 'a' } } }],
} as unknown as GameState

describe('careerRows', () => {
  it("ranks a coordinator's own side of the ball per game, folded teams included", () => {
    expect(careerRows(s, man(season({})))[0]!.rank).toBe('2nd')
    expect(careerRows(s, man(season({ role: 'DC' })))[0]!.rank).toBe('1st')
  })
  it('leaves everyone else, and years without totals, without one', () => {
    expect(careerRows(s, man(season({ role: 'HC' })))[0]!.rank).toBe('')
    expect(careerRows(s, man(season({ year: 1949 })))[0]!.rank).toBe('')
  })
  it('names an award only in the year he won it', () => {
    const rows = careerRows(s, man(season({ year: 1949 }), season({})))
    expect(rows.map((r) => r.awards)).toEqual([['Offensive Coordinator of the Year'], []])
  })
})
