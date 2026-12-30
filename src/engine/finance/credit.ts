import { RISK_PREMIUM, STADIUM_LOAN } from '@/data/finance'
import { CREDIT_RATINGS, type CreditRating } from '@/types/finance'

export interface CreditInputs {
  cash: number
  /** Value of the business itself, before cash or debt. */
  operatingValue: number
  annualExpenses: number
  /** Still owed on stadium loans, which lenders judge lightly (Jeff, Dec 30). */
  stadiumDebt?: number
  /** Profit / revenue for recent years, most recent first, before stadium loan interest. */
  margins: number[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Placeholder scoring: profitability helps, debt relative to the business hurts, cash cushions. */
export function creditScore({ stadiumDebt = 0, cash, operatingValue, annualExpenses, margins }: CreditInputs): number {
  const weights = [3, 2, 1]
  const used = margins.slice(0, 3)
  const wsum = used.reduce((sum, _, i) => sum + (weights[i] ?? 1), 0)
  const margin = wsum ? used.reduce((sum, m, i) => sum + m * (weights[i] ?? 1), 0) / wsum : 0

  const debt = Math.max(0, -cash)
  let score = 65
  score += clamp(margin * 150, -30, 25)
  score -= clamp((debt / Math.max(operatingValue, 1)) * 60, 0, 70)
  score -= clamp((stadiumDebt / Math.max(operatingValue, 1)) * 60 * STADIUM_LOAN.creditWeight, 0, 70 * STADIUM_LOAN.creditWeight)
  if (cash > 0) score += clamp((cash / Math.max(annualExpenses, 1)) * 10, 0, 15)
  return score
}

const THRESHOLDS: [number, CreditRating][] = [
  [90, 'AAA'], [80, 'AA'], [70, 'A'], [60, 'BBB'], [50, 'BB'], [40, 'B'], [30, 'CCC'], [20, 'CC'], [10, 'C'],
]

export function ratingFor(score: number): CreditRating {
  return THRESHOLDS.find(([min]) => score >= min)?.[1] ?? 'D'
}

export const rateCredit = (inputs: CreditInputs) => ratingFor(creditScore(inputs))

/** Ratings move at most this many steps a year, up or down. */
export const MAX_RATING_STEP = 1

/**
 * Next year's rating: toward what the numbers say, but no more than MAX_RATING_STEP from
 * the current one, so one bad (or good) year can't swing it far. Lower index = better.
 */
export function stepRating(current: CreditRating, target: CreditRating): CreditRating {
  const from = CREDIT_RATINGS.indexOf(current)
  const to = CREDIT_RATINGS.indexOf(target)
  const step = Math.max(-MAX_RATING_STEP, Math.min(MAX_RATING_STEP, to - from))
  return CREDIT_RATINGS[from + step] ?? target
}

export const WORST_RATING: CreditRating = CREDIT_RATINGS[CREDIT_RATINGS.length - 1] ?? 'D'

/** Failure (the player's loss, or an AI franchise folding): a D rating with debt still owed at year end. */
export const isInsolvent = (fin: { creditRating: CreditRating; cash: number }) => fin.creditRating === WORST_RATING && fin.cash < 0

/** Ratings at or below this are shown as a distress warning. */
export const isDistressed = (r: CreditRating) => CREDIT_RATINGS.indexOf(r) >= CREDIT_RATINGS.indexOf('CCC')

export const borrowingRateFor = (base: number, rating: CreditRating) => base + RISK_PREMIUM[rating]
