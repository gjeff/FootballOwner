import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildYearPlan } from '../calendar/plan'
import { seasonShape } from '../calendar/shape'
import { estimateTickets } from '../finance/estimators'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { advance } from '../phases/advance'
import { competitionRules } from '../rules/competition'
import { finishYear, nextPhase, resolveDecisions, SUPPORTED } from '../testSupport'

const start = (seed = 42): GameState =>
  createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, seed)

const toPhase = (s: GameState, phase: GameState['clock']['phase']) => {
  for (let i = 0; i < 20 && s.clock.phase !== phase; i++) s = nextPhase(s, SUPPORTED)
  return s
}

/** Play the year up to (not through) the End of League Year results. */
const playSeason = (s: GameState) => toPhase(s, 'EndOfLeagueYear')

describe('season (Simulation Engine §14)', () => {
  it('schedules every team for its games, balanced home and away, once a week', () => {
    const s = toPhase(start(), 'RegularSeason')
    const games = s.season!.games.filter((g) => g.phase === 'RegularSeason')
    expect(games).toHaveLength(18)
    for (const f of s.franchises) {
      const mine = games.filter((g) => g.homeId === f.id || g.awayId === f.id)
      expect(mine).toHaveLength(6)
      expect(mine.filter((g) => g.homeId === f.id)).toHaveLength(3)
      expect(new Set(mine.map((g) => g.week)).size).toBe(6)
    }
  })

  it('plays the season with the engine: standings, results, stats and the latest week committed', () => {
    const s = playSeason(start())
    const season = s.season!
    expect(season.games.every((g) => g.played)).toBe(true)
    expect(s.results.filter((r) => r.leagueYear === 1890)).toHaveLength(18)
    for (const f of s.franchises) {
      const t = season.standings[f.id]!
      expect(t.wins + t.losses + t.ties).toBe(6)
    }
    const totalFor = Object.values(season.standings).reduce((t, x) => t + x.pointsFor, 0)
    const totalAgainst = Object.values(season.standings).reduce((t, x) => t + x.pointsAgainst, 0)
    expect(totalFor).toBe(totalAgainst)
    expect(season.league.games).toBe(18)
    expect(season.lastWeek!.results.length).toBe(3)
    expect(season.lastWeek!.results[0]!.plays.length).toBeGreaterThan(50)
    expect(Object.keys(season.players).length).toBeGreaterThan(90)
    expect(season.paidWeeks).toBe(6)
    for (const f of s.franchises) expect(season.payroll[f.id]).toBeGreaterThan(0)
  })

  it('turns injuries into unavailability and pays tickets from actual crowds', () => {
    const s = playSeason(start())
    const injured = s.players.filter((p) => p.unavailability.some((u) => u.type === 'INJURY'))
    expect(injured.length).toBeGreaterThan(0)
    for (const p of injured) for (const u of p.unavailability.filter((x) => x.type === 'INJURY')) expect(u.expirationDate! > u.startDate).toBe(true)
    const id = s.userFranchiseId
    const fin = s.finances[id]!
    const t = estimateTickets(s, id, fin, fin.policies.ticketPricing)
    const actual = s.season!.games.filter((g) => g.homeId === id && !g.neutral).reduce((sum, g) => sum + s.season!.box[g.id]!.attendance * s.season!.box[g.id]!.price, 0)
    expect(t.revenue).toBe(Math.round(actual))
  })

  it('closes the year into records and history, then drops last season’s detail once the next season begins', () => {
    let s = finishYear(start(), SUPPORTED)
    expect(s.franchises.every((f) => f.seasons.at(-1)!.year === 1890 && f.seasons.at(-1)!.totals)).toBe(true)
    expect(s.champions.at(-1)!.leagueYear).toBe(1890)
    expect(s.stats.league.at(-1)!.year).toBe(1890)
    expect(Object.keys(s.stats.players).length).toBeGreaterThan(90)
    s = toPhase(s, 'RegularSeason')
    expect(s.lastSeason?.year).toBe(1890)
    expect(s.season!.year).toBe(1891)
    // The owner settles anything the regular season opened with (e.g. an important preseason cut) first.
    s = advance(resolveDecisions(s), { kind: 'playWeek' }).state
    expect(s.lastSeason).toBeNull()
  })

  it('is reproducible from the same save', () => {
    const a = playSeason(start(7))
    const b = playSeason(start(7))
    expect(JSON.stringify(a.results)).toBe(JSON.stringify(b.results))
  })

  it('plays a neutral-site championship game and crowns its winner', () => {
    let s = start(11)
    s = { ...s, rules: { ...s.rules, enacted: { ...s.rules.enacted, CHAMPIONSHIP_FORMAT: 'Championship Game' } } }
    s = { ...s, yearPlan: buildYearPlan(1890, seasonShape(competitionRules(s))) }
    s = finishYear(s, SUPPORTED)
    const final = s.results.find((r) => r.phase === 'Championship' && r.leagueYear === 1890)!
    expect(final.neutral).toBe(true)
    const winner = final.homeScore > final.awayScore ? final.homeId : final.awayId
    expect(s.champions.at(-1)!.franchiseId).toBe(winner)
  })
})
