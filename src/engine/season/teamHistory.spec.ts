import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { legacies } from '../players/legacy'
import { finishYear, SUPPORTED } from '../testSupport'
import { pctOf, placeOf, teamHistory } from './teamHistory'

const played = (() => {
  let made: GameState | null = null
  return () => (made ??= finishYear(finishYear(createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 42), SUPPORTED), SUPPORTED))
})()

describe('team history (Jeff, Dec 30)', () => {
  it('adds up every completed season, and gives each title to one club', () => {
    const s = played()
    const all = s.franchises.map((f) => teamHistory(s, f))
    expect(all.every((h) => h.seasons.length === 2)).toBe(true)
    expect(all.reduce((t, h) => t + h.regular.wins, 0)).toBe(all.reduce((t, h) => t + h.regular.losses, 0))
    expect(all.flatMap((h) => h.championships).sort()).toEqual(s.champions.map((c) => c.leagueYear))
    // One table of six: nothing to hang a division or conference banner for.
    expect(all.flatMap((h) => [...h.divisions, ...h.conferences])).toEqual([])
  })

  it('hangs a banner for a division won, and for reaching the title game from a conference', () => {
    const s = played()
    const ids = s.franchises.map((f) => f.id)
    const year = s.franchises[0]!.seasons[0]!.year
    const div = (id: string, name: string, teamIds: string[]) => ({ id, name, teamIds })
    const t: GameState = {
      ...s,
      league: { ...s.league, alignmentHistory: { ...s.league.alignmentHistory, [year]: { conferences: [
        { id: 'a', name: 'American', divisions: [div('ae', 'East', ids.slice(0, 2)), div('aw', 'West', ids.slice(2, 3))] },
        { id: 'n', name: 'National', divisions: [div('ne', 'East', ids.slice(3, 5)), div('nw', 'West', ids.slice(5))] },
      ] } } },
      franchises: s.franchises.map((f, i) => (i ? f : { ...f, seasons: f.seasons.map((r) => (r.year === year ? { ...r, status: ['y' as const] } : r)) })),
      results: [...s.results, { id: 'x', leagueYear: year, phase: 'Championship', gameWeek: 1, date: `${year}-12-01`, homeId: ids[0]!, awayId: ids[4]!, neutral: true, homeScore: 7, awayScore: 0 }],
    }
    const h = teamHistory(t, t.franchises[0]!)
    expect(h.divisions).toEqual([{ year, name: 'East' }])
    expect(h.conferences).toEqual([{ year, name: 'American' }])
    expect(h.post).toEqual({ wins: 1, losses: 0, ties: 0 })
  })

  it('ranks with ties sharing the better place', () => {
    expect(placeOf([3, 2, 2, 0], 2)).toBe(2)
    expect(placeOf([3, 2, 2, 0], 0)).toBe(4)
    expect(pctOf({ wins: 1, losses: 0, ties: 1 })).toBe(0.75)
  })
})

describe('career greatness (Jeff, Dec 30)', () => {
  it('counts only what a man did for the team asked about, awards included', () => {
    const s = played()
    const all = legacies(s)
    expect(all.length).toBeGreaterThan(20)
    for (let i = 1; i < all.length; i++) expect(all[i - 1]!.score).toBeGreaterThanOrEqual(all[i]!.score)
    const byTeam = s.franchises.flatMap((f) => legacies(s, f.id))
    const sum = new Map<string, number>()
    for (const x of byTeam) sum.set(x.id, (sum.get(x.id) ?? 0) + x.score)
    for (const x of all.slice(0, 20)) expect(sum.get(x.id)).toBeCloseTo(x.score, 5)
  })
})
