import { beforeAll, describe, expect, it } from 'vitest'
import { ERAS, getEra, isEraPlayable } from '@/data/eras'
import { getWorldData, validateWorldData } from '@/data/world'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { BASELINES_1920, BASELINES_1933 } from '@/data/gameplayBaselines'
import type { GameState } from '@/types/game'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { takeoverCities } from './franchiseCities'
import { initialRules, isActive, isOptionAvailable, startingGateEvents } from '../rules/rules'
import { simBaselines } from '../sim/rules'

// 1933 (Forward Pass is Legal): the 10-team NFL taken over at New Game, like 1966, 1983 and 2026,
// under the NFL's first rulebook of its own and the 1933 baselines (Rules Catalog Draft 24,
// Gameplay Baselines Draft 17). Replaces the 1906 and 1936 starts.

const era = getEra(1933)
const start = (cityId = 'boston-ma', teamCount = era.teams.default, seed = 7) =>
  createNewGame({ startYear: 1933, cityId, teamLocationName: 'Boston', leagueName: 'The League', teamCount, options: buildOptions('normal', era) }, seed)

describe('1933 era data', () => {
  it('replaces the 1906 and 1936 starts', () => {
    expect(ERAS.map((e) => e.year)).toEqual([1890, 1920, 1933, 1966, 1983, 2026])
    expect(era.title).toBe('Forward Pass is Legal')
    expect(era.blurb).toBe('Most modern passing rules were established, and the first Championship game was played')
  })

  it('is playable, with a valid world that holds every slot and candidate', () => {
    expect(isEraPlayable(era)).toBe(true)
    const world = getWorldData(1933)
    expect(validateWorldData(world)).toEqual([])
    const ids = new Set(world.cities.map((c) => c.id))
    for (const id of [...era.takeover!.slots, ...era.takeover!.candidates]) expect(ids.has(id), id).toBe(true)
    expect(era.takeover!.slots.length).toBe(10)
    expect(era.cityIds.length).toBe(8)
    expect(era.teams).toEqual({ default: 10, min: 8, max: 14 })
    expect(world.nations[0]).toMatchObject({ sportsFanPct: 0.65, footballFanPct: 0.265, leagueFanPct: 0.09 })
  })

  it('keeps Real Events available', () => {
    expect(buildOptions('normal', era).events).toBe('real')
  })

  it('10 teams are the 1933 NFL; more add candidates, Detroit first', () => {
    expect([...takeoverCities(era, 10)].sort()).toEqual([...era.takeover!.slots].sort())
    expect(takeoverCities(era, 11)).toContain('detroit-mi')
  })
})

describe('1933 rulebook and baselines', () => {
  it('reads the Draft 24 column', () => {
    expect(initialRules(1933).enacted).toMatchObject({
      PASSING_FREEDOM: 5, HASH_MARK_WIDTH: 63, GOALPOST_LOCATION: 'Goal Line', KICK_CONVERSION_DISTANCE: 2,
      MAX_ROSTER_SIZE: 22, SUBSTITUTION_RULE: 'Limited Re-entry', DRAFT_FORMAT: 'None', OFFICIAL_COUNT: 4,
      DIVISION_STRUCTURE: 'Divisions', CHAMPIONSHIP_FORMAT: 'Championship Game', REGULAR_SEASON_GAMES: 12,
      REVENUE_SHARING: 15, PLAYER_TRADING: 'Unrestricted', MISSED_FG_POSSESSION: 'Touchback', PLAY_CLOCK_DURATION: 30,
    })
    for (const d of RULE_CATALOG) expect(d.catalog.startValues?.['1933'], d.id).toBeDefined()
  })

  it('picks the 1933 baselines for 1933 to 1965 starts', () => {
    expect(simBaselines(1933)).toEqual(BASELINES_1933)
    expect(simBaselines(1950)).toEqual(BASELINES_1933)
    expect(simBaselines(1932)).toEqual(BASELINES_1920)
  })
})

describe('taking over the 1933 league', () => {
  let s: GameState
  beforeAll(() => {
    s = start()
  })

  it('starts with every changed rule in force and its option available, the discoveries already made', () => {
    expect(startingGateEvents(s.rules.enacted).every((id) => s.events.completed[id])).toBe(true)
    for (const d of RULE_CATALOG) {
      const v = s.rules.enacted[d.id]
      if (v === d.initial || v === null) continue
      expect(isActive(s, d.id), d.id).toBe(true)
      if (d.kind === 'options') expect(isOptionAvailable(s, d.id, v as string), `${d.id}: ${v}`).toBe(true)
    }
  })

  it('is an established league: 2 divisions of 5, franchises from 1920–1933, 22-man one-platoon rosters', () => {
    expect(s.franchises.length).toBe(10)
    const groups = s.league.alignment.conferences.flatMap((c) => c.divisions)
    expect(groups.length).toBe(2)
    for (const g of groups) expect(g.teamIds.length).toBe(5)
    for (const f of s.franchises) {
      expect(f.establishedYear).toBeGreaterThanOrEqual(1920)
      expect(f.establishedYear).toBeLessThanOrEqual(1933)
      const roster = s.players.filter((p) => p.teamId === f.id)
      expect(roster.length).toBe(22)
      expect(new Set(roster.map((p) => p.position))).toEqual(new Set(['QB', 'RB', 'OL', 'TE']))
    }
  })

  it('starts the books with rented ballparks, no roofs and no league media deal', () => {
    const range = era.takeover!.stadiumCapacity
    for (const f of s.franchises) {
      const st = s.finances[f.id]!.stadium
      expect(st.capacity).toBeGreaterThanOrEqual(range.min)
      expect(st.capacity).toBeLessThanOrEqual(range.max)
      expect((st.roof !== 'outdoor')).toBe(false)
    }
    expect(s.leagueFinances!.media.agreements).toEqual([])
  })
})
