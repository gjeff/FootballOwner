import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { createFoundedGame, playTo, SUPPORTED } from '../testSupport'
import { EVENT_CATALOG } from '@/data/events'
import { NEWS_UI } from '@/data/news'
import type { EventSource, GameState } from '@/types/game'
import { addDuration } from '../calendar/dates'
import { periodTouchesWindow, phasePeriod } from '../calendar/periods'
import { buildOptions } from '../league/difficulty'
import { acknowledgeNews, endPhaseEvents, fireEvent, foundEvents, startYearEvents } from './engine'
import { render, type EventContext } from './context'
import { meets } from './functions'
import { resolveVariables } from './variables'
import { createRng } from '../util/rng'
import { adoption, hasInnovation, isGateOpen, newsExposure, reachIn } from './innovations'
import { validateCatalog } from './validate'

// Tests that need finance (media deals) or labor (players association) come back with them.

const start = (seed = 42, events: EventSource = 'real') => {
  const options = { ...buildOptions('normal', getEra(1890)), events }
  return createFoundedGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 8, options }, seed)
}


/** The events a game starting in `year` begins with, without needing that era's world data. */
const foundedIn = (year: number, events: EventSource = 'real', seed = 1) => {
  const s = start(seed, events)
  return foundEvents({ ...s, clock: { ...s.clock, leagueYear: year } }).events
}

describe('catalog', () => {
  it('bundled definitions, profiles, stories and variables are valid', () => {
    expect(validateCatalog(EVENT_CATALOG)).toEqual([])
  })

  it('every story can be told in some year, with nothing left unfilled, and every requirement refers to something real', () => {
    const base = start()
    const told = new Set<string>()
    const seen = new Set<string>()
    for (const year of [1890, 1900, 1925, 1945, 1955, 1965, 1985, 2000, 2015, 2026]) {
      const s: GameState = { ...base, clock: { ...base.clock, leagueYear: year }, events: foundedIn(year) }
      for (const st of EVENT_CATALOG.stories) {
        const id = { Player: s.players.find((p) => p.teamId)?.id, Coach: s.coaches.find((c) => c.teamId)?.id, Franchise: s.userFranchiseId }[st.targetType as 'Player' | 'Coach' | 'Franchise']
        if (!id) continue
        for (let seed = 1; seed <= 12; seed++) {
          const ctx: EventContext = {
            s, rng: createRng(seed), period: { from: `${year}-01-01`, to: `${year}-12-31` }, phase: 'RegularSeason', consequences: [], queue: [], signals: [], news: [],
            target: { type: st.targetType, id }, instance: { id: 'i', definitionId: 'story', startYear: year, startPhase: 'RegularSeason', startDate: `${year}-09-01`, vars: {}, data: { context: {} } },
          }
          if (!meets(ctx, st.requirementsList, (r) => !JSON.stringify(r.parameterList).includes('$target')) || !resolveVariables(ctx, st.variableList)) continue
          told.add(st.id)
          for (const [name, v] of Object.entries(ctx.instance!.vars)) seen.add(`${st.variableList!.find((x) => x.name === name)!.source}:${(v as { name?: string }).name}`)
          for (const text of [...st.headlines.map((h) => render(ctx, h, true)), ...st.descriptions.map((d) => render(ctx, d))]) expect(text).not.toMatch(/[|]|undefined|\[object/)
        }
      }
    }
    const types = new Set(EVENT_CATALOG.stories.filter((st) => st.targetType !== 'Coach' || base.coaches.some((c) => c.teamId)).map((st) => st.id))
    expect([...types].filter((x) => !told.has(x))).toEqual([])
    // Year-bound choices do come up (they used to name a year that didn't exist).
    expect(seen.has('contest:golf tournament')).toBe(true)
  })

  it('reports unknown functions instead of ignoring them', () => {
    const bad = { ...EVENT_CATALOG, stories: [{ ...EVENT_CATALOG.stories[0]!, id: 'X', requirementsList: [{ checkFunction: 'nope', parameterList: [] }] }] }
    expect(validateCatalog(bad).some((p) => p.includes('unknown requirement function nope'))).toBe(true)
  })
})

describe('calendar helpers', () => {
  it('adds calendar months for durations that cross phases (§4.5)', () => {
    expect(addDuration('1925-08-15', 4, 'Months')).toBe('1925-12-15')
  })

  it('handles date windows across New Year', () => {
    expect(periodTouchesWindow({ from: '1925-12-20', to: '1926-01-03' }, '12-15', '01-05')).toBe(true)
    expect(periodTouchesWindow({ from: '1925-06-01', to: '1925-08-01' }, '12-15', '01-05')).toBe(false)
  })
})

describe('innovations', () => {
  it('counts everything before a later start year as done, without news (§14.4)', () => {
    const e = foundedIn(1966)
    expect(e.completed.TV_FOOTBALL).toBeDefined()
    expect(e.completed.UNIONIZATION).toBeDefined()
    expect(e.news).toEqual([])
    expect(e.innovationHistory.some((h) => h.definitionId === 'RADIO_COMMERCIAL')).toBe(true)
    // Its follow-on is still waiting, since cable comes later.
    expect(e.scheduledYears.CABLE_TELEVISION).toBe(1972)
  })

  it('fixes root inventions in their real year, and moves them up to ±5 years under Made-Up Events', () => {
    expect(foundedIn(1890, 'real').scheduledYears.RADIO_COMMERCIAL).toBe(1920)
    expect(foundedIn(1890, 'none').scheduledYears.RADIO_COMMERCIAL).toBe(1920)
    const madeUp = [1, 2, 3, 4, 5, 6].map((seed) => foundedIn(1890, 'made-up', seed).scheduledYears.RADIO_COMMERCIAL!)
    expect(madeUp.every((y) => y >= 1915 && y <= 1925)).toBe(true)
    expect(new Set(madeUp).size).toBeGreaterThan(1)
  })

  it('happens on schedule, and follow-ons become possible only afterwards', () => {
    const s = playTo(start(5), 1935, SUPPORTED)
    expect(s.events.completed.RADIO_COMMERCIAL!.firstOccurrenceYear).toBe(1920)
    const coverage = s.events.completed.RADIO_FOOTBALL
    expect(coverage).toBeDefined()
    expect(coverage!.firstOccurrenceYear).toBeGreaterThanOrEqual(1921)
    expect(s.events.innovationHistory[0]!.year).toBeGreaterThanOrEqual(s.events.innovationHistory.at(-1)!.year)
    // Technology reads the innovations: radio is spreading by 1935.
    expect(s.technology.access.radio).toBeGreaterThan(0)
  }, 600_000) // plays many simulated seasons

  it('spreads reach over an adoption curve instead of jumping', () => {
    const tv = { TV_FOOTBALL: { occurrenceCount: 1, firstOccurrenceYear: 1950, lastOccurrenceYear: 1950 } }
    const s = { clock: { leagueYear: 1960 }, events: { completed: tv } }
    expect(adoption(s, 'TV_FOOTBALL', 1950)).toBe(0)
    const a = [1951, 1955, 1958, 1962].map((y) => adoption(s, 'TV_FOOTBALL', y))
    expect(a).toEqual([...a].sort())
    expect(adoption(s, 'TV_FOOTBALL', 1962)).toBe(1)
    expect(reachIn(s, 1962).national).toBeGreaterThan(reachIn(s, 1951).national)
    expect(newsExposure({ clock: { leagueYear: 1890 }, events: { completed: {} } })).toBeLessThan(newsExposure(s))
  })

  it('gates on innovations and rules in force, not on years', () => {
    const s = start()
    expect(hasInnovation(s, 'RADIO_COMMERCIAL')).toBe(false)
    expect(isGateOpen(s, { innovation: 'RADIO_COMMERCIAL' })).toBe(false)
    // The year alone opens nothing: the rule has to be enacted.
    expect(isGateOpen({ ...s, clock: { ...s.clock, leagueYear: 1906 } }, { rule: 'FORWARD_PASS_ALLOWED' })).toBe(false)
    const passing = { ...s.rules, enacted: { ...s.rules.enacted, FORWARD_PASS_ALLOWED: true } }
    const discovered = { ...s.events, completed: { ...s.events.completed, FORWARD_PASS: s.events.completed.FORWARD_PASS ?? ({} as never) } }
    expect(isGateOpen({ ...s, rules: passing, events: discovered }, { rule: 'FORWARD_PASS_ALLOWED' })).toBe(true)
  })
})

describe('processing', () => {
  it('runs each processing point once, even if called again (§31.4)', () => {
    const s = start()
    const once = endPhaseEvents(s)
    expect(endPhaseEvents(once)).toBe(once)
    expect(startYearEvents(s)).toBe(s) // already run when the game was created
  })

  it('reports World Events as they begin, with a dialog for major ones', () => {
    const s = playTo(start(3), 1893, SUPPORTED) // the 1893 panic is announced at the Start of League Year
    const panic = s.events.news.find((n) => n.headline === 'Panic of 1893')
    expect(panic?.display).toBe('dialog')
    expect(s.events.dialogQueue).toContain(panic!.id)
    expect(acknowledgeNews(s, panic!.id).events.dialogQueue).not.toContain(panic!.id)
  })

  it('fires explicit events from other subsystems right away', () => {
    const s = fireEvent(start(), 'LEAGUE_MEDIA_AGREEMENT', { categoryLabel: 'Radio', categoryLabelLower: 'radio', organization: 'NRN', duration: 3 })
    expect(s.events.news[0]!.headline).toBe('League Signs Radio Deal with NRN')
  })

  it('keeps the rolling news history bounded', () => {
    const s = playTo(start(6), 1900, SUPPORTED)
    const queued = new Set(s.events.dialogQueue)
    expect(s.events.news.filter((n) => !queued.has(n.id)).length).toBeLessThanOrEqual(50)
  })
})

describe('random news', () => {
  /** A modern-sized league in a news-heavy phase, so incidents actually happen. */
  function busy(seed: number, phase: GameState['clock']['phase'] = 'RegularSeason'): GameState {
    const s = start(seed)
    const many = Array.from({ length: 6 }, (_, k) => s.players.map((p) => ({ ...p, id: `${p.id}-${k}` }))).flat()
    const completed = { ...s.events.completed, TV_FOOTBALL: { occurrenceCount: 1, firstOccurrenceYear: 1880, lastOccurrenceYear: 1880 } }
    return { ...s, players: many, clock: { ...s.clock, phase }, events: { ...s.events, completed } }
  }

  const fameMoves = (before: GameState, after: GameState) =>
    after.players.filter((p, i) => p.fame !== before.players[i]!.fame || p.unavailability.length !== before.players[i]!.unavailability.length).length

  it('changes Fame whether or not the story is shown, and caps routine stories', () => {
    // Random by nature: any one seed can be quiet, so look across a few.
    let moved = 0
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = busy(seed)
      const after = endPhaseEvents(s)
      moved += fameMoves(s, after)
      // Routine stories are capped; a story relevant enough is always published, on top of the cap.
      const published = after.events.news.filter((n) => n.category === 'player' && n.relevance < NEWS_UI.alwaysDisplayRelevance).length
      expect(published).toBeLessThanOrEqual(NEWS_UI.routinePerRun)
    }
    expect(moved).toBeGreaterThan(0)
  })

  it('more stories add variety, not frequency (§17.5)', () => {
    const count = () => [...Array(30).keys()].reduce((t, seed) => t + fameMoves(busy(seed), endPhaseEvents(busy(seed))), 0)
    const normal = count()
    const stories = EVENT_CATALOG.stories
    EVENT_CATALOG.stories = [...stories, ...stories.map((st) => ({ ...st, id: `${st.id}-copy` }))]
    try {
      const doubled = count()
      expect(Math.abs(doubled - normal) / normal).toBeLessThan(0.25)
    } finally {
      EVENT_CATALOG.stories = stories
    }
  }, 600_000)

  it('dates seasonal stories inside their months', () => {
    const s = busy(2)
    const period = phasePeriod(s)
    expect(period.from < period.to).toBe(true)
    // In 1890 the Regular Season runs Sep 1 into February, so Christmas stories may happen;
    // they never may in the summer.
    const christmas = endPhaseEvents(s).events.news.filter((n) => n.headline.includes('Christmas'))
    expect(christmas.every((n) => n.phase === 'RegularSeason')).toBe(true)
    const summer = endPhaseEvents(busy(2, 'OffseasonWorkouts'))
    expect(summer.events.news.some((n) => n.headline.includes('Christmas'))).toBe(false)
  })
})
