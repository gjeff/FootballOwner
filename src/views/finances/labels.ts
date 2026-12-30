import type { LaborConcern } from '@/engine/labor/relations'
import type { LeagueExpenseCategory, LeagueRevenueCategory } from '@/types/league'
import type { ExpenseCategory, MediaCategory, RevenueCategory } from '@/types/finance'

export const REVENUE_LABELS: Record<RevenueCategory, string> = {
  tickets: 'Tickets',
  media: 'Media',
  league: 'League',
  other: 'Other',
}

export const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  players: 'Players',
  staff: 'Coaching & Scouting',
  facilities: 'Stadium & Facilities',
  other: 'Other',
}

export const CATEGORY_NOTES: Record<RevenueCategory | ExpenseCategory, string> = {
  tickets: 'Regular-season, playoff and championship gates.',
  media: 'Local newspaper, radio, television and other franchise media agreements.',
  league: 'Your share of the league\'s year-end result (surplus or deficit), less any revenue sharing you pay the league. Can be negative.',
  other: 'Merchandise, concessions, sponsorships, investment income and other commercial income. As an expense: travel, marketing, insurance, interest and sundries.',
  players: 'Contractual player compensation.',
  staff: 'Coaching staff, general manager and scouting, from your Team Settings budgets.',
  facilities: 'Upkeep and operation of the stadium and facilities.',
}

export const MEDIA_LABELS: Record<MediaCategory, string> = {
  newspaper: 'Newspaper',
  radio: 'Radio',
  television: 'Television',
  cable: 'Cable',
  internet: 'Internet',
  streaming: 'Streaming',
}

/** Fixed category order -> fixed color. Never reassigned by rank. */
export const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)']

export function band<T>(value: number, labels: [T, T, T, T, T]): T {
  return labels[Math.min(4, Math.floor(value / 20))] as T
}

// ---- League ----


export const LEAGUE_REVENUE_LABELS: Record<LeagueRevenueCategory, string> = {
  media: 'League Media',
  sponsorship: 'Sponsorships',
  contributions: 'Revenue Sharing',
  expansionFees: 'Expansion Fees',
  other: 'Other',
}

export const LEAGUE_EXPENSE_LABELS: Record<LeagueExpenseCategory, string> = {
  marketing: 'Marketing',
  education: 'Football Education',
  officiating: 'Officiating',
  administration: 'Administration',
  pensions: 'Pensions',
  expansionIncentives: 'Expansion Incentives',
  other: 'Other',
}

export const LEAGUE_NOTES: Record<string, string> = {
  media: 'League-wide media agreements.',
  sponsorship: 'National sponsors, generated automatically from popularity and the economy.',
  contributions: 'Revenue sharing paid in by the franchises.',
  expansionFees: 'Paid by new franchises joining the league.',
  marketing: 'The League Marketing Budget.',
  officiating: 'Officials for every game, set by League Rules.',
  administration: 'Running the league office, schedule and records.',
  pensions: 'Set aside for retired players: a percentage of last year\'s pay across the league, set by League Rules.',
  expansionIncentives: 'Paid to attract new owners when the league is a hard sell.',
  other: 'Anything else.',
}

// ---- Labor ----

export const LABOR_CONCERN_LABELS: Record<LaborConcern, string> = {
  payBelowExpectations: 'Player pay is below what players consider a fair share of league revenue.',
  payBehindProfits: "Player pay hasn't kept pace with league profits.",
  salariesBehindMarket: "Individual salaries haven't kept pace with players' market values.",
  playerDissatisfaction: 'Many players are unhappy with their own situations.',
}
