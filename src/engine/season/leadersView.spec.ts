import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createStaffedGame, finishYear, nextPhase, resolveDecisions } from '../testSupport'
import { hasPostseason, leaderYears, playerLeaderRows, teamLeaderRows } from './leadersView'

// League Leaders (Jeff, Dec 15).

describe('league leaders', () => {
  it('lists this season live and earlier seasons from the record', () => {
    let s = createStaffedGame({ startYear: 1920, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 14, options: buildOptions('normal', getEra(1920)) }, 6)
    s = finishYear(s)
    const year = s.clock.leagueYear - 1
    expect(leaderYears(s)).toContain(year)
    const players = playerLeaderRows(s, year, 'regular')
    expect(players.some((r) => (r.line.rushYds ?? 0) > 0)).toBe(true)
    expect(players.every((r) => r.name && r.teamId)).toBe(true)
    const teams = teamLeaderRows(s, year, 'regular')!
    expect(teams.length).toBe(s.franchises.length)
    const points = teams.reduce((t, r) => t + r.totals.pointsFor, 0)
    expect(points).toBe(teams.reduce((t, r) => t + r.totals.pointsAgainst, 0))
    // No playoffs in 1920.
    expect(teamLeaderRows(s, year, 'post') ?? []).toHaveLength(0)
    expect(hasPostseason(s, year)).toBe(false)

    // The new season, once games are played: team totals summed from its box scores.
    while (s.clock.phase !== 'RegularSeason') s = nextPhase(resolveDecisions(s))
    s = nextPhase(resolveDecisions(s))
    const now = s.clock.leagueYear
    const live = teamLeaderRows(s, now, 'regular')!
    for (const r of live) {
      const st = s.season!.standings[r.id]!
      expect(r.totals.pointsFor).toBe(st.pointsFor)
      expect(r.games).toBe(st.games)
    }
    expect(hasPostseason(s, now)).toBe(false)
  }, 900000)
})
