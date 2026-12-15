import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { claimFranchise, prepareExistingLeague } from './existingLeague'
import { advance } from '../phases/advance'
import { leaguePopularity } from '../world/popularity'
import { gmOf, headCoachOf } from '../staff/staff'

// New Game league types (Jeff, Dec 14): Start New League or Continue an Existing League, any era.

const config = (startYear: number, difficulty: 'easy' | 'normal' | 'hard' = 'normal') => ({
  startYear, teamLocationName: 'Home', leagueName: 'L', teamCount: getEra(startYear).teams.default, options: buildOptions(difficulty, getEra(startYear)),
})

describe('Continue an Existing League', () => {
  it('plays the year before the start to give the league a past, then lets the player claim a team', () => {
    const prepared = prepareExistingLeague(config(1890), 3)
    expect(prepared.priorYear).toBe(1889)
    expect(prepared.state.userFranchiseId).toBe('')
    expect(prepared.state.clock).toMatchObject({ leagueYear: 1890, phase: 'StartOfLeagueYear' })
    expect(prepared.prior).toHaveLength(6)
    expect(prepared.prior.filter((r) => r.champion)).toHaveLength(1)
    expect(prepared.prior[0]!.champion).toBe(true)
    // Every franchise has a roster and its staff, and the 1889 season on its record.
    for (const f of prepared.state.franchises) {
      expect(prepared.state.players.some((p) => p.teamId === f.id)).toBe(true)
      expect(gmOf(prepared.state, f.id)).toBeDefined()
      expect(f.seasons.at(-1)?.year).toBe(1889)
    }
    expect(prepared.state.champions.at(-1)?.leagueYear).toBe(1889)
    // The 1889 player stats come too (Jeff, Dec 15), under each player's current team.
    const onTeam = new Map(prepared.state.players.map((p) => [p.id, p.teamId]))
    const lines = Object.entries(prepared.state.stats.players).flatMap(([id, rows]) => rows.filter((r) => r.year === 1889).map((r) => ({ id, ...r })))
    expect(lines.length).toBeGreaterThan(30)
    expect(lines.every((l) => onTeam.get(l.id) === l.teamId)).toBe(true)
    expect(lines.some((l) => (l.regular.rushYds ?? 0) > 0)).toBe(true)
    expect(prepared.state.stats.league.at(-1)?.year).toBe(1889)

    const pick = prepared.prior.at(-1)!.franchiseId
    const roster = prepared.state.players.filter((p) => p.teamId === pick).map((p) => p.id).sort()
    const s = claimFranchise(prepared.state, pick, { name: 'Springfield', mascot: 'Monkeys', colors: { primary: '#123456', accent: '#ffffff' } })
    const mine = s.franchises.find((f) => f.id === pick)!
    expect(s.userFranchiseId).toBe(pick)
    expect(mine).toMatchObject({ name: 'Springfield', mascot: 'Monkeys', colors: { primary: '#123456', accent: '#ffffff' } })
    expect(s.finances[pick]!.owner).toBeNull()
    // His staff are gone and hiring is his first decision; the roster and stadium stay.
    expect(gmOf(s, pick)).toBeUndefined()
    expect(headCoachOf(s, pick)).toBeUndefined()
    expect(s.decisions.some((d) => d.kind === 'staffVacancy' && d.mandatory)).toBe(true)
    expect(s.players.filter((p) => p.teamId === pick).map((p) => p.id).sort()).toEqual(roster)
    expect(s.finances[pick]!.stadium).toEqual(prepared.state.finances[pick]!.stadium)
    // Other franchises keep their staff.
    for (const f of s.franchises.filter((x) => x.id !== pick)) expect(gmOf(s, f.id)).toBeDefined()
    // Free Agency is an ordinary one: no founding picks for a team that already has a roster.
    const blocked = advance(s, { kind: 'endOfPhase' })
    expect(blocked.state.clock.phase).toBe('StartOfLeagueYear')
  }, 600_000)
})

describe('Start New League in an established era', () => {
  it('starts with a share of the era league\'s popularity by difficulty, no rosters and no running deals', () => {
    const existing = createNewGame({ ...config(1966), cityId: 'chicago-il', leagueType: 'existing' }, 5)
    const normal = createNewGame({ ...config(1966), cityId: 'chicago-il', leagueType: 'new' }, 5)
    const hard = createNewGame({ ...config(1966, 'hard'), cityId: 'chicago-il', leagueType: 'new' }, 5)
    const pop = (s: typeof existing) => leaguePopularity(s.world)
    expect(pop(normal) / pop(existing)).toBeCloseTo(0.7, 1)
    expect(pop(hard) / pop(existing)).toBeCloseTo(0.3, 1)
    expect(normal.league.established).toBe(false)
    expect(normal.players.some((p) => p.teamId)).toBe(false)
    expect(normal.leagueFinances!.media.agreements).toEqual([])
    // Franchises do have fans, scaled the same way.
    const fans = (s: typeof existing) => s.franchises.reduce((t, f) => t + f.fans.metro.casualFanPct, 0)
    expect(fans(normal)).toBeGreaterThan(0)
    expect(fans(normal)).toBeLessThan(fans(existing))
    // Venues are founding choices sized to each club's following (local grounds by default for the
    // owner), never past the era's largest.
    const mine = normal.finances[normal.userFranchiseId]!.stadium
    expect(mine.ownership).toBe('rented')
    for (const f of hard.franchises) expect(hard.finances[f.id]!.stadium.capacity).toBeLessThanOrEqual(100_000)
    const cap = (s: typeof existing) => s.franchises.reduce((t, f) => t + s.finances[f.id]!.stadium.capacity, 0) / s.franchises.length
    expect(cap(hard)).toBeLessThan(cap(normal))
  }, 600_000)

  it('never gives the owner an inherited staff in an existing league either', () => {
    const s = createNewGame({ ...config(1966), cityId: 'chicago-il', leagueType: 'existing' }, 5)
    expect(gmOf(s, s.userFranchiseId)).toBeUndefined()
    expect(s.decisions.some((d) => d.kind === 'staffVacancy')).toBe(true)
  }, 600_000)
})
