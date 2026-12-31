import { describe, expect, it } from 'vitest'
import BENCHMARKS from '@/data/benchmarks.json'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { finishYear, SUPPORTED } from '../testSupport'
import { createNewGame } from '../league/newGame'
import { crossedIn, percentileIn, progress, QUANTILES, rowAt, type ProgressPoint } from './progress'

describe('percentiles', () => {
  const row = [1, 2, 4, 8, 12, 16, 20]
  it('reads a stored quantile back, and stays in order between and past them', () => {
    row.forEach((v, i) => expect(percentileIn(row, v)).toBe(QUANTILES[i]))
    const seen = [-50, 0, 1, 3, 6, 10, 18, 21, 500].map((v) => percentileIn(row, v))
    expect([...seen].sort((a, b) => a - b)).toEqual(seen)
    expect(seen[0]).toBe(1)
    expect(seen.at(-1)).toBe(99)
  })
  it('works between stored years, and stops where they do', () => {
    expect(rowAt([[0, 2], [4, 6]], 1, 2)).toEqual([2, 4])
    expect(rowAt([[0, 2], [4, 6]], 2, 2)).toEqual([4, 6])
    expect(rowAt([[0, 2], [4, 6]], 3, 2)).toBeNull()
    expect(rowAt(undefined, 0, 2)).toBeNull()
  })
  it('finds the year he passed the average for good', () => {
    const at = (...ps: number[]): ProgressPoint[] => ps.map((percentile, i) => ({ year: 1965 + i, value: 1, percentile }))
    expect(crossedIn(at(30, 55, 45, 52, 70))).toEqual({ year: 1968, ahead: true })
    expect(crossedIn(at(60, 70))).toBeNull()
    expect(crossedIn(at(60, 40))).toEqual({ year: 1966, ahead: false })
  })
})

describe('the simulated leagues', () => {
  it('cover every way to start, each row in order', () => {
    for (const key of ['1890-new', '1920-new', '1933-new', '1933-existing', '1966-new', '1966-existing', '1983-new', '1983-existing', '2026-new', '2026-existing']) {
      const b = (BENCHMARKS as unknown as Record<string, { team: Record<string, number[][]>; league: Record<string, number[][]>; sport: Record<string, number[][]> }>)[key]
      expect(b, key).toBeTruthy()
      for (const rows of [...Object.values(b!.team), ...Object.values(b!.league), ...Object.values(b!.sport)]) {
        expect(rows.length).toBeGreaterThan(10)
        for (const row of rows) expect([...row].sort((x, y) => x - y)).toEqual(row)
      }
    }
  })
})

describe('progress', () => {
  it('follows the team, the league and the sport year by year', () => {
    let s = createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 42)
    s = finishYear(finishYear(s, SUPPORTED), SUPPORTED)
    const value = progress(s, 'team', 'value')
    expect(value.map((p) => p.year)).toEqual([1890, 1891])
    expect(value.at(-1)!.value).toBe(s.finances[s.userFranchiseId]!.history.at(-1)!.franchiseValue)
    for (const p of value) {
      expect(p.of).toBe(6)
      expect(p.place).toBeGreaterThanOrEqual(1)
      expect(p.percentile).toBeGreaterThanOrEqual(1)
      expect(p.typical!.low).toBeLessThanOrEqual(p.typical!.high)
    }
    expect(progress(s, 'league', 'value').at(-1)!.value).toBe(s.leagueFinances!.history.at(-1)!.combinedValue)
    const fans = progress(s, 'team', 'fans')
    expect(fans.map((p) => p.year)).toEqual([1890, 1891, 1892])
    expect(fans.at(-1)!.value).toBeGreaterThan(0)
    for (const scope of ['league', 'sport'] as const) for (const p of progress(s, scope, 'share')) expect(p.value).toBeGreaterThanOrEqual(0)
    // A game from a start nobody simulated still shows its own numbers.
    const other = progress({ ...s, league: { ...s.league, foundedYear: 1901 } }, 'team', 'value')
    expect(other.at(-1)!.percentile).toBeUndefined()
    expect(other.at(-1)!.place).toBeDefined()
  }, 120_000)
})
