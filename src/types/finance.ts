// Franchise Finances. See "Detailed-Franchise Finances" in the design docs.
// Everything stored here is per franchise; projections are derived (engine/finance/projection.ts)
// so they can never drift out of sync with the settings, roster or staff they depend on.

export const REVENUE_CATEGORIES = ['tickets', 'media', 'league', 'other'] as const
export type RevenueCategory = (typeof REVENUE_CATEGORIES)[number]

export const EXPENSE_CATEGORIES = ['players', 'staff', 'facilities', 'other'] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

export type Amounts<K extends string> = Record<K, number>

export interface Ledger {
  revenue: Amounts<RevenueCategory>
  expenses: Amounts<ExpenseCategory>
}

/** Best first. The last one is bankruptcy. */
export const CREDIT_RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'] as const
export type CreditRating = (typeof CREDIT_RATINGS)[number]

/** Persistent 0-100 ownership philosophies. Never dollar amounts. */
/** Franchise financial controls (Draft 13 §2). Contract length is the GM's call, not a control. */
export const POLICY_KEYS = ['ticketPricing', 'playerCompensation', 'stadiumFacilities', 'marketing'] as const
export type PolicyKey = (typeof POLICY_KEYS)[number]
export type FinancialPolicies = Record<PolicyKey, number>

export type RoofType = 'outdoor' | 'enclosed' | 'retractable'
export type PlayingSurface = 'grass' | 'turf'

/** A naming-rights deal: the stadium carries the company's name while it runs. */
export interface NamingRights {
  company: string
  annualAmount: number
  startYear: number
  endYear: number
  /** The name to return to when the deal ends. */
  originalName: string
}

/** The franchise's current venue (Stadium & Facilities §2). Location is the franchise's. */
/** What an owned stadium is worth on paper (engine/stadium/value.ts). */
export interface StadiumBook {
  value: number
  /** Years of useful life left. */
  left: number
  /** Its worth at the end of that life, in year-2000 dollars, so it keeps up with prices. */
  final: number
}

export interface Stadium {
  name: string
  yearBuilt: number
  ownership: 'owned' | 'rented'
  capacity: number
  /** Physical maintenance, 0-100 (§3). Driven by the Stadium & Facilities spending. */
  condition: number
  /** Combined spectator and football facilities against today's standards, 0-100 (§3). */
  quality: number
  roof: RoofType
  surface: PlayingSurface
  lights: boolean
  /** Nominal rent a year, set when the lease starts; 0 when owned. */
  annualRent: number
  naming?: NamingRights | null
  /** Kept from the day it is built or its first year end; worked out from its age until then. */
  book?: StadiumBook
}

/** One list for local and league deals, so league exclusivity can block a local type. Each type is independent. */
export type MediaCategory = 'newspaper' | 'radio' | 'television' | 'cable' | 'internet' | 'streaming'
export type AudienceReach = 'local' | 'regional' | 'national'
export type PopularityBenefit = 'low' | 'moderate' | 'high'

export interface MediaOffer {
  id: string
  organization: string
  /** Per year. Positive is revenue; negative is a cost to the franchise (e.g. a travelling reporter). */
  annualAmount: number
  duration: number
  reach: AudienceReach
  popularity: PopularityBenefit
}

/** A pending decision. Unanswered opportunities lapse when Start of League Year ends. */
export interface MediaOpportunity {
  id: string
  category: MediaCategory
  year: number
  headline: string
  blurb: string
  offers: MediaOffer[]
}

export interface MediaAgreement {
  id: string
  category: MediaCategory
  organization: string
  startYear: number
  duration: number
  annualAmount: number
  reach: AudienceReach
  popularity: PopularityBenefit
}

export interface AnnualFinancialRecord {
  year: number
  beginningCash: number
  endingCash: number
  revenue: Amounts<RevenueCategory>
  expenses: Amounts<ExpenseCategory>
  profit: number
  capitalInvestments: number
  interestExpense: number
  /** Earned on positive year-end cash. Included in revenue.other. */
  investmentIncome: number
  franchiseValue: number
  creditRating: CreditRating
  /** The part of interestExpense paid on stadium loans, and what was still owed on them at year end. Absent without any. */
  stadiumInterest?: number
  stadiumDebt?: number
  /** One-time money from moving the club, inside revenue and expenses (negative: it cost more than it brought). Lenders and buyers look past it. */
  oneTime?: number
}

/**
 * Long-term borrowing for a stadium project (Jeff, Dec 30): its rate is fixed when it is taken out,
 * it is paid back in equal yearly payments, and it barely weighs on the credit rating.
 */
export interface StadiumLoan {
  id: string
  year: number
  /** What was borrowed, and what is still owed. */
  amount: number
  balance: number
  rate: number
  /** Interest and principal together, each year end. */
  payment: number
  /** The last year with a payment. */
  endYear: number
}

/** AI ownership styles. Not every owner is sensible. */
export type OwnerArchetype = 'shrewd' | 'steady' | 'bigSpender' | 'pennyPincher' | 'reckless'

export interface FranchiseFinances {
  /** League year the current-year fields belong to. */
  year: number
  /** Negative means debt. */
  cash: number
  beginningCash: number
  franchiseValue: number
  creditRating: CreditRating
  /** Fixed for the league year once set. */
  borrowingRate: number
  policies: FinancialPolicies
  stadium: Stadium
  /** Full-year expectations, locked when Start of League Year ends. Null until then. */
  expected: Ledger | null
  /** Recognized so far this year. */
  actual: Ledger
  /** Regular-season games whose revenue and expenses have been recognized. */
  gamesProcessed: number
  capitalInvestments: number
  /** A move to another city this year: the one-time money already counted in Other (Jeff, Dec 31). */
  relocation?: { year: number; income: number; cost: number }
  /** Absent in older saves and for a franchise that never borrowed for its stadium. */
  stadiumLoans?: StadiumLoan[]
  /** Year-end processing has run for `year`. */
  closed: boolean
  media: { agreements: MediaAgreement[]; opportunities: MediaOpportunity[] }
  history: AnnualFinancialRecord[]
  /** Null for the player's franchise. */
  owner: OwnerArchetype | null
}

export interface GameOver {
  year: number
  reason: 'bankruptcy'
}

// ---- Derived (never saved) ----

export interface CategoryLine {
  /** Null until expectations are locked. */
  expected: number | null
  actualYtd: number
  forecastRemaining: number
  projected: number
}

export interface TicketEstimate {
  marketPrice: number
  price: number
  /** People who would come to an ordinary game at this price, before capacity. */
  demand: number
  /** Average regular-season crowd: played games as they were, the rest as projected. */
  attendance: number
  capacity: number
  homeGames: number
  revenue: number
}

export interface MarketingEstimate {
  /** What a standard (50) marketing effort costs this year. */
  recommended: number
  multiplier: number
  annualCost: number
  /** Reach against a standard budget: 1 at standard, with diminishing returns above it. */
  strength: number
}

export interface FacilitiesEstimate {
  multiplier: number
  annualCost: number
  /** Expected yearly change in facility quality. */
  qualityTrend: number
}

export interface AnnualEstimate extends Ledger {
  tickets: TicketEstimate
  facilities: FacilitiesEstimate
  marketing: MarketingEstimate
  /** Revenue sharing paid to the league; already netted into revenue.league. */
  contributions: number
  rosterSize: number
}

export interface FinanceProjection {
  revenue: Record<RevenueCategory, CategoryLine>
  expenses: Record<ExpenseCategory, CategoryLine>
  totals: { revenue: number; expenses: number; profit: number; expectedProfit: number | null }
  /** Interest that will be charged at year end if nothing changes. Included in expenses.other. */
  interest: number
  /** What the year's stadium loan payments come to; their interest is in expenses.other too. */
  stadium: { payment: number; interest: number; debtAfter: number }
  /** Investment income that will be earned at year end if nothing changes. Included in revenue.other. */
  investmentIncome: number
  /** Cash with the season so far counted in; the saved balance only moves at year end. */
  cashToDate: number
  projectedCash: number
  projectedRating: CreditRating
  /** This franchise's share of the league's projected year-end result. Included in revenue.league. */
  projectedDistribution: number
  estimate: AnnualEstimate
}
