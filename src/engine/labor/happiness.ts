import { HAPPINESS } from '@/data/labor'
import type { GameState } from '@/types/game'
import type { Player } from '@/types/people'
import type { Rng } from '../util/rng'
import { marketContext, salaryRatio, type MarketContext } from './market'

// Individual Player Happiness (Labor Relations §4). Pay against perceived worth dominates.
// Happiness never changes ability; it will drive re-signing, demands and requests later.

const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v))

export type HappinessFactor = keyof typeof HAPPINESS.weights

/**
 * Pay against Perceived Market Value as a 0-100 score. Linear below fair pay; above it,
 * diminishing returns that approach but never reach 100.
 */
export function salaryScore(ratio: number): number {
  const { contentScore, pointsPerRatio, premiumCurve } = HAPPINESS
  if (ratio <= 1) return clamp(contentScore + pointsPerRatio * (ratio - 1))
  return contentScore + (100 - contentScore) * (1 - Math.exp(-premiumCurve * (ratio - 1)))
}

/** Each factor on a 0-100 scale. Those with no system behind them yet are neutral. */
export function happinessFactors(s: GameState, p: Player, ctx: MarketContext): Record<HappinessFactor, number> {
  const neutral = HAPPINESS.neutral
  const team = p.teamId ? s.franchises.find((t) => t.id === p.teamId) : undefined
  const ratio = salaryRatio(s, p, ctx)
  const season = team?.seasons.at(-1)
  const games = season ? season.wins + season.losses + season.ties : 0
  const coach = team ? s.coaches.find((c) => c.teamId === team.id && c.role === 'HC') : undefined
  return {
    salary: ratio === null ? neutral : salaryScore(ratio),
    playingTime: neutral, // STUB: depth charts
    franchisePerformance: season && games ? (100 * (season.wins + season.ties / 2)) / games : neutral,
    coaching: coach?.ratings.motivation ?? neutral,
    facilities: team ? (s.finances[team.id]?.stadium.quality ?? neutral) : neutral,
    contractSecurity: neutral, // STUB: Player Contracts
    safety: neutral, // STUB: Rules & Innovations
  }
}

/** Where his happiness is heading under current conditions. */
export function targetHappiness(s: GameState, p: Player, ctx: MarketContext): number {
  const f = happinessFactors(s, p, ctx)
  let total = 0
  for (const [k, w] of Object.entries(HAPPINESS.weights) as [HappinessFactor, number][]) total += w * f[k]
  return total
}

/**
 * Move every contracted player part of the way to his target, with a little noise.
 * `seed` sets each player straight to his target instead (a new league).
 */
export function updateHappiness(s: GameState, rng: Rng, opts: { seed?: boolean } = {}): Player[] {
  const ctx = marketContext(s)
  return s.players.map((p) => {
    if (!p.teamId) return p
    const target = targetHappiness(s, p, ctx)
    const next = opts.seed ? target : p.happiness + (target - p.happiness) * HAPPINESS.adjustment + (rng.next() * 2 - 1) * HAPPINESS.noise
    return { ...p, happiness: Math.round(clamp(next)) }
  })
}

/** Calculated, never stored. Weighted by players, not an average of franchise averages (§3.3). */
export function averageHappiness(players: Player[], teamId?: string): number {
  const pool = players.filter((p) => (teamId ? p.teamId === teamId : p.teamId !== null))
  return pool.length ? pool.reduce((t, p) => t + p.happiness, 0) / pool.length : HAPPINESS.neutral
}
