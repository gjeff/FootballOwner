import { TAKEOVER_CONTRACTS } from '@/data/acquisition'
import { LEAGUE_BASE } from '@/data/league'
import { BASE, ERA_OVERHEAD, MARKET, MEDIA_CATEGORIES, POLICY_NORMS, VALUATION } from '@/data/finance'
import { EXPECTED_SHARE, EXPECTED_SHARE_AT_START, MARKET_VALUE } from '@/data/labor'
import { CONSTRUCTION_PER_SEAT, NAMING_RIGHTS, RENT_SHARE } from '@/data/stadium'
import { getEra } from '@/data/eras'
import { ENGINE_VERSION } from '@/data/sim'
import type { GameState } from '@/types/game'
import type { CreditRating, OwnerArchetype } from '@/types/finance'
import { nominal, eraOverhead } from '../finance/economy'
import { estimateMarketing, estimateTickets, estimateTravel, budgetCosts } from '../finance/estimators'
import { respondToLeagueMedia } from '../finance/league/edit'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { teamFullName } from '../league/teamNames'
import { footballCapability } from '../league/universe/ratings'
import { GAME_WEEK_STEPS } from '../phases/hooks'
import { acceptProposal, rejectProposal } from '../rules/proposals'
import { regularSeasonGames } from '../rules/competition'
import { playGameWeek } from '../season/gameWeek'
import type { GameInput, GameResult, TeamTotals } from '../sim/types'
import { keyedRng } from '../staff/staff'
import { namingIncome } from '../stadium/stadium'
import { nextPhase } from '../testSupport'
import { createRng } from '../util/rng'
import { exclusivePopulations } from '../world/fans'
import { leaguePopularity, sportPopularity } from '../world/popularity'

// DEV ONLY: the Financial Simulation (Jeff, Jan 1). Whole leagues run by the game's own AI owners
// for as many years as asked, with the money of every team and the league noted each year, so the
// finances can be tuned against real life and one set of numbers against another. Each league runs
// in its own worker (financeLab.worker.ts), so changed numbers never reach the game itself, and
// nothing is saved.

export interface FinanceLabConfig {
  startYear: number
  leagueType: 'new' | 'existing'
  years: number
  seed: number
  /** Made-up game results instead of the football engine: same crowds and money, several times faster. */
  quickGames: boolean
  /** How often the league says yes to a rule proposal, 0-1. */
  acceptRules: number
  /** Numbers to change, by knob id. */
  changes: Record<string, number>
}

// ---- The numbers that can be tried ----

export interface Knob {
  id: string
  group: string
  label: string
  /** Where it lives, for changing it for good. */
  where: string
  /** What it is now. Multipliers are 1; rules are whatever the start year uses, so null. */
  now: number | null
  note?: string
  set: (v: number) => void
}

type Numbers = Record<string, number>
const value = (group: string, id: string, label: string, where: string, of: object, key: string, note?: string): Knob => ({
  id, group, label, where: `${where}.${key}`, now: (of as Numbers)[key]!, ...(note ? { note } : {}), set: (v) => { (of as Numbers)[key] = v },
})
/** A number that differs by era: every era's is multiplied. */
const scaled = (group: string, id: string, label: string, where: string, anchors: readonly (readonly [number, number])[], note?: string): Knob => {
  const first = anchors.map((a) => a[1])
  return { id, group, label, where: `${where} (every year's number × this)`, now: 1, ...(note ? { note } : {}), set: (v) => anchors.forEach((a, i) => { (a as [number, number])[1] = first[i]! * v }) }
}
const media = (id: string) => MEDIA_CATEGORIES.find((c) => c.id === id)!
const rule = (id: string, label: string, note: string): Knob => ({ id: `rule:${id}`, group: 'Rules', label, where: `rule ${id}`, now: null, note, set: () => {} })

const F = 'data/finance.ts BASE'
const L = 'data/league.ts LEAGUE_BASE'
export const KNOBS: Knob[] = [
  value('Money in', 'ticketPrice', 'Ticket price', F, BASE, 'ticketPrice', '2000 dollars'),
  value('Money in', 'otherRevenuePerFan', 'Concessions per fan', F, BASE, 'otherRevenuePerFan', '2000 dollars, each person at a game'),
  value('Money in', 'sponsorship', 'League sponsorship', L, LEAGUE_BASE, 'sponsorshipPerTeam', 'per team for every 1,000 football fans in the country'),
  value('Money in', 'naming', 'Stadium naming rights', 'data/stadium.ts NAMING_RIGHTS', NAMING_RIGHTS, 'perSeat', 'a year for each seat'),
  value('Money in', 'spending', 'How much richer times raise prices', 'data/finance.ts MARKET', MARKET, 'spendingElasticity', '1 = prices keep up with incomes, 0 = not at all'),
  ...['radio', 'television', 'cable', 'internet', 'streaming'].map((c) =>
    value('League media', `league:${c}`, `League ${media(c).label.toLowerCase()} deal`, `data/finance.ts MEDIA_CATEGORIES ${c}.league`, media(c).league!, 'typicalPerTeam', 'per team for every 1,000 football fans in the country')),
  ...['radio', 'television', 'cable', 'internet', 'streaming'].map((c) =>
    value('Local media', `local:${c}`, `Local ${media(c).label.toLowerCase()} deal`, `data/finance.ts MEDIA_CATEGORIES ${c}`, media(c), 'typicalAmount', 'for every 1,000 football fans nearby')),
  value('Player pay', 'playerSalary', 'Ordinary player\'s pay', F, BASE, 'playerSalary', 'where pay starts before there are contracts to compare with'),
  value('Player pay', 'startingShare', 'Starting contracts follow revenue', 'data/acquisition.ts TAKEOVER_CONTRACTS', TAKEOVER_CONTRACTS, 'revenueShare', 'existing leagues: 0.45 = players start with 45% of revenue, 0 = the fixed pay above'),
  scaled('Player pay', 'expectedShare', 'Share of revenue players expect', 'data/labor.ts EXPECTED_SHARE_AT_START', EXPECTED_SHARE_AT_START, '45% in 1890 to 50% in 2025, at the start of a new league'),
  value('Player pay', 'referenceWeight', 'Weight on league revenue', 'data/labor.ts MARKET_VALUE', MARKET_VALUE, 'referenceWeight', 'in what a player thinks he is worth'),
  value('Player pay', 'comparableWeight', 'Weight on what others are paid', 'data/labor.ts MARKET_VALUE', MARKET_VALUE, 'comparableWeight', 'in what a player thinks he is worth'),
  value('Player pay', 'shareMove', 'Most the expected share can move in a year', 'data/labor.ts EXPECTED_SHARE', EXPECTED_SHARE, 'maxChangePerYear'),
  scaled('Player pay', 'compensationNorm', 'AI owners\' Player Compensation', 'data/finance.ts POLICY_NORMS.playerCompensation', POLICY_NORMS.playerCompensation),
  value('Money out', 'coachingSupportMax', 'Coaching Support at 100', F, BASE, 'coachingSupportMax', '2000 dollars'),
  value('Money out', 'scoutingAtMax', 'Scouting at 100', F, BASE, 'scoutingAtMax', '2000 dollars'),
  value('Money out', 'facilitiesPerSeat', 'Stadium upkeep per seat', F, BASE, 'facilitiesPerSeat', '2000 dollars'),
  value('Money out', 'otherFixed', 'Office and insurance', F, BASE, 'otherFixed', '2000 dollars'),
  value('Money out', 'marketingPerResident', 'Marketing per resident', F, BASE, 'marketingPerResident', '2000 dollars, each person in the home county'),
  value('Money out', 'travelPerMile', 'Travel per mile', F, BASE, 'travelPerMile', '2000 dollars'),
  value('Money out', 'officiating', 'Each official, each game', L, LEAGUE_BASE, 'officiatingPerGame', '2000 dollars'),
  value('Money out', 'administration', 'League office per team', L, LEAGUE_BASE, 'administrationPerTeam', '2000 dollars'),
  value('Money out', 'leagueMarketing', 'League marketing', L, LEAGUE_BASE, 'marketingPerTeam', 'per team for every 1,000 football fans in the country'),
  scaled('Money out', 'overhead', 'Overhead by era', 'data/finance.ts ERA_OVERHEAD', ERA_OVERHEAD, 'staff pay, upkeep, office: half in 1890, full from 1950'),
  scaled('Stadiums and value', 'construction', 'Building cost', 'data/stadium.ts CONSTRUCTION_PER_SEAT', CONSTRUCTION_PER_SEAT),
  scaled('Stadiums and value', 'rent', 'Rent', 'data/stadium.ts RENT_SHARE', RENT_SHARE),
  value('Stadiums and value', 'riskPremium', 'Buyers\' risk premium', 'data/finance.ts VALUATION', VALUATION, 'riskPremium', 'lower = teams are worth more for the same profit'),
  rule('REVENUE_SHARING', 'Revenue sharing %', 'set when the league starts'),
  rule('SALARY_CAP', 'Salary cap %', 'of revenue per team, set when the league starts'),
  rule('SALARY_FLOOR', 'Salary floor %', 'of revenue per team, set when the league starts'),
]

/** Put changed numbers in place. Everything not named goes back to what it was. */
export function applyChanges(changes: Record<string, number>) {
  for (const k of KNOBS) if (k.now !== null) k.set(changes[k.id] ?? k.now)
}

/** What to change in the code to keep the numbers, one a line. */
export const changeList = (changes: Record<string, number>) =>
  KNOBS.filter((k) => changes[k.id] !== undefined && changes[k.id] !== k.now).map((k) => `${k.label}: ${k.now ?? 'start value'} -> ${changes[k.id]} (${k.where})`).join('\n')

// ---- Games without the football ----

/** Points a game for each point of ability between two rosters, the spread of results around it, and a home edge. */
const QUICK = { perPoint: 1.6, spread: 13, home: 3, average: 20 }

/** A believable final score from the two rosters, and nothing else: no plays, statistics or injuries. */
export function quickGame(input: GameInput): GameResult {
  const rng = createRng(input.seed)
  const level = (t: GameInput['home']) => {
    const best = t.players.map((p) => footballCapability(p)).sort((a, b) => b - a).slice(0, 22)
    return best.reduce((x, y) => x + y, 0) / Math.max(1, best.length)
  }
  const margin = (level(input.home) - level(input.away)) * QUICK.perPoint + (input.neutralSite ? 0 : QUICK.home) + rng.normal(0, QUICK.spread)
  const total = Math.max(Math.abs(margin), rng.normal(QUICK.average * 2, 10))
  const score: [number, number] = [Math.max(0, Math.round((total + margin) / 2)), Math.max(0, Math.round((total - margin) / 2))]
  if (score[0] === score[1]) score[margin >= 0 ? 0 : 1]++
  const totals = (points: number): TeamTotals => ({
    points, periodPoints: [], plays: 0, firstDowns: 0, rushAtt: 0, rushYds: 0, passAtt: 0, passComp: 0, passYds: 0, sacksTaken: 0, rushYdsAllowed: 0, passYdsAllowed: 0,
    fumbles: 0, giveaways: 0, takeaways: 0, penalties: 0, penaltyYds: 0, punts: 0, fga: 0, fgm: 0, possessionSeconds: 0, drives: 0, scoringOpportunities: 0,
  })
  return {
    engineVersion: ENGINE_VERSION, gameId: input.gameId, seed: input.seed, homeId: input.home.id, awayId: input.away.id, score, periodScores: [[score[0]], [score[1]]],
    overtimePeriods: 0, winner: score[0] > score[1] ? 0 : 1, decidedByLot: false, plays: [], drives: [], playerStats: {}, starters: [[], []], team: [totals(score[0]), totals(score[1])],
    injuries: [], condition: [],
    enjoyment: {
      scoringPlays: 6, scoringOpportunities: 8, variety: 0.5, explosivePlays: 0, elapsedSeconds: 0, liveSeconds: 0, interruptionSeconds: 0, calledPenalties: 0, badCalls: 0,
      physicality: 0, injuries: 0, seriousInjuries: 0, catastrophic: 0,
      drama: { leadChanges: 0, lateLeadChanges: 0, uncertainty: 1, comeback: 0, winnerPregameWp: 0.5, decisiveMoments: 0 },
    },
    events: [], pregameWp: 0.5, weather: input.weather, attendance: input.attendance, diagnostics: { lateGamePerformance: 1, averagePerformance: 1 },
  }
}

// ---- What is noted each year, in that year's dollars ----

export interface TeamYear {
  id: string
  name: string
  owner: OwnerArchetype | null
  /** People in its home county it doesn't split with another club. */
  people: number
  tickets: number
  media: number
  /** League money, less what it paid into revenue sharing. */
  league: number
  other: number
  naming: number
  investment: number
  players: number
  staff: number
  /** The part of staff that is the Coaching Support and Scouting budgets. */
  budgets: number
  facilities: number
  otherCosts: number
  travel: number
  marketing: number
  office: number
  interest: number
  revenue: number
  costs: number
  profit: number
  cash: number
  debt: number
  value: number
  rating: CreditRating
  attendance: number
  capacity: number
  demand: number
  price: number
  wins: number
}

export interface LeagueYear {
  media: number
  sponsorship: number
  expansion: number
  costs: number
  /** Every team and the league as one business, money passed between them left out. */
  revenue: number
  allCosts: number
  playerShare: number
  expectedShare: number
  averagePay: number
  workerPay: number
  relations: number
  leagueFans: number
  footballFans: number
  inflation: number
  games: number
  failed: number
}

export interface FinanceYear {
  year: number
  /** Price level, 2000 = 1. */
  prices: number
  teams: TeamYear[]
  league: LeagueYear
}

/** What has to be read before the books close: the parts behind the year's totals. */
function parts(s: GameState) {
  const year = s.clock.leagueYear
  return new Map(s.franchises.map((f) => {
    const fin = s.finances[f.id]!
    const tickets = estimateTickets(s, f.id, fin, fin.policies.ticketPricing)
    const b = budgetCosts(s, f.settings?.coachingSupportBudget ?? 0, f.settings?.scoutingBudget ?? 0)
    return [f.id, {
      attendance: tickets.attendance, capacity: tickets.capacity, demand: tickets.demand, price: tickets.price,
      naming: Math.round(namingIncome(fin.stadium, year)), travel: estimateTravel(s, f.id), marketing: estimateMarketing(s, f.id, fin, fin.policies.marketing).annualCost,
      office: Math.round(nominal(s, year, BASE.otherFixed, eraOverhead(year))), budgets: Math.round(b.coachingSupport + b.scouting),
    }]
  }))
}

function noted(s: GameState, year: number, before: ReturnType<typeof parts>, games: number): FinanceYear | null {
  const lf = s.leagueFinances
  const r = lf?.history.find((x) => x.year === year)
  if (!lf || !r) return null
  const teams = s.franchises.flatMap((f): TeamYear[] => {
    const fin = s.finances[f.id]
    const x = fin?.history.find((h) => h.year === year)
    const p = before.get(f.id)
    if (!fin || !x || !p) return []
    const revenue = x.revenue.tickets + x.revenue.media + x.revenue.league + x.revenue.other
    const costs = x.expenses.players + x.expenses.staff + x.expenses.facilities + x.expenses.other
    return [{
      id: f.id, name: teamFullName(f), owner: fin.owner, people: Math.round(exclusivePopulations(s.world, f.cityId).metro), ...p,
      ...x.revenue, investment: x.investmentIncome ?? 0, players: x.expenses.players, staff: x.expenses.staff, facilities: x.expenses.facilities, otherCosts: x.expenses.other,
      interest: x.interestExpense, revenue, costs, profit: x.profit, cash: x.endingCash, debt: Math.max(0, -x.endingCash) + (x.stadiumDebt ?? 0), value: x.franchiseValue, rating: x.creditRating,
      wins: f.seasons.find((y) => y.year === year)?.wins ?? 0,
    }]
  })
  const contracts = Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0) * Math.max(1, r.franchises)
  return {
    year, prices: r.priceLevel, teams,
    league: {
      media: r.revenue.media, sponsorship: r.revenue.sponsorship, expansion: r.revenue.expansionFees, costs: Object.values(r.expenses).reduce((t, v) => t + v, 0),
      revenue: r.consolidatedRevenue, allCosts: r.consolidatedExpenses, playerShare: r.playerRevenueShare ?? 0, expectedShare: r.labor.expectedShare,
      averagePay: Math.round(r.playerSalaries / contracts), workerPay: Math.round(s.economy.nationalEarnings), relations: r.labor.relations,
      leagueFans: leaguePopularity(s.world), footballFans: sportPopularity(s.world), inflation: s.economy.actual.inflation, games, failed: lf.failures.length,
    },
  }
}

// ---- Playing a league ----

/** Plays one league, giving each year's money as it ends. Call it where changed numbers can't reach anything else. */
export function* runFinanceLab(cfg: FinanceLabConfig): Generator<FinanceYear> {
  const step = GAME_WEEK_STEPS.indexOf(playGameWeek as (typeof GAME_WEEK_STEPS)[number])
  applyChanges(cfg.changes)
  if (cfg.quickGames) GAME_WEEK_STEPS[step] = (s) => playGameWeek(s, quickGame)
  try {
    const era = getEra(cfg.startYear)
    let s = createNewGame({
      startYear: era.year, cityId: era.takeover?.slots[0] ?? era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'Test League', teamCount: era.teams.default,
      leagueType: cfg.leagueType, options: buildOptions('normal', era),
    }, cfg.seed, { noOwner: true })
    const rules = Object.fromEntries(Object.entries(cfg.changes).filter(([k]) => k.startsWith('rule:')).map(([k, v]) => [k.slice(5), v]))
    if (Object.keys(rules).length) s = { ...s, rules: { ...s.rules, enacted: { ...s.rules.enacted, ...rules } } }
    for (let n = 0; n < cfg.years && !s.gameOver; n++) {
      const year = s.clock.leagueYear
      let before: ReturnType<typeof parts> | null = null
      while (s.clock.leagueYear === year && !s.gameOver) {
        for (const p of s.rules.proposals) s = keyedRng(`${cfg.seed}:${p.id}`).next() < cfg.acceptRules ? acceptProposal(s, p.id) : rejectProposal(s, p.id)
        for (const o of s.leagueFinances?.media.opportunities ?? []) {
          const exclusive = keyedRng(`${cfg.seed}:${o.id}`).next() < 0.5
          s = respondToLeagueMedia(s, o.id, (o.proposals.find((p) => p.exclusive === exclusive) ?? o.proposals[0]!).id)
        }
        if (s.clock.phase === 'EndOfLeagueYear') before = parts(s)
        s = nextPhase(s)
      }
      const y = before && noted(s, year, before, regularSeasonGames(s))
      if (y) yield y
    }
  } finally {
    GAME_WEEK_STEPS[step] = playGameWeek as (typeof GAME_WEEK_STEPS)[number]
    applyChanges({})
  }
}
