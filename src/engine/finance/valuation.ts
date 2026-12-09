import { BASE, VALUATION } from '@/data/finance'
import type { GameState } from '@/types/game'
import type { AnnualFinancialRecord, Stadium } from '@/types/finance'
import { baseRate, nominal } from './economy'

/** Replacement value of the stadium and facilities: the floor under franchise value. */
export function assetValue(s: GameState, stadium: Stadium, year = s.clock.leagueYear): number {
  const perSeat = nominal(s, year, BASE.seatAssetValue)
  return Math.round(stadium.capacity * perSeat * (0.5 + stadium.quality / 100))
}

/** Recent profits, weighted toward the latest year. */
export function expectedEarnings(history: Pick<AnnualFinancialRecord, 'profit'>[]): number {
  const recent = history.slice(-3).reverse()
  const weights = [3, 2, 1]
  const wsum = recent.reduce((sum, _, i) => sum + (weights[i] ?? 1), 0)
  return wsum ? recent.reduce((sum, r, i) => sum + r.profit * (weights[i] ?? 1), 0) / wsum : 0
}

/** Earnings multiple: cheaper money makes a steady business worth more. */
export const valuationMultiple = (s: Pick<GameState, 'economy'>) =>
  Math.min(VALUATION.maxMultiple, Math.max(VALUATION.minMultiple, 1 / (baseRate(s) + VALUATION.riskPremium)))

/** The business itself: earnings power, never less than its assets. */
export function operatingValue(s: GameState, stadium: Stadium, history: Pick<AnnualFinancialRecord, 'profit'>[], year = s.clock.leagueYear): number {
  const earnings = expectedEarnings(history) * valuationMultiple(s)
  return Math.round(Math.max(assetValue(s, stadium, year), earnings))
}

/**
 * What the owner's franchise is worth: the business plus cash, less debt.
 * Netting cash and debt is a deliberate addition to the design doc's model, so piling up
 * debt actually costs value.
 */
export const franchiseValueOf = (operating: number, cash: number) => Math.max(0, Math.round(operating + cash))
