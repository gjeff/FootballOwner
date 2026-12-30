import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import type { GameBox, ScheduledGame, SeasonState } from '@/types/season'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { playoffPicture } from './bracketView'
import { postseasonGames, qualify } from './playoffs'

// The playoff picture on the Standings screen (Jeff, Dec 29), on a made-up season.

const era = getEra(2026)
const base = createNewGame({ startYear: 2026, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: 32, options: buildOptions('normal', era) }, 3)
const year = base.clock.leagueYear
const ids = base.franchises.map((f) => f.id)
const box = (h: number, a: number) => ({ score: [h, a] }) as unknown as GameBox

/** Team i beats team i + 16, so wins split the league in half. */
function league(playoffTeams: number, played: boolean, format = 'Playoff Tournament'): GameState {
  const games = ids.slice(0, 16).map((id, i): ScheduledGame => ({ id: `r${i}`, phase: 'RegularSeason', week: 1, date: '2026-09-01', homeId: id, awayId: ids[i + 16]!, neutral: false, elimination: false, played }))
  const standings = Object.fromEntries(played ? ids.map((id, i) => [id, { wins: i < 16 ? 1 : 0, losses: i < 16 ? 0 : 1, ties: 0, pointsFor: i < 16 ? 40 - i : 7, pointsAgainst: i < 16 ? 7 : 40 - (i - 16) }]) : [])
  const season = { year, games, box: played ? Object.fromEntries(games.map((g, i) => [g.id, box(40 - i, 7)])) : {}, standings, champion: null } as unknown as SeasonState
  return { ...base, season, clock: { ...base.clock, phase: 'RegularSeason', gameWeek: 1 }, rules: { ...base.rules, enacted: { ...base.rules.enacted, CHAMPIONSHIP_FORMAT: format, PLAYOFF_TEAMS: playoffTeams } } }
}
/** Play a postseason week, the home side winning. */
function play(s: GameState, phase: 'Playoffs' | 'Championship', week: number): GameState {
  const games = postseasonGames(s, phase, week, '2027-01-01').map((g) => ({ ...g, played: true }))
  const last = phase === 'Championship' ? games[0]!.homeId : null
  return { ...s, season: { ...s.season!, champion: last, games: [...s.season!.games, ...games], box: { ...s.season!.box, ...Object.fromEntries(games.map((g) => [g.id, box(20, 10)])) } } }
}
const freeze = (s: GameState): GameState => ({ ...s, clock: { ...s.clock, phase: 'Playoffs' }, season: { ...s.season!, postseason: qualify(s, s.season!) } })

describe('playoffPicture', () => {
  it('has only seeds before a game is played', () => {
    const p = playoffPicture(league(14, false), year)!
    expect(p.status).toBe('waiting')
    const slots = p.pools.flatMap((x) => x.rounds.flatMap((r) => [...r.byes, ...r.games.flatMap((g) => g.slots)]))
    expect(slots.every((x) => x.teamId === null)).toBe(true)
    expect(p.pools[0]!.rounds[0]!.games.map((g) => g.slots.map((x) => x.label))).toEqual([['Seed 2', 'Seed 7'], ['Seed 3', 'Seed 6'], ['Seed 4', 'Seed 5']])
  })

  it('projects the field during the season, as qualification would decide it today', () => {
    const s = league(14, true)
    const p = playoffPicture(s, year)!
    expect(p.status).toBe('projected')
    expect(p.pools.map((x) => x.seeds.map((y) => y.teamId))).toEqual(qualify(s, s.season!)!.brackets.map((b) => b.seeds))
    const [first, second, last] = p.pools[0]!.rounds
    expect(first!.byes.map((x) => x.seed)).toEqual([1])
    // The top seed is sure of the second round and waits for the worst seed left.
    expect(second!.games[0]!.slots.map((x) => x.teamId ?? x.label)).toEqual([p.pools[0]!.seeds[0]!.teamId, 'Lowest left'])
    expect(last!.games).toHaveLength(1)
    expect(p.pools[0]!.next).toHaveLength(2)
    expect(p.final.slots.every((x) => x.teamId === null)).toBe(true)
  })

  it('follows the real bracket to the champion', () => {
    let s = play(freeze(league(12, true)), 'Playoffs', 1)
    let p = playoffPicture(s, year)!
    expect(p.status).toBe('final')
    expect(p.pools[0]!.rounds[0]!.games.every((g) => g.played && g.slots[0].won && g.slots[0].score === 20)).toBe(true)
    // The next round is known now, before it is played: 1 against 4, 2 against 3.
    expect(p.pools[0]!.rounds[1]!.games.map((g) => g.slots.map((x) => x.seed))).toEqual([[1, 4], [2, 3]])
    s = play(play(s, 'Playoffs', 2), 'Playoffs', 3)
    expect(playoffPicture(s, year)!.final.slots.map((x) => x.seed)).toEqual([1, 1])
    p = playoffPicture(play(s, 'Championship', 1), year)!
    expect(p.final.slots[0].won).toBe(true)
    expect(p.champion).toBe(p.final.slots[0].teamId)
  })

  it('handles a lone championship game, and none at all', () => {
    const p = playoffPicture(league(4, true, 'Championship Game'), year)!
    expect(p.pools).toEqual([])
    expect(p.final.slots.every((x) => x.teamId)).toBe(true)
    expect(playoffPicture(league(4, true, 'No Championship Game'), year)).toBeNull()
  })
})
