import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { finishYear, SUPPORTED, createStaffedGame } from '../testSupport'
import { applicableSuggestions, offerSuggestions } from './suggestions'

const start = (seed = 42) =>
  createStaffedGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    seed,
  )
/** The owner's last season: wins and losses. */
function lastSeason(s: GameState, wins: number, losses: number): GameState {
  return {
    ...s,
    franchises: s.franchises.map((f) =>
      f.id === s.userFranchiseId
        ? { ...f, seasons: [...f.seasons, { year: s.clock.leagueYear - 1, wins, losses, ties: 0, champion: false, pointsFor: 0, pointsAgainst: 0 }] }
        : f,
    ),
  }
}
const withSettings = (s: GameState, edit: Partial<GameState['franchises'][number]['settings']>): GameState => ({
  ...s,
  franchises: s.franchises.map((f) => (f.id === s.userFranchiseId ? { ...f, settings: { ...f.settings, ...edit } } : f)),
})
const ids = (s: GameState) => applicableSuggestions(s).map((x) => x.g.id)

describe('franchise management suggestions', () => {
  it('none for a winning club run like its rivals', () => {
    expect(ids(lastSeason(start(), 5, 1))).toEqual([])
  })

  it('the GM asks for scouting when the club skimps on it and loses', () => {
    const s = withSettings(lastSeason(start(), 1, 5), { scoutingBudget: 0 })
    expect(ids(s)).toContain('scoutingResources')
    expect(ids(withSettings(lastSeason(start(), 5, 1), { scoutingBudget: 0 }))).not.toContain('scoutingResources')
  })

  it('the head coach asks for coaching support', () => {
    expect(ids(withSettings(lastSeason(start(), 1, 5), { coachingSupportBudget: 0 }))).toContain('coachingSupport')
  })

  it('arrive as news linking to the screen, then cool down', () => {
    let s = withSettings(lastSeason(start(), 1, 5), { scoutingBudget: 0 })
    for (let i = 0; i < 60 && !s.events.news.some((n) => n.link); i++) s = offerSuggestions({ ...s, rngState: (s.rngState + i * 7919) >>> 0, yearPlan: s.yearPlan })
    const item = s.events.news.find((n) => n.link)
    expect(item?.link?.route).toBe('team-settings')
    expect(item?.display).toBe('normal')
    expect(ids(s)).not.toContain('scoutingResources')
  })

  it('about one to three a year in play, never interrupting', () => {
    let total = 0
    for (let seed = 1; seed <= 6; seed++) {
      let s = start(seed)
      s = withSettings(s, { scoutingBudget: 0, coachingSupportBudget: 0 })
      s = finishYear(finishYear(s, SUPPORTED), SUPPORTED)
      total += s.events.news.filter((n) => n.id.startsWith('news-suggestion-')).length
      expect(s.decisions.some((d) => String(d.kind).includes('suggest'))).toBe(false)
    }
    expect(total).toBeLessThanOrEqual(6 * 2 * 3)
  })
})

describe('bargaining power', () => {
  it('drops with a reserve clause and drifts up with professionalization', async () => {
    const { applyRuleLeverage, driftBargainingPower } = await import('../labor/conditions')
    const s = start()
    const reserve = { ...s, rules: { ...s.rules, enacted: { ...s.rules.enacted, FREE_AGENCY: 'Reserve' } } }
    const before = s.leagueFinances!.labor.bargainingPower
    expect(applyRuleLeverage(s, reserve).leagueFinances!.labor.bargainingPower).toBe(Math.max(0, before - 10))
    expect(driftBargainingPower(s.leagueFinances!.labor, 1).bargainingPower).toBeGreaterThan(before)
  })
})
