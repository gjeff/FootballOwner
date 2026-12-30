import { BASE, VALUATION } from '@/data/finance'
import type { GameState } from '@/types/game'
import type { AnnualFinancialRecord, Stadium } from '@/types/finance'
import { baseRate, nominal } from './economy'
import { conditionValueFactor, RENTED_VALUE_FLOOR_YEARS } from '@/data/stadium'

/**
 * Value of an owned venue (Stadium & Facilities §6, review: computed, not stored): size, quality
 * and condition, at today's prices. A rented venue is not the franchise's asset.
 */
export function assetValue(s: GameState, stadium: Stadium, year = s.clock.leagueYear): number {
  if (stadium.ownership === 'rented') return 0
  const perSeat = nominal(s, year, BASE.seatAssetValue)
  return Math.round(stadium.capacity * perSeat * (0.5 + stadium.quality / 100) * conditionValueFactor(stadium.condition))
}

/**
 * The floor under a franchise's operating value: its venue if owned; a renting franchise's lease
 * and business are still worth a few years' rent (review decision 4), so a small loss in a rented
 * ground doesn't read as a business worth nothing.
 */
const valueFloor = (s: GameState, stadium: Stadium, year: number) =>
  stadium.ownership === 'rented' ? stadium.annualRent * RENTED_VALUE_FLOOR_YEARS : assetValue(s, stadium, year)

/** What the business earns before stadium loan interest: the loan itself is taken off the franchise's value. */
type Earned = Pick<AnnualFinancialRecord, 'profit' | 'stadiumInterest'>

/** Recent profits, weighted toward the latest year. */
export function expectedEarnings(history: Earned[]): number {
  const recent = history.slice(-3).reverse()
  const weights = [3, 2, 1]
  const wsum = recent.reduce((sum, _, i) => sum + (weights[i] ?? 1), 0)
  return wsum ? recent.reduce((sum, r, i) => sum + (r.profit + (r.stadiumInterest ?? 0)) * (weights[i] ?? 1), 0) / wsum : 0
}

/** Earnings multiple: cheaper money makes a steady business worth more. */
export const valuationMultiple = (s: Pick<GameState, 'economy'>) =>
  Math.min(VALUATION.maxMultiple, Math.max(VALUATION.minMultiple, 1 / (baseRate(s) + VALUATION.riskPremium)))

/** The business itself: earnings power, never less than its assets. */
export function operatingValue(s: GameState, stadium: Stadium, history: Earned[], year = s.clock.leagueYear): number {
  const earnings = expectedEarnings(history) * valuationMultiple(s)
  return Math.round(Math.max(valueFloor(s, stadium, year), earnings))
}

/**
 * What the owner's franchise is worth: the business plus cash, less debt.
 * Netting cash and debt is a deliberate addition to the design doc's model, so piling up
 * debt actually costs value. Stadium loans count the same.
 */
export const franchiseValueOf = (operating: number, cash: number, stadiumDebt = 0) => Math.max(0, Math.round(operating + cash - stadiumDebt))
