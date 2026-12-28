import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { generateAlignment } from '../league/alignment'
import { createNewGame } from '../league/newGame'
import { advance } from '../phases/advance'
import { finishYear, nextPhase, SUPPORTED } from '../testSupport'
import { defaultStandingsYear, ownerOrderedAlignment, pastPreseason, standingsGroups, standingsRows, standingsViews, standingsYears } from './standingsView'

const start = (seed = 7): GameState =>
  createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, seed)
const toPhase = (s: GameState, phase: GameState['clock']['phase']) => {
  for (let i = 0; i < 20 && s.clock.phase !== phase; i++) s = nextPhase(s, SUPPORTED)
  return s
}

describe('league standings (Jeff, Dec 12)', () => {
  const first = start()
  const closed = finishYear(first, SUPPORTED)
  // 1890s leagues skip the Preseason and have no Draft: Free Agency is the owner's last stop before the Regular Season.
  const preseason = toPhase(closed, 'FreeAgency')
  const regular = toPhase(preseason, 'RegularSeason')
  const week1 = advance(regular, { kind: 'playWeek' }).state

  it('opens on the current year with no games before the first season is complete', () => {
    expect(standingsYears(first)).toEqual([])
    expect(defaultStandingsYear(first)).toBe(1890)
    const rows = standingsRows(first, 1890)
    expect(rows).toHaveLength(6)
    expect(rows.every((r) => r.wins + r.losses + r.ties === 0)).toBe(true)
  })

  it('shows last season until the current one is past the Preseason, then the current one', () => {
    expect(pastPreseason(preseason)).toBe(false)
    expect(defaultStandingsYear(preseason)).toBe(1890)
    expect(standingsYears(preseason)).toEqual([1890])
    expect(pastPreseason(regular)).toBe(true)
    expect(defaultStandingsYear(regular)).toBe(1891)
    expect(standingsYears(week1)).toEqual([1891, 1890])
  })

  it('reads completed years from the season records and the current year from the live standings', () => {
    const past = standingsRows(week1, 1890)
    for (const r of past) {
      const rec = week1.franchises.find((f) => f.id === r.id)!.seasons.find((x) => x.year === 1890)!
      expect([r.wins, r.losses, r.ties, r.pointsFor, r.pointsAgainst]).toEqual([rec.wins, rec.losses, rec.ties, rec.pointsFor, rec.pointsAgainst])
      expect(r.net).toBe(rec.pointsFor - rec.pointsAgainst)
    }
    expect(past.filter((r) => r.champion)).toHaveLength(1)
    const now = standingsRows(week1, 1891)
    for (const r of now) expect(r.wins + r.losses + r.ties).toBe(week1.season!.standings[r.id]!.games)
    expect(now.some((r) => r.wins + r.losses + r.ties > 0)).toBe(true)
  })

  it('orders by Pct (ties half) first, in competitive rank order (§12)', () => {
    for (const rows of [standingsRows(week1, 1890), standingsRows(week1, 1891)]) {
      rows.forEach((r, i) => expect(r.rank.league).toBe(i + 1))
      for (let i = 1; i < rows.length; i++) expect((rows[i - 1]!.pct ?? 0.5) >= (rows[i]!.pct ?? 0.5)).toBe(true)
      for (const r of rows) {
        const g = r.wins + r.losses + r.ties
        if (g) expect(r.pct).toBeCloseTo((r.wins + r.ties / 2) / g)
        else expect(r.pct).toBeNull()
      }
    }
  })

  it('offers only the League view for a single league, and divisions and conferences when aligned', () => {
    expect(standingsViews(first)).toEqual(['league'])
    expect(standingsGroups(first, standingsRows(first, 1890), 'league')).toHaveLength(1)

    const aligned: GameState = { ...first, league: { ...first.league, alignment: generateAlignment(first.franchises, 'Conferences & Divisions') } }
    expect(standingsViews(aligned)).toContain('conference')
    const rows = standingsRows(aligned, 1890)
    const conf = standingsGroups(aligned, rows, 'conference')
    expect(conf.length).toBe(2)
    expect(conf.flatMap((x) => x.rows)).toHaveLength(rows.length)
    const div = standingsGroups(aligned, rows, 'division')
    expect(div.every((d) => d.conference)).toBe(true)
    expect(div.flatMap((x) => x.rows).map((r) => r.id).sort()).toEqual(rows.map((r) => r.id).sort())
  })

  it('puts teams with a record but no place in the current alignment in Other', () => {
    const [gone, ...rest] = week1.franchises
    const s: GameState = {
      ...week1,
      franchises: rest,
      foldedFranchises: [...week1.foldedFranchises, gone!],
      league: { ...week1.league, alignment: { conferences: [{ id: 'c1', name: '', divisions: [{ id: 'c1d1', name: '', teamIds: rest.map((f) => f.id) }] }] } },
    }
    const rows = standingsRows(s, 1890)
    expect(rows).toHaveLength(6)
    const conf = standingsGroups({ ...s, league: { ...s.league, alignment: { conferences: [{ id: 'c1', name: 'East', divisions: [{ id: 'd', name: 'North', teamIds: rest.map((f) => f.id) }] }] } } }, rows, 'division')
    expect(conf.at(-1)).toMatchObject({ id: 'other' })
    expect(conf.at(-1)!.rows.map((r) => r.id)).toEqual([gone!.id])
  })

  it("puts the owner's conference and division first, other conferences' divisions in the same order", () => {
    const ids = first.franchises.map((f) => f.id)
    const me = first.userFranchiseId
    const others = ids.filter((id) => id !== me)
    const conf = (id: string, name: string, divs: [string, string[]][]) => ({ id, name, divisions: divs.map(([n, t], i) => ({ id: `${id}d${i}`, name: n, teamIds: t })) })
    const s: GameState = {
      ...first,
      league: {
        ...first.league,
        alignment: {
          conferences: [
            conf('c1', 'Eastern Conference', [['South', [others[0]!]], ['North', [others[1]!]], ['West', [others[2]!]]]),
            conf('c2', 'Western Conference', [['North', [others[3]!]], ['East', [others[4]!]], ['West', [me]], ['South', []]]),
          ],
        },
      },
    }
    const ordered = ownerOrderedAlignment(s)
    expect(ordered.map((c) => c.name)).toEqual(['Western Conference', 'Eastern Conference'])
    expect(ordered[0]!.divisions.map((d) => d.name)).toEqual(['West', 'East', 'North', 'South'])
    expect(ordered[1]!.divisions.map((d) => d.name)).toEqual(['West', 'North', 'South'])
    const groups = standingsGroups(s, standingsRows(s, 1890), 'division')
    expect(groups[0]!.rows.map((r) => r.id)).toEqual([me])
    expect(standingsGroups(s, standingsRows(s, 1890), 'conference')[0]!.name).toBe('Western Conference')
  })
})
