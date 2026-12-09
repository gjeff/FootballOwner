// League Finances. See "Detailed-League Finances" in the design docs.
// The league is an organization with its own revenue and expenses. It keeps no reserves:
// whatever is left at year end, surplus or deficit, is split among the franchises.

import type { Amounts, CategoryLine, MediaCategory, PopularityBenefit } from './finance'

export const LEAGUE_REVENUE_CATEGORIES = ['media', 'sponsorship', 'contributions', 'expansionFees', 'other'] as const
export type LeagueRevenueCategory = (typeof LEAGUE_REVENUE_CATEGORIES)[number]

// No interest: the league can run negative during the year but carries no rate or rating.
export const LEAGUE_EXPENSE_CATEGORIES = ['marketing', 'education', 'officiating', 'administration', 'expansionIncentives', 'other'] as const
export type LeagueExpenseCategory = (typeof LEAGUE_EXPENSE_CATEGORIES)[number]

export interface LeagueLedger {
  revenue: Amounts<LeagueRevenueCategory>
  expenses: Amounts<LeagueExpenseCategory>
}

export const DISTRIBUTION_METHODS = ['equal', 'revenue', 'value', 'wins', 'inverseRevenue', 'inverseWins'] as const
export type DistributionMethod = (typeof DISTRIBUTION_METHODS)[number]

export interface LeagueMediaProposal {
  id: string
  organization: string
  annualAmount: number
  duration: number
  /** Blocks new local deals of the same type while active. */
  exclusive: boolean
  popularity: PopularityBenefit
}

/** A pending decision for the player. Unanswered proposals lapse when Start of League Year ends. */
export interface LeagueMediaOpportunity {
  id: string
  category: MediaCategory
  year: number
  headline: string
  blurb: string
  proposals: LeagueMediaProposal[]
}

export interface LeagueMediaAgreement {
  id: string
  category: MediaCategory
  organization: string
  startYear: number
  duration: number
  annualAmount: number
  exclusive: boolean
  popularity: PopularityBenefit
}

export interface LeagueAnnualRecord {
  year: number
  revenue: Amounts<LeagueRevenueCategory>
  expenses: Amounts<LeagueExpenseCategory>
  /** Revenue less expenses: what was split among the franchises. */
  net: number
  franchises: number
  combinedValue: number
  averageValue: number
  /** Price level for the year, so later years can show it in their own dollars. */
  priceLevel: number
  playerSalaries: number
  /** Franchise and league football revenue plus franchise investment income; no internal transfers. */
  consolidatedRevenue: number
  /** Franchise and league expenses, franchise interest included; no internal transfers or capital. */
  consolidatedExpenses: number
  /** Actual Compensation Share. Null when there was no revenue to divide by. */
  playerRevenueShare: number | null
  /** Labor values at the end of the year. */
  labor: LaborSnapshot
  revenueSharing: number
  distributionMethod: DistributionMethod
  /** By team id. */
  distributions: Record<string, number>
}

// ---- Player & Labor Relations ----

/** The year's financial salary baseline (Labor Relations §9). Kept so it reproduces after a reload. */
export interface SalaryReference {
  year: number
  projectedRevenue: number
  expectedShare: number
  /** Normal compensated roster spots, not whoever happens to be under contract today. */
  compensatedPlayers: number
  /** Expected League Salary Pool / compensated players. */
  averageSalary: number
}

export interface LaborState {
  /** Current Labor Relations, 0-100. Moves gradually toward the calculated target. */
  relations: number
  /** 0-100 collective leverage. Changed mainly by events and rules. */
  bargainingPower: number
  /** Expected Compensation Share: the fraction of consolidated revenue players consider fair. */
  expectedShare: number
  /** Players can organize collective action (strikes). Set by labor events later. */
  collectiveAction: boolean
  /** League Year whose expectations were last evolved, so a re-run never evolves them twice. */
  evolvedYear: number
  /** League Year whose end-of-season happiness and relations updates were last applied. */
  updatedYear: number
  /** Null until the first Start of League Year sets it. */
  salaryReference: SalaryReference | null
}

export interface LaborSnapshot {
  relations: number
  averageHappiness: number
  bargainingPower: number
  expectedShare: number
  referenceSalary: number
}

export interface LeagueFinances {
  year: number
  /** Negative is league debt. Back to zero after the year-end settlement. */
  cash: number
  /** Full-year expectations, locked when Start of League Year ends. */
  expected: LeagueLedger | null
  actual: LeagueLedger
  gamesProcessed: number
  closed: boolean
  /** 0-100 spending slider. 50 = the recommended budget. */
  marketing: number
  /**
   * Football Education, 0-100 (Rules & Innovations: an inflation-adjusted investment, not a
   * rule). Only its cost is modeled; its effect, lag and decay are open in the design.
   */
  footballEducation: number
  /** Fraction (0-1) of franchise operating revenue paid to the league. Set by League Rules. */
  revenueSharing: number
  distributionMethod: DistributionMethod
  /** Each franchise's fraction of the year-end result. Fixed for the year; totals 1. */
  shares: Record<string, number>
  media: { agreements: LeagueMediaAgreement[]; opportunities: LeagueMediaOpportunity[] }
  labor: LaborState
  /** AI franchises that ended the year at the lowest rating, awaiting the player's decision. */
  failures: string[]
  history: LeagueAnnualRecord[]
}

// ---- Derived (never saved) ----

export interface LeagueProjection {
  revenue: Record<LeagueRevenueCategory, CategoryLine>
  expenses: Record<LeagueExpenseCategory, CategoryLine>
  totals: { revenue: number; expenses: number; net: number }
  /** Projected year-end settlement, by team id. Positive pays the franchise, negative bills it. */
  distributions: Record<string, number>
  /** Full-year revenue-sharing contribution, by team id. */
  contributions: Record<string, number>
  /** strength: reach against a standard budget (1 = standard). Popularity lives in the world's demographics. */
  marketing: { recommended: number; multiplier: number; annualCost: number; strength: number }
  /** annualCost and its share of the league's projected revenue. */
  education: { annualCost: number; revenueShare: number }
  labor: { playerSalaries: number; consolidatedRevenue: number; playerRevenueShare: number | null }
}
