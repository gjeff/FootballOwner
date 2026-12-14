import { beforeAll, describe, expect, it } from 'vitest'
import { getEra, isEraPlayable } from '@/data/eras'
import { getWorldData, validateWorldData } from '@/data/world'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { BASELINES_1966, BASELINES_1983, BASELINES_2026 } from '@/data/gameplayBaselines'
import type { GameState } from '@/types/game'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { takeoverCities } from './franchiseCities'
import { initialRules, isActive, isOptionAvailable, startingGateEvents } from '../rules/rules'
import { simBaselines } from '../sim/rules'

// Start of the Modern Era (1983): an established league taken over at New Game, like 2026, under
// the 1983 rulebook and baselines (Rules Catalog Draft 20, Gameplay Baselines Draft 12).

const era = getEra(1983)
const start = (cityId = 'chicago-il', teamCount = era.teams.default, seed = 7) =>
  createNewGame({ startYear: 1983, cityId, teamLocationName: 'Chicago', leagueName: 'The League', teamCount, options: buildOptions('normal', era) }, seed)

describe('1983 era data', () => {
  it('is playable, with a valid world that holds every slot and candidate', () => {
    expect(isEraPlayable(era)).toBe(true)
    const world = getWorldData(1983)
    expect(validateWorldData(world)).toEqual([])
    const ids = new Set(world.cities.map((c) => c.id))
    for (const id of [...era.takeover!.slots, ...era.takeover!.candidates]) expect(ids.has(id), id).toBe(true)
    expect(era.takeover!.slots.length).toBe(28)
    expect(era.cityIds.length).toBe(26)
    expect(era.teams).toEqual({ default: 28, min: 24, max: 32 })
    expect(world.nations[0]).toMatchObject({ sportsFanPct: 0.825, footballFanPct: 0.55, leagueFanPct: 0.4 })
  })

  it('keeps Real Events available (events are dated after 1983)', () => {
    expect(buildOptions('normal', era).events).toBe('real')
  })

  it('28 teams are the 1983 slots', () => {
    expect([...takeoverCities(era, 28)].sort()).toEqual([...era.takeover!.slots].sort())
  })
})

describe('1983 rulebook and baselines', () => {
  it('reads the Draft 20 column', () => {
    expect(initialRules(1983).enacted).toMatchObject({
      REGULAR_SEASON_GAMES: 16, PRESEASON_GAMES: 4, PLAYOFF_TEAMS: 10, MAX_ROSTER_SIZE: 49, DRAFT_ROUNDS: 12,
      FREE_AGENCY: 'Limited', SALARY_CAP: null, KICKOFF_LOCATION: 35, PLAY_CONVERSION: 0, OVERTIME_FORMAT: 'Sudden Death',
      OVERTIME_DURATION: 15, PLAY_CLOCK_DURATION: 30, REPLAY_SYSTEM: 'None', BYE_WEEKS: 0, CONTACT_SAFETY: 45,
    })
    for (const d of RULE_CATALOG) expect(d.catalog.startValues?.['1983'], d.id).toBeDefined()
  })

  it('picks the 1983 baselines for a 1983 start, the latest earlier column otherwise', () => {
    expect(simBaselines(1983)).toEqual(BASELINES_1983)
    expect(simBaselines(2000)).toEqual(BASELINES_1983)
    expect(simBaselines(1970)).toEqual(BASELINES_1966)
    expect(simBaselines(2026)).toEqual(BASELINES_2026)
  })
})

describe('taking over the 1983 league', () => {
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

  it('is an established league: 2 conferences of 3 divisions, older franchises, 49-man rosters', () => {
    expect(s.franchises.length).toBe(28)
    expect(s.league.alignment.conferences.length).toBe(2)
    for (const c of s.league.alignment.conferences) expect(c.divisions.length).toBe(3)
    for (const f of s.franchises) {
      expect(f.establishedYear).toBeGreaterThanOrEqual(1920)
      expect(f.establishedYear).toBeLessThanOrEqual(1976)
      expect(s.players.filter((p) => p.teamId === f.id).length).toBe(49)
    }
  })

  it('starts the books with 1983 stadiums and the league deals then running (no cable or streaming)', () => {
    const range = era.takeover!.stadiumCapacity
    for (const f of s.franchises) {
      const cap = s.finances[f.id]!.stadium.capacity
      expect(cap).toBeGreaterThanOrEqual(range.min)
      expect(cap).toBeLessThanOrEqual(range.max)
    }
    const deals = s.leagueFinances!.media.agreements
    expect(deals.map((d) => [d.category, d.startYear, d.duration])).toEqual([['radio', 1982, 4], ['television', 1982, 5]])
  })
})
