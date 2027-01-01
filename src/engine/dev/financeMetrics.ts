import type { FinanceYear, TeamYear } from './financeLab'
import type { RealKey } from './financeReal'

// DEV ONLY: what the Financial Simulation can show, and how leagues are averaged.

export type Unit = 'money' | 'percent' | 'count' | 'times' | 'score'
export interface FinanceMetric {
  id: string
  group: 'Money in, per team' | 'Money out, per team' | 'What is left, per team' | 'Players' | 'Crowds' | 'League'
  label: string
  unit: Unit
  /** One team's number; the league's is the teams' average. */
  team?: (t: TeamYear) => number
  /** The league's number, when it isn't simply the average. */
  league?: (y: FinanceYear) => number
  real?: RealKey
  /** Part of the line above it. */
  part?: boolean
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const total = (y: FinanceYear, of: (t: TeamYear) => number) => y.teams.reduce((a, t) => a + of(t), 0)
const each = (y: FinanceYear, n: number) => n / Math.max(1, y.teams.length)

export const METRICS: FinanceMetric[] = [
  { id: 'revenue', group: 'Money in, per team', label: 'Revenue', unit: 'money', team: (t) => t.revenue, real: 'revenue' },
  { id: 'tickets', group: 'Money in, per team', label: 'Tickets', unit: 'money', team: (t) => t.tickets, part: true },
  { id: 'local', group: 'Money in, per team', label: 'Local media', unit: 'money', team: (t) => t.media, part: true },
  { id: 'league', group: 'Money in, per team', label: 'League money, after sharing', unit: 'money', team: (t) => t.league, part: true },
  { id: 'concessions', group: 'Money in, per team', label: 'Concessions', unit: 'money', team: (t) => t.other - t.naming - t.investment, part: true },
  { id: 'naming', group: 'Money in, per team', label: 'Stadium naming', unit: 'money', team: (t) => t.naming, part: true },
  { id: 'investment', group: 'Money in, per team', label: 'Interest earned on cash', unit: 'money', team: (t) => t.investment, part: true },
  { id: 'leagueMedia', group: 'Money in, per team', label: 'League media deals', unit: 'money', league: (y) => each(y, y.league.media), real: 'media' },
  { id: 'sponsorship', group: 'Money in, per team', label: 'League sponsorship', unit: 'money', league: (y) => each(y, y.league.sponsorship) },

  { id: 'costs', group: 'Money out, per team', label: 'Costs', unit: 'money', team: (t) => t.costs },
  { id: 'payroll', group: 'Money out, per team', label: 'Player pay', unit: 'money', team: (t) => t.players, real: 'payroll', part: true },
  { id: 'named', group: 'Money out, per team', label: 'GM and coaches', unit: 'money', team: (t) => t.staff - t.budgets, part: true },
  { id: 'budgets', group: 'Money out, per team', label: 'Coaching Support and Scouting', unit: 'money', team: (t) => t.budgets, part: true },
  { id: 'facilities', group: 'Money out, per team', label: 'Stadium upkeep and rent', unit: 'money', team: (t) => t.facilities, part: true },
  { id: 'marketing', group: 'Money out, per team', label: 'Marketing', unit: 'money', team: (t) => t.marketing, part: true },
  { id: 'travel', group: 'Money out, per team', label: 'Travel', unit: 'money', team: (t) => t.travel, part: true },
  { id: 'office', group: 'Money out, per team', label: 'Office and insurance', unit: 'money', team: (t) => t.office, part: true },
  { id: 'interest', group: 'Money out, per team', label: 'Interest paid', unit: 'money', team: (t) => t.interest, part: true },
  { id: 'leagueCosts', group: 'Money out, per team', label: 'League office costs', unit: 'money', league: (y) => each(y, y.league.costs) },

  { id: 'profit', group: 'What is left, per team', label: 'Profit', unit: 'money', team: (t) => t.profit },
  { id: 'margin', group: 'What is left, per team', label: 'Profit as a share of revenue', unit: 'percent', team: (t) => (t.revenue > 0 ? Math.max(-2, t.profit / t.revenue) : 0), league: (y) => total(y, (t) => t.profit) / Math.max(1, total(y, (t) => t.revenue)), real: 'margin' },
  { id: 'losing', group: 'What is left, per team', label: 'Teams losing money', unit: 'percent', league: (y) => mean(y.teams.map((t) => (t.profit < 0 ? 1 : 0))) },
  { id: 'cash', group: 'What is left, per team', label: 'Cash', unit: 'money', team: (t) => t.cash },
  { id: 'debt', group: 'What is left, per team', label: 'Debt', unit: 'money', team: (t) => t.debt },
  { id: 'value', group: 'What is left, per team', label: 'Franchise value', unit: 'money', team: (t) => t.value, real: 'value' },
  { id: 'spread', group: 'What is left, per team', label: 'Richest team\'s revenue vs the poorest\'s', unit: 'times', league: (y) => { const r = y.teams.map((t) => t.revenue); return Math.max(...r) / Math.max(1, Math.min(...r)) } },

  { id: 'averagePay', group: 'Players', label: 'Average pay', unit: 'money', league: (y) => y.league.averagePay, real: 'averagePay' },
  { id: 'payVsWorkers', group: 'Players', label: 'Pay vs an ordinary worker', unit: 'times', league: (y) => y.league.averagePay / Math.max(1, y.league.workerPay) },
  { id: 'playerShare', group: 'Players', label: 'Share of revenue players get', unit: 'percent', league: (y) => y.league.playerShare, real: 'playerShare' },
  { id: 'expectedShare', group: 'Players', label: 'Share they expect', unit: 'percent', league: (y) => y.league.expectedShare },
  { id: 'relations', group: 'Players', label: 'Labor relations (0-100)', unit: 'score', league: (y) => y.league.relations },

  { id: 'attendance', group: 'Crowds', label: 'Attendance', unit: 'count', team: (t) => t.attendance, real: 'attendance' },
  { id: 'full', group: 'Crowds', label: 'Seats filled', unit: 'percent', team: (t) => t.attendance / Math.max(1, t.capacity) },
  { id: 'wanted', group: 'Crowds', label: 'People wanting in, per seat', unit: 'times', team: (t) => t.demand / Math.max(1, t.capacity) },
  { id: 'price', group: 'Crowds', label: 'Ticket price', unit: 'money', team: (t) => t.price, real: 'price' },

  { id: 'leagueFans', group: 'League', label: 'League fans among football fans', unit: 'percent', league: (y) => y.league.leagueFans },
  { id: 'footballFans', group: 'League', label: 'Football fans among everyone', unit: 'percent', league: (y) => y.league.footballFans },
  { id: 'failed', group: 'League', label: 'Teams going broke that year', unit: 'count', league: (y) => y.league.failed },
]
export const metricOf = (id: string) => METRICS.find((m) => m.id === id) ?? METRICS[0]!

const scaleOf = (m: FinanceMetric, y: FinanceYear, real: boolean) => (real && m.unit === 'money' ? 1 / y.prices : 1)

/** One number for each year over several leagues of the same kind, in that year's dollars or the year 2000's. */
export function seriesOf(leagues: FinanceYear[][], m: FinanceMetric, real: boolean): { year: number; value: number; low?: number; high?: number }[] {
  const years = [...new Set(leagues.flatMap((l) => l.map((y) => y.year)))].sort((a, b) => a - b)
  return years.map((year) => {
    const at = leagues.flatMap((l) => l.filter((y) => y.year === year))
    const value = mean(at.map((y) => (m.league ? m.league(y) : mean(y.teams.map(m.team!))) * scaleOf(m, y, real)))
    if (!m.team) return { year, value }
    const all = at.flatMap((y) => y.teams.map((t) => m.team!(t) * scaleOf(m, y, real))).sort((a, b) => a - b)
    const at2 = (q: number) => all[Math.round(q * (all.length - 1))] ?? value
    return { year, value, low: at2(0.25), high: at2(0.75) }
  })
}
