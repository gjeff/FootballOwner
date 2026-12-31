import { VALUATION } from '@/data/finance'
import type { GameState } from '@/types/game'
import type { AnnualFinancialRecord, Stadium } from '@/types/finance'
import { baseRate } from './economy'
import { bookOf } from '../stadium/value'
import { RENTED_VALUE_FLOOR_YEARS } from '@/data/stadium'

/** Value of an owned venue: what it cost, less what its years have used up (stadium/value.ts). A rented one isn't the franchise's. */
export function assetValue(s: GameState, stadium: Stadium, year = s.clock.leagueYear): number {
  return stadium.ownership === 'rented' ? 0 : bookOf(s, stadium, year).value
}

/**
 * The least a business is worth: a renting franchise's lease is still worth a few years' rent
 * (review decision 4), so a small loss in a rented ground doesn't read as worth nothing. An owner
 * has his stadium.
 */
const valueFloor = (stadium: Stadium) => (stadium.ownership === 'rented' ? stadium.annualRent * RENTED_VALUE_FLOOR_YEARS : 0)

/** What the business earns before stadium loan interest and the one-time cost of a move: the loan itself is taken off the franchise's value. */
type Earned = Pick<AnnualFinancialRecord, 'profit' | 'stadiumInterest' | 'oneTime'>

/** Recent profits, weighted toward the latest year. */
export function expectedEarnings(history: Earned[]): number {
  const recent = history.slice(-3).reverse()
  const weights = [3, 2, 1]
  const wsum = recent.reduce((sum, _, i) => sum + (weights[i] ?? 1), 0)
  return wsum ? recent.reduce((sum, r, i) => sum + (r.profit + (r.stadiumInterest ?? 0) - (r.oneTime ?? 0)) * (weights[i] ?? 1), 0) / wsum : 0
}

/** Earnings multiple: cheaper money makes a steady business worth more. */
export const valuationMultiple = (s: Pick<GameState, 'economy'>) =>
  Math.min(VALUATION.maxMultiple, Math.max(VALUATION.minMultiple, 1 / (baseRate(s) + VALUATION.riskPremium)))

/** The business and its stadium: earnings power, plus the stadium when it is owned (Jeff, Dec 30). */
export function operatingValue(s: GameState, stadium: Stadium, history: Earned[], year = s.clock.leagueYear): number {
  const earnings = expectedEarnings(history) * valuationMultiple(s)
  return Math.round(Math.max(valueFloor(stadium), earnings)) + assetValue(s, stadium, year)
}

/**
 * What the owner's franchise is worth: the business plus cash, less debt.
 * Netting cash and debt is a deliberate addition to the design doc's model, so piling up
 * debt actually costs value. Stadium loans count the same.
 */
export const franchiseValueOf = (operating: number, cash: number, stadiumDebt = 0) => Math.max(0, Math.round(operating + cash - stadiumDebt))
