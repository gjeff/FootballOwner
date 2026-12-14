import { beforeAll, describe, expect, it } from 'vitest'
import { getEra, isEraPlayable } from '@/data/eras'
import { getWorldData, validateWorldData } from '@/data/world'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { BASELINES_1933, BASELINES_1966, BASELINES_1983 } from '@/data/gameplayBaselines'
import type { GameState } from '@/types/game'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { takeoverCities } from './franchiseCities'
import { initialRules, isActive, isOptionAvailable, startingGateEvents } from '../rules/rules'
import { simBaselines } from '../sim/rules'

// Super Bowl Era (1966): an established league taken over at New Game, like 1983 and 2026, under
// the 1966 rulebook and baselines (Rules Catalog Draft 21, Gameplay Baselines Draft 14). The NFL
// and AFL are modelled as one league.

const era = getEra(1966)
const start = (cityId = 'chicago-il', teamCount = era.teams.default, seed = 7) =>
  createNewGame({ startYear: 1966, cityId, teamLocationName: 'Chicago', leagueName: 'The League', teamCount, options: buildOptions('normal', era) }, seed)

describe('1966 era data', () => {
  it('is playable, with a valid world that holds every slot and candidate', () => {
    expect(isEraPlayable(era)).toBe(true)
    const world = getWorldData(1966)
    expect(validateWorldData(world)).toEqual([])
    const ids = new Set(world.cities.map((c) => c.id))
    for (const id of [...era.takeover!.slots, ...era.takeover!.candidates]) expect(ids.has(id), id).toBe(true)
    expect(era.takeover!.slots.length).toBe(24)
    expect(era.cityIds.length).toBe(23)
    expect(era.teams).toEqual({ default: 24, min: 16, max: 28 })
    expect(world.nations[0]).toMatchObject({ sportsFanPct: 0.8, footballFanPct: 0.45, leagueFanPct: 0.3 })
  })

  it('keeps Real Events available (events are dated after 1966)', () => {
    expect(buildOptions('normal', era).events).toBe('real')
  })

  it('24 teams are the 1966 slots', () => {
    expect([...takeoverCities(era, 24)].sort()).toEqual([...era.takeover!.slots].sort())
  })
})

describe('1966 rulebook and baselines', () => {
  it('reads the Draft 21 column', () => {
    expect(initialRules(1966).enacted).toMatchObject({
      REGULAR_SEASON_GAMES: 14, PRESEASON_GAMES: 5, PLAYOFF_TEAMS: 4, MAX_ROSTER_SIZE: 40, DRAFT_ROUNDS: 20,
      FREE_AGENCY: 'Reserve', KICKOFF_LOCATION: 40, GOALPOST_LOCATION: 'Goal Line', HASH_MARK_WIDTH: 25, OVERTIME_FORMAT: 'None',
      DIVISION_STRUCTURE: 'Conferences', SCHEDULE_BALANCE: 'Group Exclusive', HOME_BLACKOUT: 'Home Market Blackouts', CONTACT_SAFETY: 37,
    })
    for (const d of RULE_CATALOG) expect(d.catalog.startValues?.['1966'], d.id).toBeDefined()
  })

  it('picks the 1966 baselines for a 1966 start, the latest earlier column otherwise', () => {
    expect(simBaselines(1966)).toEqual(BASELINES_1966)
    expect(simBaselines(1950)).toEqual(BASELINES_1933)
    expect(simBaselines(1980)).toEqual(BASELINES_1966)
    expect(simBaselines(1983)).toEqual(BASELINES_1983)
  })
})

describe('taking over the 1966 league', () => {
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

  it('is an established league: 2 conferences without divisions, older franchises, 40-man rosters', () => {
    expect(s.franchises.length).toBe(24)
    expect(s.league.alignment.conferences.length).toBe(2)
    for (const c of s.league.alignment.conferences) expect(c.divisions.length).toBe(1)
    for (const f of s.franchises) {
      expect(f.establishedYear).toBeGreaterThanOrEqual(1920)
      expect(f.establishedYear).toBeLessThanOrEqual(1966)
      expect(s.players.filter((p) => p.teamId === f.id).length).toBe(40)
    }
  })

  it('starts the books with 1966 stadiums, few roofs, and the league deals then running', () => {
    const range = era.takeover!.stadiumCapacity
    for (const f of s.franchises) {
      const cap = s.finances[f.id]!.stadium.capacity
      expect(cap).toBeGreaterThanOrEqual(range.min)
      expect(cap).toBeLessThanOrEqual(range.max)
    }
    expect(s.franchises.filter((f) => s.finances[f.id]!.stadium.roof !== 'outdoor').length).toBeLessThanOrEqual(3)
    const deals = s.leagueFinances!.media.agreements
    expect(deals.map((d) => [d.category, d.startYear, d.duration])).toEqual([['radio', 1966, 3], ['television', 1966, 2]])
  })
})
