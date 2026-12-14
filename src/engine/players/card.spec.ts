import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { advance } from '../phases/advance'
import { seasonStatsText } from '../scouting/rosterView'
import { finishYear, nextPhase, resolveDecisions, SUPPORTED } from '../testSupport'
import { cardHeader, cardReports, careerRows, gameLog, latestStatsYear, statGroupsFor, sumLines } from './card'

const start = (seed = 42): GameState =>
  createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, seed)
const toPhase = (s: GameState, phase: GameState['clock']['phase']) => {
  for (let i = 0; i < 20 && s.clock.phase !== phase; i++) s = nextPhase(s, SUPPORTED)
  return s
}

describe('player card and latest season (Jeff, Dec 12)', () => {
  // One run through a year and into the next season's first week, shared by the checks below.
  const first = start()
  const closed = finishYear(first, SUPPORTED)
  const nextRegular = toPhase(closed, 'RegularSeason')
  // The owner settles anything the regular season opened with (e.g. an important preseason cut) first.
  const week1 = advance(resolveDecisions(nextRegular), { kind: 'playWeek' }).state
  const mine = (s: GameState) => s.players.find((p) => p.teamId === s.userFranchiseId && s.stats.players[p.id]?.length)!

  it('shows the most recent season: none in the first year, last year until a regular-season game is played, then this year', () => {
    expect(latestStatsYear(first)).toBeNull()
    expect(seasonStatsText(first, first.players[0]!.id)).toBe('No games played yet.')
    expect(closed.clock.leagueYear).toBe(1891)
    expect(latestStatsYear(closed)).toBe(1890)
    expect(seasonStatsText(closed, mine(closed).id)).toMatch(/^1890: \d+ GP/)
    expect(latestStatsYear(nextRegular)).toBe(1890)
    expect(seasonStatsText(nextRegular, mine(nextRegular).id)).toMatch(/^1890:/)
    expect(latestStatsYear(week1)).toBe(1891)
    expect(seasonStatsText(week1, mine(week1).id)).toMatch(/^1891:/)
  })

  it('lists the career oldest first with the season in progress, and totals it', () => {
    // A returning player who has played this season too (rosters change between years).
    const p = week1.players.find((x) => x.teamId === week1.userFranchiseId && week1.stats.players[x.id]?.length && Object.keys(week1.season!.players[x.id]?.regular ?? {}).length)!
    const rows = careerRows(week1, p.id)
    expect(rows.map((r) => r.year)).toEqual([1890, 1891])
    expect(rows[1]!.inProgress).toBe(true)
    expect(sumLines(rows.map((r) => r.line)).gp).toBe((rows[0]!.line.gp ?? 0) + (rows[1]!.line.gp ?? 0))
  })

  it('logs the latest season game by game: results for played games, opponents for the rest', () => {
    const p = mine(week1)
    const log = gameLog(week1, p)!
    expect(log.year).toBe(1891)
    const regular = week1.season!.games.filter((g) => g.phase === 'RegularSeason' && (g.homeId === p.teamId || g.awayId === p.teamId))
    expect(log.rows.length).toBeGreaterThanOrEqual(regular.length)
    const played = log.rows.filter((r) => r.played)
    expect(played.length).toBeGreaterThan(0)
    for (const r of played) expect(r.result).toMatch(/^[WLT] \d+-\d+/)
    for (const r of log.rows.filter((x) => !x.played)) {
      expect(r.result).toBe('')
      expect(r.opponent).toMatch(/^(@ |vs )?[A-Z]{2,3}$/)
    }
    // At the Start of League Year the log is last season's.
    expect(gameLog(closed, mine(closed))!.year).toBe(1890)
  })

  it('reports from the owner\'s staff without changing the game', () => {
    const p = mine(week1)
    const before = week1.scouting
    const own = cardReports(week1, p)
    expect(own.map((r) => r.who)).toEqual(['coach', 'gm', 'scout'].filter((w) => own.some((r) => r.who === w)))
    expect(own.length).toBeGreaterThanOrEqual(1)
    const free = week1.players.find((x) => !x.teamId)!
    expect(cardReports(week1, free).some((r) => r.who === 'scout')).toBe(true)
    expect(week1.scouting).toBe(before)
    expect(cardHeader(week1, p).team).not.toBe('Free Agent')
    expect(cardHeader(week1, free).team).toBe('Free Agent')
  })

  it('leads with his position\'s stats', () => {
    expect(statGroupsFor({ position: 'QB', secondaryPosition: null }, [{ rushAtt: 3, passAtt: 10 }]).map((g) => g.id)).toEqual(['passing', 'rushing'])
    expect(statGroupsFor({ position: 'K', secondaryPosition: null }, []).map((g) => g.id)).toEqual(['kicking'])
  })
})
