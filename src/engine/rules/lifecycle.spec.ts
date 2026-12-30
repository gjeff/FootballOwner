import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { finishYear, nextPhase, SUPPORTED } from '../testSupport'
import { regularSeasonGames } from './competition'
import { cancelPendingRule, enactPendingRules, setPendingRule } from './edit'
import { effectiveYear, validatePending } from './validate'

const start = (seed = 42) =>
  createNewGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    seed,
  )
const messages = (s: GameState) => validatePending(s).map((i) => `${i.ruleId}: ${i.message}`)
/** As if the gate event had happened. */
const withConcept = (s: GameState, id: string): GameState => ({ ...s, events: { ...s.events, completed: { ...s.events.completed, [id]: {} as never } } })

describe('pending rule changes', () => {
  it('holds one value per rule, and setting the enacted value cancels it', () => {
    let s = setPendingRule(start(), 'REGULAR_SEASON_GAMES', 8)
    s = setPendingRule(s, 'REGULAR_SEASON_GAMES', 7)
    expect(s.rules.pending).toEqual([{ ruleId: 'REGULAR_SEASON_GAMES', value: 7 }])
    expect(setPendingRule(s, 'REGULAR_SEASON_GAMES', 6).rules.pending).toEqual([])
    expect(cancelPendingRule(s, 'REGULAR_SEASON_GAMES').rules.pending).toEqual([])
  })

  it('enforces bounds, steps and annual limits against the enacted value', () => {
    const s = start()
    expect(messages(setPendingRule(s, 'REGULAR_SEASON_GAMES', 8))).toEqual([])
    expect(messages(setPendingRule(s, 'REGULAR_SEASON_GAMES', 9))[0]).toMatch(/at most 2 games a year/)
    expect(messages(setPendingRule(s, 'KICKOFF_LOCATION', 52))[0]).toMatch(/steps of 5/)
    expect(messages(setPendingRule(s, 'PLAYERS_ON_FIELD', 21)).join()).toMatch(/at most 1 players a year|from 6 players to 20 players/)
  })

  it('needs prerequisites, judged on the whole batch', () => {
    const s = withConcept(start(), 'OVERTIME')
    expect(messages(setPendingRule(s, 'OVERTIME_DURATION', 10)).join()).toMatch(/prerequisites/)
    const both = setPendingRule(setPendingRule(s, 'OVERTIME_FORMAT', 'Sudden Death'), 'OVERTIME_DURATION', 10)
    expect(messages(both)).toEqual([])
    expect(messages(setPendingRule(start(), 'FORWARD_PASS_ALLOWED', true)).join()).toMatch(/prerequisites/)
  })

  it('checks options and their availability', () => {
    const s = start()
    expect(messages(setPendingRule(s, 'GOALPOST_LOCATION', 'End Line')).join()).toMatch(/isn't available/)
    const deep = setPendingRule(setPendingRule(s, 'END_ZONE_DEPTH', 5), 'GOALPOST_LOCATION', 'End Line')
    expect(messages(deep)).toEqual([])
  })

  it('catches a bound broken by another change', () => {
    // A 100-yard field puts the kickoff spot (55) past midfield.
    const s = setPendingRule(start(), 'FIELD_LENGTH', 100)
    expect(messages(s).join()).toMatch(/KICKOFF_LOCATION: .*change it too/)
    expect(messages(setPendingRule(s, 'KICKOFF_LOCATION', 50))).toEqual([])
  })

  it("won't change rules that move only through proposals", () => {
    expect(messages(setPendingRule(start(), 'BLOCKING_FREEDOM', 7)).join()).toMatch(/proposals/)
  })
})

describe('March 1 enactment', () => {
  it('enacts the batch as the New Year phase ends, records it and builds the schedule from it', () => {
    let s = setPendingRule(start(), 'REGULAR_SEASON_GAMES', 8)
    expect(regularSeasonGames(s)).toBe(6)
    // Set in the New Year: in force the same year (Jeff, Dec 30).
    s = nextPhase(s, SUPPORTED)
    expect(s.clock.leagueYear).toBe(1890)
    expect(s.rules.enacted.REGULAR_SEASON_GAMES).toBe(8)
    expect(s.rules.pending).toEqual([])
    expect(s.rules.history).toContainEqual({ leagueYear: 1890, ruleId: 'REGULAR_SEASON_GAMES', from: 6, to: 8 })
    expect(s.yearPlan!.weeks.filter((w) => w.phase === 'RegularSeason')).toHaveLength(8)
    expect(s.events.news.some((n) => n.id === 'news-rules-1890')).toBe(true)
  })

  it('keeps later changes waiting until the next New Year phase ends', () => {
    let s = setPendingRule(nextPhase(start(), SUPPORTED), 'REGULAR_SEASON_GAMES', 8)
    expect(effectiveYear(s)).toBe(1891)
    s = finishYear(s, SUPPORTED)
    expect(s.clock).toMatchObject({ leagueYear: 1891, phase: 'StartOfLeagueYear' })
    expect(s.rules.enacted.REGULAR_SEASON_GAMES).toBe(6)
    expect(effectiveYear(s)).toBe(1891)
    s = nextPhase(s, SUPPORTED)
    expect(s.rules.enacted.REGULAR_SEASON_GAMES).toBe(8)
    expect(s.season!.games.filter((g) => g.phase === 'RegularSeason' && g.homeId === s.userFranchiseId || g.phase === 'RegularSeason' && g.awayId === s.userFranchiseId)).toHaveLength(8)
  })

  it('puts new money rules into the same year\'s books', () => {
    let s = withConcept(start(), 'REVENUE_SHARE')
    s = nextPhase(setPendingRule(s, 'REVENUE_SHARING', 10), SUPPORTED)
    expect(s.leagueFinances!.revenueSharing).toBeCloseTo(0.1)
  })

  it('drops changes that have become invalid and enacts the rest', () => {
    let s = setPendingRule(setPendingRule(start(), 'REGULAR_SEASON_GAMES', 8), 'PLAYOFF_TEAMS', 5)
    s = enactPendingRules(s)
    expect(s.rules.enacted.REGULAR_SEASON_GAMES).toBe(8)
    expect(s.rules.enacted.PLAYOFF_TEAMS).toBe(4)
  })

  it('locks a window rule after it changes', () => {
    let s = withConcept(start(), 'FORWARD_PASS')
    s = enactPendingRules(setPendingRule(s, 'FORWARD_PASS_ALLOWED', true))
    expect(messages(setPendingRule(s, 'FORWARD_PASS_ALLOWED', false)).join()).toMatch(/until 1895/)
  })

  it('locks only the reverse of a transition with a transition window', () => {
    const s = enactPendingRules(setPendingRule(start(), 'PUNT_FORMAT', 'Traditional'))
    expect(messages(setPendingRule(s, 'PUNT_FORMAT', 'Onside Recovery Permitted')).join()).toMatch(/until 1895/)
    expect(messages(setPendingRule(s, 'PUNT_FORMAT', 'Prohibited'))).toEqual([])
  })

  it('resizes rosters with the maximum roster size', () => {
    const s = enactPendingRules(setPendingRule(start(), 'MAX_ROSTER_SIZE', 20))
    const slots = Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0)
    expect(slots).toBe(20)
    expect(Object.values(s.league.universe.roster).every((n) => (n ?? 0) >= 1)).toBe(true)
  })
})

describe('discovery in play', () => {
  it('unlocks an option on its historical date without enacting it', async () => {
    const { playTo } = await import('../testSupport')
    const { isOptionAvailable } = await import('./rules')
    const s = playTo(start(), 1895, SUPPORTED)
    expect(s.events.completed.KICKOFF_TRADITIONAL).toBeDefined()
    expect(isOptionAvailable(s, 'KICKOFF_FORMAT', 'Traditional')).toBe(true)
    expect(s.rules.enacted.KICKOFF_FORMAT).toBe('Rugby Style')
  }, 60_000)
})
