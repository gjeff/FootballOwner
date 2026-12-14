import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { finishYear, nextPhase, SUPPORTED } from '../testSupport'
import { closeSeason } from './close'
import { standingsGroups, standingsRows, standingsViews } from './standingsView'

// A whole year through the phases with the designed schedule, standings and playoffs
// (Schedule Generation, Standings & Playoffs §10-§17).

const start = (year: number, teams: number, city: string, seed = 3): GameState =>
  createNewGame({ startYear: year, cityId: city, teamLocationName: 'Home', leagueName: 'The League', teamCount: teams, options: buildOptions('normal', getEra(year)) }, seed)

describe('a season under the designed schedule', () => {
  it('1890: built at the end of the New Year, six games each, a champion and final ranks recorded', () => {
    const s = finishYear(start(1890, 6, 'canton-oh'), SUPPORTED)
    const records = s.franchises.map((f) => f.seasons.find((r) => r.year === 1890)!)
    expect(records.every((r) => r.wins + r.losses + r.ties === 6)).toBe(true)
    expect(records.filter((r) => r.champion)).toHaveLength(1)
    expect(records.map((r) => r.rank!.league).sort()).toEqual([1, 2, 3, 4, 5, 6])
    expect(s.league.alignmentHistory?.[1890]).toBeDefined()
    // No Championship Game and no playoffs: the consensus champion; a vote brings the news and the discovery.
    if (s.events.completed.DISPUTED_CHAMPIONSHIP) expect(s.events.completed.CHAMPIONSHIP).toBeDefined()
    // The next year's schedule is built once the New Year processing is done.
    expect(s.clock.phase).toBe('StartOfLeagueYear')
    expect(s.season!.year).toBe(1890)
    const next = nextPhase(s, SUPPORTED)
    expect(next.season!.year).toBe(1891)
    expect(next.lastSeason!.year).toBe(1890)
  }, 300_000)

  it('a title decided by vote is disputed news and makes the Championship Game available', () => {
    let s = start(1890, 6, 'canton-oh', 4)
    while (s.clock.phase !== 'EndOfLeagueYear') s = nextPhase(s, SUPPORTED)
    const [a, b] = s.franchises.map((f) => f.id) as [string, string]
    const line = (pf: number) => ({ ...s.season!.standings[a]!, games: 6, wins: 6, losses: 0, ties: 0, pointsFor: pf, pointsAgainst: 0 })
    const lose = (id: string) => ({ ...s.season!.standings[id]!, games: 6, wins: 0, losses: 6, ties: 0, pointsFor: 0, pointsAgainst: 60 })
    const standings = Object.fromEntries(s.franchises.map((f) => [f.id, lose(f.id)]))
    s = { ...s, season: { ...s.season!, standings: { ...standings, [a]: line(60), [b]: line(61) } } }
    expect(s.events.completed.CHAMPIONSHIP).toBeUndefined()
    const closed = closeSeason(s)
    expect(closed.events.completed.DISPUTED_CHAMPIONSHIP).toBeDefined()
    expect(closed.events.completed.CHAMPIONSHIP).toBeDefined()
    expect(closed.franchises.filter((f) => f.seasons.at(-1)!.champion).map((f) => f.id)[0]).toMatch(new RegExp(`^(${a}|${b})$`))
  }, 300_000)

  it('1966: two conferences, Conference Only, a four-team playoff in separate brackets until the final', () => {
    const s = finishYear(start(1966, 24, 'atlanta-ga'), SUPPORTED)
    const last = s.lastSeason?.year === 1966 ? s.lastSeason : s.season!.year === 1966 ? s.season : null
    const conf = new Map(s.league.alignmentHistory![1966]!.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teamIds.map((id) => [id, c.id] as const))))
    expect(last).not.toBeNull()
    for (const g of last!.games.filter((x) => x.phase === 'RegularSeason')) expect(conf.get(g.homeId)).toBe(conf.get(g.awayId))
    const post = last!.postseason!
    expect(post.brackets).toHaveLength(2)
    expect(post.brackets.every((b) => b.seeds.length === 2)).toBe(true)
    const final = last!.games.find((g) => g.phase === 'Championship')!
    expect(final.neutral).toBe(true)
    expect(conf.get(final.homeId)).not.toBe(conf.get(final.awayId))
    const seeded = s.franchises.filter((f) => f.seasons.at(-1)?.seed)
    expect(seeded).toHaveLength(4)
    expect(standingsViews(s, 1966)).toContain('conference')
    const rows = standingsRows(s, 1966)
    expect(rows.filter((r) => r.marks.includes('x'))).toHaveLength(4)
    expect(standingsGroups(s, rows, 'conference', 1966)).toHaveLength(2)
  }, 600_000)
})
