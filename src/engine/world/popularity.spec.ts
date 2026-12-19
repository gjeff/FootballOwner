import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { finishYear, playTo, SUPPORTED } from '../testSupport'
import { type SeasonResult } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { recordStandInSeason as playSeason } from '../league/standinSeason'
import { computeShares } from '../finance/league/shares'
import { createRng } from '../util/rng'
import { affiliatedPct, franchiseFanCounts, groupEntries } from './fans'
import { interestFor } from './events'
import { advancePopularity, nationAudience, novelty, performanceOf, releaseFans, soft } from './popularity'
import { attendancePropensity } from '../technology/transport'

const start = (seed = 42) =>
  createNewGame(
    {
      startYear: 1890,
      cityId: 'canton-oh',
      teamLocationName: 'Canton',
      leagueName: 'The League',
      teamCount: 6,
      options: { ...buildOptions('normal', getEra(1890)), events: 'real' },
    },
    seed,
  )

const season = (year: number, wins: number, losses: number, champion = false): SeasonResult => ({ year, wins, losses, ties: 0, champion, pointsFor: 0, pointsAgainst: 0 })

describe('popularity', () => {
  it('starts from the doc: 35% sports and 10% football interest, no league fans', () => {
    const a = nationAudience(start().world, 'usa')
    expect(a.sports / a.population).toBeCloseTo(0.35, 3)
    expect(a.football / a.population).toBeCloseTo(0.1, 3)
    expect(a.league).toBe(0)
  })

  it('wins some casual fans in the first season, but almost no die-hards', () => {
    const s = playTo(start(), 1891, SUPPORTED)
    const me = s.franchises.find((t) => t.id === s.userFranchiseId)!
    const c = franchiseFanCounts(s.world, me)
    expect(c.metro.casual).toBeGreaterThan(100)
    expect(c.metro.dieHard).toBeLessThan(c.metro.casual * 0.1)
    expect(c.national.casual).toBeLessThan(c.metro.casual)
  })

  it('grows the sport and the league over decades, keeping the hierarchy every year', () => {
    let s = start()
    const first = nationAudience(s.world, 'usa')
    while (s.clock.leagueYear < 1920 && !s.gameOver) {
      s = finishYear(s, SUPPORTED)
      for (const e of groupEntries(s.world)) {
        const g = e.group
        expect(g.leagueFanPct).toBeLessThanOrEqual(g.footballFanPct)
        expect(g.footballFanPct).toBeLessThanOrEqual(g.sportsFanPct)
        expect(g.sportsFanPct).toBeLessThanOrEqual(1)
        expect(affiliatedPct(s.world, s.franchises, e)).toBeLessThanOrEqual(g.leagueFanPct + 1e-4)
      }
    }
    const later = nationAudience(s.world, 'usa')
    expect(later.sports / later.population).toBeGreaterThan(first.sports / first.population + 0.1)
    expect(later.football / later.population).toBeGreaterThan(first.football / first.population)
    expect(later.league).toBeGreaterThan(0)
  }, 60_000) // plays many simulated seasons

  it('never favors a franchise for where it sits in the list', () => {
    const s = playSeason(playTo(start(), 1893, SUPPORTED))
    const grown = { ...s.world, year: s.clock.leagueYear + 1 }
    const a = advancePopularity(s, grown, createRng(5))
    const b = advancePopularity({ ...s, franchises: [...s.franchises].reverse() }, grown, createRng(5))
    for (const t of a.teams) {
      const u = b.teams.find((x) => x.id === t.id)!
      expect(u.fans.metro.casualFanPct).toBeCloseTo(t.fans.metro.casualFanPct, 10)
      expect(u.fans.national.dieHardFanPct).toBeCloseTo(t.fans.national.dieHardFanPct, 10)
    }
  })

  it('reacts to results against expectations, not just the record', () => {
    const rising = performanceOf([season(1, 2, 8), season(2, 3, 7), season(3, 7, 3)])
    const used = performanceOf([season(1, 9, 1), season(2, 9, 1), season(3, 7, 3)])
    expect(rising.season).toBeGreaterThan(used.season)
    expect(performanceOf([]).season).toBe(0)
    expect(performanceOf([season(1, 9, 1)]).sustained).toBeLessThan(performanceOf([1, 2, 3, 4, 5].map((y) => season(y, 9, 1))).sustained)
  })

  it('gives a new franchise extra attention that fades within a few seasons', () => {
    const after = (n: number) => novelty({ seasons: Array.from({ length: n }, (_, i) => season(i, 5, 5)) })
    expect(after(1)).toBeGreaterThan(after(2))
    expect(after(2)).toBeGreaterThan(after(3))
    expect(after(8)).toBeLessThan(1.05)
  })

  it('draws a bigger share of each more committed group to games, less with travel', () => {
    const p = attendancePropensity(start())
    for (const level of ['metro', 'market', 'national'] as const) {
      const u = p.unaffiliated[level]
      const f = p.franchise[level]
      const order = [u.nonSports, u.sports, u.football, u.league, f.casual, f.dieHard]
      expect(order.every((v, i) => i === 0 || v >= order[i - 1]!)).toBe(true)
    }
    expect(p.franchise.market.dieHard).toBeLessThan(p.franchise.metro.dieHard)
    expect(p.franchise.national.dieHard).toBeLessThan(p.franchise.market.dieHard)
  })

  it('keeps saturation soft, never a hard cap', () => {
    expect(soft(0, 0.8)).toBeGreaterThan(0.99)
    expect(soft(0.8, 0.8)).toBeCloseTo(0.5)
    expect(soft(1, 0.8)).toBeGreaterThan(0)
  })

  it('returns a folded franchise\'s fans to the pool, except most casual fans and some die-hards, who quit the league', () => {
    const s = playTo(start(), 1900, SUPPORTED)
    const gone = s.franchises.find((t) => t.id !== s.userFranchiseId)!
    const metro = s.world.cities[gone.cityId]!.metro
    const entry = groupEntries(s.world).find((e) => e.key === metro)!
    const before = entry.group.leagueFanPct
    const w = releaseFans(s.world, s.franchises, gone.id)
    const after = groupEntries(w).find((e) => e.key === metro)!.group.leagueFanPct
    const f = gone.fans.metro
    expect(before - after).toBeCloseTo(Math.min(before, f.casualFanPct * 0.9 + f.dieHardFanPct * 0.4), 4)
    expect(s.world.counties[metro]!.group.leagueFanPct).toBe(before) // the original is untouched
  }, 30_000) // plays ten seasons
})

describe('sports and cultural events', () => {
  it('push football up after a breakthrough, and shift its tendency for good', () => {
    const s = start()
    const greatest = s.worldEvents.schedule.find((e) => e.id === 'greatest-game')!
    expect(interestFor([greatest], 1958).temporary.footballShare).toBeGreaterThan(0)
    expect(interestFor([greatest], 1990).temporary.footballShare).toBe(0)
    expect(interestFor([greatest], 1990).persistent.footballShare).toBeGreaterThan(0)
  })
})

describe('stub seasons and fame', () => {
  it('plays a balanced season with one champion, once per year', () => {
    const s = playSeason(start())
    const r = s.franchises.map((t) => t.seasons.at(-1)!)
    expect(r.reduce((t, x) => t + x.wins, 0)).toBe(r.reduce((t, x) => t + x.losses, 0))
    expect(r.filter((x) => x.champion)).toHaveLength(1)
    expect(playSeason(s)).toBe(s)
  })

  it('splits the league result by last season\'s wins once there are results', () => {
    const s = playSeason(start())
    const shares = computeShares(s, 'wins')
    const won = (t: (typeof s.franchises)[number]) => t.seasons[0]!.wins + 0.5 * t.seasons[0]!.ties // ties count half
    const best = s.franchises.reduce((a, b) => (won(a) >= won(b) ? a : b))
    expect(Math.max(...Object.values(shares))).toBe(shares[best.id])
  })

  it('gives players fame apart from ability, mostly low', () => {
    const fame = start().players.map((p) => p.fame)
    expect(fame.every((f) => f >= 0 && f <= 100)).toBe(true)
    expect(fame.filter((f) => f <= 15).length).toBeGreaterThan(fame.length * 0.8)
  })
})
