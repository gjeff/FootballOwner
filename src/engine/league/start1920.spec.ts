import { beforeAll, describe, expect, it } from 'vitest'
import { getEra, isEraPlayable } from '@/data/eras'
import { getWorldData, validateWorldData } from '@/data/world'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { BASELINES_1890, BASELINES_1920, BASELINES_2026 } from '@/data/gameplayBaselines'
import type { GameState } from '@/types/game'
import { buildOptions } from './difficulty'
import { createFoundedGame } from '../testSupport'
import { initialRules, isActive, isOptionAvailable, startingGateEvents } from '../rules/rules'
import { simBaselines } from '../sim/rules'

// Start of the NFL (1920): a brand-new league, like 1890, under the 1920 rulebook and baselines
// (Rules Catalog Draft 19, Gameplay Baselines Draft 11).

const era = getEra(1920)
const start = (cityId = 'canton-oh', teamCount = era.teams.default, seed = 7) =>
  createFoundedGame({ startYear: 1920, cityId, teamLocationName: 'Canton', leagueName: 'The League', teamCount, options: buildOptions('normal', era) }, seed)

describe('1920 era data', () => {
  it('is playable, with a valid world that holds every city it offers', () => {
    expect(isEraPlayable(era)).toBe(true)
    expect(era.takeover).toBeUndefined()
    const world = getWorldData(1920)
    expect(validateWorldData(world)).toEqual([])
    const ids = new Set(world.cities.map((c) => c.id))
    for (const id of era.cityIds) expect(ids.has(id), id).toBe(true)
    expect(era.teams).toEqual({ default: 14, min: 8, max: 18 })
    // A new league: football fans but no league fans yet.
    expect(world.nations[0]).toMatchObject({ sportsFanPct: 0.55, footballFanPct: 0.2, leagueFanPct: 0 })
    expect(world.cities.every((c) => c.leagueFanPct === 0)).toBe(true)
  })

  it('keeps Real Events available (events are dated after 1920)', () => {
    expect(buildOptions('normal', era).events).toBe('real')
  })
})

describe('1920 rulebook and baselines', () => {
  it('reads the Draft 19 column', () => {
    const r = initialRules(1920).enacted
    expect(r).toMatchObject({
      FIELD_LENGTH: 100, END_ZONE_DEPTH: 10, GAME_DURATION: 60, DOWNS_PER_SERIES: 4, FIRST_DOWN_DISTANCE: 10, FORWARD_PASS_ALLOWED: true,
      TOUCHDOWN_POINTS: 6, FIELD_GOAL_POINTS: 3, KICK_CONVERSION_POINTS: 1, KICKOFF_LOCATION: 40, KICKOFF_FORMAT: 'Traditional',
      SUBSTITUTION_RULE: 'Limited Re-entry', MAX_ROSTER_SIZE: 18, REGULAR_SEASON_GAMES: 10, CONTACT_SAFETY: 34,
      CLOCK_STOPPAGE_RULES: 'Limited Stoppages', PLAY_CLOCK_DURATION: 25, TEAM_TIMEOUTS: 3, GOALPOST_LOCATION: 'Goal Line',
    })
    // Every catalog rule has a 1920 value.
    for (const d of RULE_CATALOG) expect(d.catalog.startValues?.['1920'], d.id).toBeDefined()
  })

  it('picks the 1920 baselines for a 1920 start, and still 1890 and 2026 for theirs', () => {
    expect(simBaselines(1890)).toEqual(BASELINES_1890)
    expect(simBaselines(1920)).toEqual(BASELINES_1920)
    expect(simBaselines(1932)).toEqual(BASELINES_1920)
    expect(simBaselines(2026)).toEqual(BASELINES_2026)
  })
})

describe('founding a 1920 league', () => {
  let s: GameState
  beforeAll(() => {
    s = start()
  })

  it('founds the 1920 clubs with the owner last, every franchise new', () => {
    expect(s.franchises.map((f) => f.cityId)).toEqual([...era.cityIds.filter((id) => id !== 'canton-oh').slice(0, 13), 'canton-oh'])
    expect(s.userFranchiseId).toBe(s.franchises.at(-1)!.id)
    for (const f of s.franchises) {
      expect(f.foundedYear).toBe(1920)
      expect(f.establishedYear).toBeUndefined()
    }
  })

  it('starts with every changed rule in force and its option available, the discoveries already made', () => {
    expect(startingGateEvents(s.rules.enacted).every((id) => s.events.completed[id])).toBe(true)
    for (const d of RULE_CATALOG) {
      const v = s.rules.enacted[d.id]
      if (v === d.initial || v === null) continue
      expect(isActive(s, d.id), d.id).toBe(true)
      if (d.kind === 'options') expect(isOptionAvailable(s, d.id, v as string), `${d.id}: ${v}`).toBe(true)
    }
    // Discovered before the start: no news, nothing still pending for them.
    const gates = new Set(startingGateEvents(s.rules.enacted))
    expect(s.events.pending.some((p) => gates.has(p.definitionId))).toBe(false)
  })

  it('fills 18-man one-platoon rosters', () => {
    for (const f of s.franchises) {
      const roster = s.players.filter((p) => p.teamId === f.id)
      // The regular-season 18, up to the expanded offseason target before final cuts (Player Acquisition §8).
      expect(roster.length).toBeGreaterThanOrEqual(18)
      expect(roster.length).toBeLessThanOrEqual(23)
      expect(new Set(roster.map((p) => p.position))).toEqual(new Set(['QB', 'RB', 'OL', 'TE']))
    }
  })

  it('an 1890 start is unchanged by the starting-gates step', () => {
    const old = createFoundedGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 7)
    expect(startingGateEvents(old.rules.enacted)).toEqual([])
  })
})
