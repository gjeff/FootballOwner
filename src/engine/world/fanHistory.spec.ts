import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createStaffedGame, playTo, SUPPORTED } from '../testSupport'
import { fanHistory, franchiseFanCounts } from './fans'

describe('fan history (Jeff, Dec 14)', () => {
  it('gives one point a year up to now, the last one live', () => {
    const s = playTo(createStaffedGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 9), 1893, SUPPORTED)
    const team = s.franchises.find((f) => f.id === s.userFranchiseId)!
    const h = fanHistory(s.world, team, s.clock.leagueYear)
    expect(h.map((p) => p.year)).toEqual([1890, 1891, 1892, 1893])
    const now = franchiseFanCounts(s.world, team)
    expect(h.at(-1)!.counts.metro).toEqual(now.metro)
    // A new franchise builds a following over its first seasons.
    const total = (p: (typeof h)[number]) => p.counts.metro.casual + p.counts.metro.dieHard + p.counts.market.casual + p.counts.market.dieHard
    expect(total(h.at(-1)!)).toBeGreaterThan(total(h[0]!))
    expect(fanHistory(s.world, team, s.clock.leagueYear, 2).map((p) => p.year)).toEqual([1892, 1893])
  }, 600_000)
})
