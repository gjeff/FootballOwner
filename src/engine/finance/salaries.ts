import { ABILITY } from '@/data/talent'
import { BASE } from '@/data/finance'
import type { GameState } from '@/types/game'
import type { Player } from '@/types/people'
import { leagueReferenceOverall, overallOf } from '../league/universe/ratings'
import { nominal, wageFactor } from './economy'

// Player pay. STAND-INS from the first draft for Player Acquisition and Player Contracts: the
// talent pool reads what a career is worth from these, and finance prices payroll with them.

type SalaryView = Pick<GameState, 'clock' | 'economy' | 'players'>

/**
 * A player as good as the league's own standard = 1. Ratings use a stable scale (Talent Pool
 * §9.5), so value compares a player with his contemporaries, not with an absolute 50.
 */
export function relativePlayerValue(p: Pick<Player, 'ratings'>, reference: number = ABILITY.reference): number {
  return (overallOf(p.ratings) / Math.max(1, reference)) ** 1.5
}

/** Compensation philosophy control (0-100) as a pay multiplier. */
export const payPhilosophy = (compensation: number) => 0.7 + (0.6 * compensation) / 100

export const basePlayerSalary = (s: SalaryView) => nominal(s, s.clock.leagueYear, BASE.playerSalary, wageFactor(s))

/** What a typical player earns at a standard (50) compensation philosophy. */
export const averagePlayerSalary = (s: SalaryView) => basePlayerSalary(s) * payPhilosophy(50)

/** One player's pay this year at a compensation philosophy. */
export function playerSalary(s: SalaryView, p: Pick<Player, 'ratings'>, compensation: number): number {
  return basePlayerSalary(s) * relativePlayerValue(p, leagueReferenceOverall(s)) * payPhilosophy(compensation)
}
