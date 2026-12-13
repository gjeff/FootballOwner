import { beforeAll, describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { getWorldData, validateWorldData } from '@/data/world'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { TAKEOVER_STADIUM } from '@/data/finance'
import type { GameState } from '@/types/game'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { franchiseCities, metroScore, takeoverCities } from './franchiseCities'
import { generateAlignment } from './alignment'
import { initialRules, isActive, isOptionAvailable, startingGateEvents } from '../rules/rules'
import { simBaselines } from '../sim/rules'
import { groupEntries, affiliatedPct } from '../world/fans'
import { shareOf, projectConsolidated } from '../labor/consolidated'
import { estimateLeagueYear, franchiseEstimates } from '../finance/league/projection'
import { leagueAgreementEnds } from '../finance/league/media'
import { veteranLevel } from './universe/takeover'

// Into the Future (2026): an established league taken over at New Game.

const era = getEra(2026)
const start = (cityId = 'green-bay-wi', teamCount = 32, seed = 7) =>
  createNewGame({ startYear: 2026, cityId, teamLocationName: 'Home', leagueName: 'The League', teamCount, options: buildOptions('normal', era) }, seed)

describe('2026 era data', () => {
  it('is playable, with a valid world that holds every slot and candidate', () => {
    const world = getWorldData(2026)
    expect(validateWorldData(world)).toEqual([])
    const ids = new Set(world.cities.map((c) => c.id))
    for (const id of [...era.takeover!.slots, ...era.takeover!.candidates]) expect(ids.has(id), id).toBe(true)
    expect(era.cityIds.length).toBe(30)
    expect(era.teams).toEqual({ default: 32, min: 24, max: 36 })
  })

  it('defaults Real Events to Made-Up, other presets unchanged', () => {
    expect(buildOptions('normal', era).events).toBe('made-up')
    expect(buildOptions('easy', era).events).toBe('none')
    expect(buildOptions('normal', getEra(1890)).events).toBe('real')
  })
})

describe('starting rulebook', () => {
  it('1890 is unchanged; 2026 reads the Draft 18 column', () => {
    const r1890 = initialRules(1890).enacted
    for (const d of RULE_CATALOG) expect(r1890[d.id]).toEqual(d.initial)
    expect(initialRules().enacted).toEqual(r1890)
    const r = initialRules(2026).enacted
    expect(r).toMatchObject({ FIELD_LENGTH: 100, TOUCHDOWN_POINTS: 6, REGULAR_SEASON_GAMES: 17, SUBSTITUTION_RULE: 'Unlimited', MAX_ROSTER_SIZE: 53, KICKOFF_FORMAT: 'Protected', SALARY_CAP: 42 })
  })

  it('a 2026 game starts with every changed rule in force and its option available', () => {
    const s = start()
    expect(startingGateEvents(s.rules.enacted).every((id) => s.events.completed[id])).toBe(true)
    for (const d of RULE_CATALOG) {
      const v = s.rules.enacted[d.id]
      if (v === d.initial || v === null) continue
      expect(isActive(s, d.id), d.id).toBe(true)
      if (d.kind === 'options') expect(isOptionAvailable(s, d.id, v as string), `${d.id}: ${v}`).toBe(true)
    }
    // Discoveries made before the start leave no news behind.
    expect(s.events.news.filter((n) => n.date < '2026-03-01')).toEqual([])
  })

  it('plays under the 2026 baselines', () => {
    expect(simBaselines(2026).RUSH_AVG_GAIN).toBe(4.4)
    expect(simBaselines(1890).RUSH_AVG_GAIN).toBe(2.5)
    expect(simBaselines(1950).RUSH_AVG_GAIN).toBe(3.2) // latest column at or before: 1920's
  })
})

describe('choosing franchise metros', () => {
  it('32 teams are the established slots', () => {
    expect([...takeoverCities(era, 32)].sort()).toEqual([...era.takeover!.slots].sort())
  })

  it('smaller leagues drop the weakest slots; the owner always keeps his city', () => {
    const small = takeoverCities(era, 24)
    expect(small.length).toBe(24)
    expect(small).not.toContain('green-bay-wi')
    const mine = franchiseCities(era, 'green-bay-wi', 24)
    expect(mine.cityIds.length).toBe(24)
    expect(mine.cityIds[mine.userIndex]).toBe('green-bay-wi')
  })

  it('larger leagues add candidates, preferring markets without a team', () => {
    const big = takeoverCities(era, 36)
    expect(big.length).toBe(36)
    const added = big.slice(32)
    expect(added.every((id) => era.takeover!.candidates.includes(id))).toBe(true)
    expect(new Set(added).size).toBe(4)
    // A third team in the LA market scores below a standalone Oklahoma City.
    const city = (id: string) => getWorldData(2026).cities.find((c) => c.id === id)!
    const fans = (id: string) => city(id).population * city(id).leagueFanPct
    expect(metroScore(fans('riverside-ca'), 2)).toBeLessThan(metroScore(fans('oklahoma-city-ok'), 0))
    expect(metroScore(fans('riverside-ca'), 2)).toBeGreaterThan(metroScore(1_000_000 * 0.4, 0))
  })
})

describe('alignment', () => {
  const teams = (n: number) => takeoverCities(era, n).map((cityId, i) => ({ id: `t${i}`, cityId }))
  it.each([[24, 3], [32, 4], [36, 4]])('%i teams: two conferences of %i divisions, 3-5 teams each, everyone once', (n, divisions) => {
    const a = generateAlignment(teams(n), 'Conferences & Divisions')
    expect(a.conferences.length).toBe(2)
    const ids = a.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teamIds))
    expect(new Set(ids).size).toBe(n)
    for (const c of a.conferences) {
      expect(c.divisions.length).toBe(divisions)
      for (const d of c.divisions) expect(d.teamIds.length).toBeGreaterThanOrEqual(3)
      expect(new Set(c.divisions.map((d) => d.name)).size).toBe(c.divisions.length)
    }
  })
})

describe('a 2026 New Game', () => {
  let s: GameState
  beforeAll(() => {
    s = start()
  })

  it('takes over an established 32-team league with geographic conferences and divisions', () => {
    expect(s.franchises.length).toBe(32)
    expect(s.franchises.filter((f) => f.cityId === 'new-york-ny').length).toBe(2)
    expect(s.franchises.at(-1)!.cityId).toBe('green-bay-wi')
    expect(s.franchises.every((f) => f.establishedYear! >= 1920 && f.establishedYear! <= 2002)).toBe(true)
    expect(s.league.alignment.conferences.flatMap((c) => c.divisions).length).toBe(8)
    expect(s.options.events).toBe('made-up')
  })

  it('seeds established fan bases that never exceed the league fans anywhere', () => {
    for (const entry of groupEntries(s.world)) {
      expect(affiliatedPct(s.world, s.franchises, entry)).toBeLessThanOrEqual(entry.group.leagueFanPct + 1e-9)
    }
    for (const f of s.franchises) {
      expect(f.fans.metro.casualFanPct).toBeGreaterThan(0.05)
      expect(f.fans.metro.dieHardFanPct).toBeGreaterThan(0.02)
      expect(f.fans.national.casualFanPct).toBeGreaterThan(0)
    }
    // Two franchises in one metro split it.
    const ny = s.franchises.filter((f) => f.cityId === 'new-york-ny')
    expect(ny[0]!.fans.metro.casualFanPct).toBeCloseTo(ny[1]!.fans.metro.casualFanPct, 6)
  })

  it('fills 53-man rosters with one-way specialists who already have careers and names', () => {
    const rostered = s.players.filter((p) => p.teamId)
    for (const f of s.franchises) expect(rostered.filter((p) => p.teamId === f.id).length).toBe(53)
    expect(s.players.every((p) => p.secondaryPosition === null)).toBe(true)
    const veterans = rostered.filter((p) => s.clock.leagueYear - p.birthYear >= 28)
    expect(veterans.every((p) => p.seasons >= 3)).toBe(true)
    const famous = rostered.filter((p) => p.fame >= 40)
    expect(famous.length).toBeGreaterThan(10)
    // Franchises know their own veterans well.
    for (const f of s.franchises.slice(0, 4)) {
      for (const p of rostered.filter((x) => x.teamId === f.id)) {
        expect(s.scouting.views[f.id]![p.id]!.scout!.level).toBeGreaterThanOrEqual(veteranLevel(p.seasons))
      }
    }
  })

  it('starts the books as an established league: stadiums, deals, cash, no debt', () => {
    const T = TAKEOVER_STADIUM
    for (const f of s.franchises) {
      const fin = s.finances[f.id]!
      expect(fin.stadium.capacity).toBeGreaterThanOrEqual(T.capacity.min)
      expect(fin.stadium.capacity).toBeLessThanOrEqual(T.capacity.max)
      expect(fin.cash).toBeGreaterThan(0)
      const radio = fin.media.agreements.filter((a) => a.category === 'radio')
      expect(radio.length).toBe(1)
      expect(radio[0]!.annualAmount).toBeGreaterThan(0)
    }
    expect(s.finances[s.userFranchiseId]!.cash).toBe(s.options.finances.initialCapital)
    expect(s.options.finances.initialCapital).toBe(60_000_000)
    const deals = s.leagueFinances!.media.agreements
    expect(deals.map((a) => [a.category, leagueAgreementEnds(a), a.exclusive])).toEqual([
      ['radio', 2028, false], ['television', 2029, true], ['cable', 2030, true], ['streaming', 2031, true],
    ])
  })

  it('players expect the share they already get (option a)', () => {
    const lf = s.leagueFinances!
    const estimates = franchiseEstimates(s)
    const share = shareOf(projectConsolidated(s, estimates, estimateLeagueYear(s, lf, estimates)))!
    expect(lf.labor.expectedShare).toBeCloseTo(share, 2)
    // 1890 still starts from its anchor.
    const old = createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 3)
    expect(old.leagueFinances!.labor.expectedShare).toBe(0.45)
  })

  it('is the same league from the same seed', () => {
    const again = start()
    expect(again.franchises.map((f) => [f.cityId, f.mascot, f.fans])).toEqual(s.franchises.map((f) => [f.cityId, f.mascot, f.fans]))
    expect(again.leagueFinances!.media.agreements).toEqual(s.leagueFinances!.media.agreements)
  })
})
