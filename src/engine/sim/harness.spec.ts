import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createFoundedGame } from '../testSupport'
import { averageTeams } from './adapter'
import { matchupFor, runAll, summarize } from './harness'

const s = createFoundedGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 4)
const [A, B] = s.franchises.map((f) => f.id) as [string, string]

describe('harness matchups', () => {
  it('random teams: different pairs from game to game, never a team against itself, reproducible', () => {
    const o = { homeId: A, awayId: B, teams: 'random' as const, games: 40, seed: 9 }
    const pairs = Array.from({ length: 40 }, (_, i) => matchupFor(o, i, s))
    for (const m of pairs) expect(m.homeId).not.toBe(m.awayId)
    expect(new Set(pairs.map((m) => `${m.homeId}-${m.awayId}`)).size).toBeGreaterThan(10)
    expect(pairs).toEqual(Array.from({ length: 40 }, (_, i) => matchupFor(o, i, s)))
  })

  it('average teams: league-average depth charts under the league rules, summarized by side', () => {
    const [home, away] = averageTeams(s, '1890-10-15')
    expect(home.players.length).toBeGreaterThan(10)
    expect(home.players.map((p) => p.position)).toEqual(away.players.map((p) => p.position))
    expect(home.players.some((p) => p.id === 'avg-home-QB1')).toBe(true)
    // The starter slot is at least as good (in the coach's eyes) as the backup at the same position.
    const rb = home.players.filter((p) => p.position === 'RB')
    expect((rb[0]!.perceived.run + rb[0]!.perceived.pass) / 2).toBeGreaterThanOrEqual((rb.at(-1)!.perceived.run + rb.at(-1)!.perceived.pass) / 2)
    const results = runAll(s, { homeId: A, awayId: B, teams: 'average', games: 6, seed: 2 })
    for (const g of results) expect([g.homeId, g.awayId]).toEqual(['avg-home', 'avg-away'])
    const sum = summarize(results, A, B, true)
    expect(sum.teams.map((t) => t.teamId)).toEqual(['Home', 'Away'])
    expect(sum.teams[0].wins + sum.teams[0].losses + sum.teams[0].ties).toBe(6)
  })
})
