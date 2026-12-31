import { describe, expect, it } from 'vitest'
import { DISCOVERY_CONDITIONS } from '@/data/rules/discovery'
import { getEventDefinition } from '@/data/events'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { discoverAtYearEnd, discoveryChance, pressure } from './discovery'

const start = () =>
  createNewGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    42,
  )
const cond = (id: string) => DISCOVERY_CONDITIONS.find((c) => c.event === id)!
const atYear = (s: GameState, leagueYear: number): GameState => ({ ...s, clock: { ...s.clock, leagueYear } })
/** This season's records, best first. */
function withSeason(s: GameState, records: [number, number][]): GameState {
  const year = s.clock.leagueYear
  return {
    ...s,
    franchises: s.franchises.map((f, i) => ({
      ...f,
      seasons: [...f.seasons, { year, wins: records[i]![0], losses: records[i]![1], ties: 0, champion: false, pointsFor: 0, pointsAgainst: 0 }],
    })),
  }
}
const done = (s: GameState, id: string): GameState => ({ ...s, events: { ...s.events, completed: { ...s.events.completed, [id]: {} as never } } })

describe('conditional rule discoveries', () => {
  it('has an event for every condition', () => {
    for (const c of DISCOVERY_CONDITIONS) expect(getEventDefinition(c.event)?.triggerType, c.event).toBe('Explicit')
  })

  it('waits for the earliest year and hard prerequisites', () => {
    const s = start()
    expect(discoveryChance(atYear(s, 1928), cond('SALARY_CAP'))).toBe(0)
    expect(discoveryChance(s, cond('SALARY_FLOOR'))).toBe(0) // needs UNIONIZATION
    expect(discoveryChance(s, cond('PLAYOFF_TOURNAMENT_DISCOVERY'))).toBe(0) // needs CHAMPIONSHIP
    expect(discoveryChance(done(s, 'DRAFT'), cond('DRAFT'))).toBe(0) // already discovered
  })

  it('takes the strongest of the salary cap paths', () => {
    expect(discoveryChance(atYear(start(), 1983), cond('SALARY_CAP'))).toBeCloseTo(0.12)
  })

  it('has no unconditional chance of a championship game', () => {
    const level = withSeason(start(), [[5, 1], [5, 1], [3, 3], [2, 4], [2, 4], [1, 5]])
    const clear = withSeason(start(), [[6, 0], [4, 2], [3, 3], [2, 4], [2, 4], [1, 5]])
    expect(pressure(level, 'tiedLeaders')).toBe(1)
    expect(discoveryChance(level, cond('CHAMPIONSHIP'))).toBeCloseTo(0.25)
    expect(discoveryChance(clear, cond('CHAMPIONSHIP'))).toBe(0)
  })

  it('never discovers what the rulebook already uses, and has a title game by 1933 (Jeff, Dec 31)', () => {
    const s = atYear(start(), 2001)
    const modern = { ...s, events: { ...s.events, completed: {} }, rules: { ...s.rules, enacted: { ...s.rules.enacted, CHAMPIONSHIP_FORMAT: 'Playoff Tournament' } } }
    const next = discoverAtYearEnd(modern)
    expect(next.events.completed.CHAMPIONSHIP).toBeTruthy()
    expect(next.events.completed.PLAYOFF_TOURNAMENT_DISCOVERY).toBeTruthy()
    expect(next.events.news.length).toBe(modern.events.news.length)
    expect(discoverAtYearEnd(atYear(start(), 1932)).events.completed.CHAMPIONSHIP).toBeTruthy()
  })

  it('discovers by firing the event, which unlocks without enacting', () => {
    let s = withSeason(start(), [[5, 1], [5, 1], [3, 3], [2, 4], [2, 4], [1, 5]])
    for (let i = 0; i < 40 && !s.events.completed.CHAMPIONSHIP; i++) s = discoverAtYearEnd(s)
    expect(s.events.completed.CHAMPIONSHIP).toBeDefined()
    expect(s.rules.enacted.CHAMPIONSHIP_FORMAT).toBe('No Championship Game')
  })
})
