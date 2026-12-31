import BENCHMARKS from '@/data/benchmarks.json'
import type { GameState } from '@/types/game'
import type { AudienceTotals, FranchiseFanRecord } from '@/types/world'
import { placeOf } from './teamHistory'
import { isExistingLeague } from '../league/defaults'

// How the owner is doing on money and popularity (Jeff, Dec 30): each measure year by year, his
// place among the league's teams, and a percentile against an "average" that can be defended:
// leagues that started in the same year, the same way, run by the game's own AI owners
// (data/benchmarks.json, made by tools/benchmarks). Money is compared in year-2000 dollars, so a
// different run of inflation doesn't count for or against anyone.

export type Scope = 'team' | 'league' | 'sport'
export type Measure = 'value' | 'profit' | 'revenue' | 'fans' | 'share'

export interface ProgressPoint {
  year: number
  value: number
  /** Among the league's teams that year (team measures only). */
  place?: number
  of?: number
  average?: number
  /** The simulated owners' range that year in this game's money: the middle half, and the middle. */
  typical?: { low: number; mid: number; high: number }
  /** 0-100 against the simulated owners; absent past the last year they were played to. */
  percentile?: number
}

/** The shares of simulated owners each stored number stands for. */
export const QUANTILES = [5, 10, 25, 50, 75, 90, 95]

interface Benchmark {
  /** Leagues played, the teams each began with, and the League Years between stored rows. */
  runs: number
  teams: number
  step: number
  /** Rows of values at QUANTILES, one every `step` years from the first. */
  team: Record<string, number[][]>
  league: Record<string, number[][]>
  sport: Record<string, number[][]>
}
const ALL = BENCHMARKS as unknown as Record<string, Benchmark>

/** The simulated leagues this game compares with. */
export const benchmarkFor = (s: Pick<GameState, 'league'>): Benchmark | null => ALL[`${s.league.foundedYear}-${isExistingLeague(s) ? 'existing' : 'new'}`] ?? null
export const benchmarkYears = (b: Benchmark) => ((b.team.value?.length ?? 1) - 1) * b.step + 1

/** One year's quantiles, between stored rows by straight line. */
export function rowAt(rows: number[][] | undefined, t: number, step: number): number[] | null {
  if (!rows?.length || t < 0) return null
  const x = t / step
  const i = Math.floor(x)
  const a = rows[i]
  if (!a) return null
  if (x === i) return a
  const b = rows[i + 1]
  return b ? a.map((v, k) => v + (b[k]! - v) * (x - i)) : null
}

/** Where a value falls among them, 1-99. Past the outermost stored numbers it closes in on the end. */
export function percentileIn(row: number[], value: number): number {
  const n = row.length
  if (value <= row[0]!) {
    const gap = Math.max(1e-9, row[1]! - row[0]!)
    return Math.max(1, Math.round(QUANTILES[0]! - (4 * (row[0]! - value)) / gap))
  }
  if (value >= row[n - 1]!) {
    const gap = Math.max(1e-9, row[n - 1]! - row[n - 2]!)
    return Math.min(99, Math.round(QUANTILES[n - 1]! + (4 * (value - row[n - 1]!)) / gap))
  }
  const i = row.findIndex((v) => v > value) - 1
  const share = (value - row[i]!) / Math.max(1e-9, row[i + 1]! - row[i]!)
  return Math.round(QUANTILES[i]! + share * (QUANTILES[i + 1]! - QUANTILES[i]!))
}

const LEVELS = ['metro', 'market', 'national'] as const
/** Everyone who follows a franchise, wherever he lives. */
export const fansOf = (r: FranchiseFanRecord) => LEVELS.reduce((t, l) => t + r.pops[l] * (r.fans[l].casualFanPct + r.fans[l].dieHardFanPct), 0)
const nationwide = (nations: Record<string, AudienceTotals>, of: keyof AudienceTotals) => Object.values(nations).reduce((t, n) => t + n[of], 0)

const sum = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + v, 0)
const MONEY: Measure[] = ['value', 'profit', 'revenue']

/** Every completed year of one measure, oldest first. Popularity is counted as each League Year opens. */
export function progress(s: GameState, scope: Scope, measure: Measure, teamId = s.userFranchiseId): ProgressPoint[] {
  const b = benchmarkFor(s)
  const price = new Map((s.leagueFinances?.history ?? []).map((r) => [r.year, r.priceLevel]))
  const rows = b?.[scope][measure]
  // A league that started with more or fewer clubs than the simulated ones is worth that much more or less.
  const size = b && scope === 'league' && MONEY.includes(measure) ? (s.leagueFinances?.history[0]?.franchises ?? b.teams) / b.teams : 1

  const finish = (p: ProgressPoint): ProgressPoint => {
    const row = b && rowAt(rows, p.year - s.league.foundedYear, b.step)
    if (!row) return p
    const scale = size * (MONEY.includes(measure) ? (price.get(p.year) ?? 1) : 1)
    const mine = row.map((v) => v * scale)
    return { ...p, typical: { low: mine[2]!, mid: mine[3]!, high: mine[4]! }, percentile: percentileIn(mine, p.value) }
  }

  if (scope === 'team') {
    const byYear = new Map<number, { id: string; value: number }[]>()
    const add = (year: number, id: string, value: number) => byYear.set(year, [...(byYear.get(year) ?? []), { id, value }])
    if (measure === 'fans') for (const r of s.world.history) for (const f of r.franchises) add(r.year, f.franchiseId, fansOf(f))
    else {
      for (const [id, fin] of Object.entries(s.finances)) {
        for (const r of fin.history) add(r.year, id, measure === 'value' ? r.franchiseValue : measure === 'profit' ? r.profit : sum(r.revenue))
      }
    }
    return [...byYear].sort(([a], [z]) => a - z).flatMap(([year, all]) => {
      const mine = all.find((x) => x.id === teamId)
      if (!mine) return []
      const values = all.map((x) => x.value)
      return [finish({ year, value: mine.value, place: placeOf(values, mine.value), of: all.length, average: values.reduce((t, v) => t + v, 0) / values.length })]
    })
  }
  if (measure === 'share') {
    return s.world.history.map((r) => {
      const [part, whole] = scope === 'league' ? (['league', 'football'] as const) : (['football', 'population'] as const)
      return finish({ year: r.year, value: nationwide(r.nations, part) / Math.max(1, nationwide(r.nations, whole)) })
    })
  }
  return (s.leagueFinances?.history ?? []).map((r) =>
    finish({ year: r.year, value: measure === 'value' ? r.combinedValue : measure === 'revenue' ? r.consolidatedRevenue : r.consolidatedRevenue - r.consolidatedExpenses }))
}

export type Verdict = 'great' | 'good' | 'average' | 'behind' | 'poor'
export const verdictOf = (percentile: number): Verdict =>
  percentile >= 85 ? 'great' : percentile >= 60 ? 'good' : percentile > 40 ? 'average' : percentile > 15 ? 'behind' : 'poor'

/** The year he passed the average (or fell behind it) and has stayed there since; null when he always has been. */
export function crossedIn(points: ProgressPoint[]): { year: number; ahead: boolean } | null {
  const known = points.filter((p) => p.percentile !== undefined)
  const last = known.at(-1)
  if (!last) return null
  const ahead = last.percentile! >= 50
  let i = known.length - 1
  while (i > 0 && known[i - 1]!.percentile! >= 50 === ahead) i--
  return i > 0 ? { year: known[i]!.year, ahead } : null
}
