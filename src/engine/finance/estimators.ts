import { regularSeasonGames } from '@/data/competition'
import { getCity } from '@/data/cities'
import { BASE, FOUNDING_CAPACITY } from '@/data/finance'
import type { Franchise, GameState } from '@/types/game'
import type { Player } from '@/types/people'
import type {
  AnnualEstimate,
  FacilitiesEstimate,
  FinancialPolicies,
  FranchiseFinances,
  MarketingEstimate,
  TicketEstimate,
} from '@/types/finance'
import { distanceMiles } from '../league/geo'
import { eraOverhead, nominal, spendingFactor, wageFactor } from './economy'
import { exclusivePopulations, footballAudience, groupEntries, levelFor } from '../world/fans'
import { leagueReferenceOverall, overallOf } from '../league/universe/ratings'
import { coachRolesFor } from '../league/universe/roles'
import { ABILITY } from '@/data/talent'
import { attendancePropensity, travelCostIndexFor } from '../technology/transport'
import { activeAgreements } from './media'

// Full-year estimates for one franchise. Several of these are STUBS standing in for
// systems that don't exist yet; each says what will replace it. Keep their signatures:
// projection.ts and the screen only care about the numbers that come out.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// The state argument stays for when games come from the enacted rules (step 7).
export const homeGames = (_s: GameState) => Math.ceil(regularSeasonGames() / 2)
export const awayGames = (_s: GameState) => Math.floor(regularSeasonGames() / 2)

/** 0 -> half the market price, 50 -> market, 100 -> one and a half times market. */
export const priceMultiplier = (ticketPricing: number) => 0.5 + ticketPricing / 100

/**
 * The shared spending curve (facilities, franchise and league marketing). 50 = 1x.
 * Nonlinear: cheap to keep things standard, disproportionately expensive to be lavish.
 * Never zero, because some baseline effort is unavoidable.
 */
export const spendingMultiplier = (spending: number) => 0.4 + 0.6 * (clamp(spending, 0, 100) / 50) ** 1.8
export const facilitiesMultiplier = spendingMultiplier

/**
 * Marketing strength from a 0-100 spending level: 1 at the standard (50) budget, with
 * diminishing returns above it (Popularity §17.5). The budget itself already scales with the
 * economy and the audience, so the slider is the relative effort.
 */
export function marketingStrength(spending: number): number {
  const curve = (m: number) => 1 - Math.exp(-m)
  return curve(spendingMultiplier(spending)) / curve(1)
}

/** Expected yearly change in facility quality at a given spending philosophy. */
export function facilitiesQualityTrend(spending: number): number {
  const x = (clamp(spending, 0, 100) - 50) / 50 // -1..1
  return x >= 0 ? 6 * x ** 1.3 : -5 * (-x) ** 0.8
}

/**
 * Fans who would come to a home game at the market price, with an average stadium, from every
 * group around the city (Demographics §11): the franchise's own casual and die-hard fans,
 * unaffiliated league fans, and football fans who don't follow the league. Each turns up at its
 * Attendance Propensity for the tier it lives in (T&I §4.10), each person once, in their most
 * committed category. Other franchises' fans count as league fans.
 */
export function baseGameDemand(s: GameState, team: Franchise): number {
  const w = s.world
  const p = attendancePropensity(s)
  let demand = 0
  for (const entry of groupEntries(w)) {
    const level = levelFor(w, team, entry)
    if (!level) continue
    const g = entry.group
    const u = p.unaffiliated[level]
    const f = p.franchise[level]
    const casual = team.fans[level].casualFanPct
    const dieHard = team.fans[level].dieHardFanPct
    const share =
      (1 - g.sportsFanPct) * u.nonSports +
      (g.sportsFanPct - g.footballFanPct) * u.sports +
      (g.footballFanPct - g.leagueFanPct) * u.football +
      Math.max(0, g.leagueFanPct - casual - dieHard) * u.league +
      casual * f.casual +
      dieHard * f.dieHard
    demand += g.population * share
  }
  return demand
}

/** A founding franchise's grounds, sized to its expected crowd. */
export const foundingCapacity = (s: GameState, team: Franchise) =>
  Math.max(FOUNDING_CAPACITY.min, Math.round((baseGameDemand(s, team) * FOUNDING_CAPACITY.headroom) / 100) * 100)

/** What people in the home metro will spend, relative to 2000. */
const homeSpending = (s: GameState, cityId: string) => spendingFactor(s, footballAudience(s.world, cityId).metro.strength)

/**
 * STUB for the attendance model the game simulation will provide. Demand comes from the
 * fans around the city (their numbers are the popularity); facilities nudge it; higher
 * prices thin the crowd. The market price follows local spending power.
 */
export function estimateTickets(s: GameState, teamId: string, fin: FranchiseFinances, ticketPricing: number): TicketEstimate {
  const year = s.clock.leagueYear
  const team = s.franchises.find((t) => t.id === teamId)
  const marketPrice = team ? nominal(s, year, BASE.ticketPrice, homeSpending(s, team.cityId)) : 0
  const mult = priceMultiplier(ticketPricing)
  const quality = 0.85 + (0.3 * fin.stadium.quality) / 100
  const demand = team ? baseGameDemand(s, team) * quality : 0
  const attendance = Math.round(Math.min(fin.stadium.capacity, demand * mult ** -BASE.priceElasticity))
  const price = marketPrice * mult
  const games = homeGames(s)
  return { marketPrice, price, attendance, capacity: fin.stadium.capacity, homeGames: games, revenue: Math.round(attendance * price * games) }
}

/**
 * STUB for Player Acquisition's relative valuation: a player as good as the league's own
 * standard = 1. Ratings use a stable scale (Talent Pool §9.5), so value compares a player with
 * his contemporaries, not with an absolute 50.
 */
export function relativePlayerValue(p: Pick<Player, 'ratings'>, reference: number = ABILITY.reference): number {
  return (overallOf(p.ratings) / Math.max(1, reference)) ** 1.5
}

const basePlayerSalary = (s: GameState) => nominal(s, s.clock.leagueYear, BASE.playerSalary, wageFactor(s))

/** What a typical player earns at a standard (50) compensation philosophy. */
export const averagePlayerSalary = (s: GameState) => basePlayerSalary(s) * payPhilosophy(50)
/** Compensation philosophy slider (0-100) as a pay multiplier. */
export const payPhilosophy = (compensation: number) => 0.7 + (0.6 * compensation) / 100

/** STUB for Player Contracts: one player's pay this year at a compensation philosophy. */
export function playerSalary(s: GameState, p: Pick<Player, 'ratings'>, compensation: number): number {
  return basePlayerSalary(s) * relativePlayerValue(p, leagueReferenceOverall(s)) * payPhilosophy(compensation)
}

/**
 * STUB for Player Contracts. Until contracts exist, this is what the franchise would pay its
 * current roster at the given compensation philosophy, so the slider has a visible effect.
 */
export function estimatePayroll(s: GameState, teamId: string, compensation: number) {
  const players = s.players.filter((p) => p.teamId === teamId)
  const base = basePlayerSalary(s)
  const philosophy = payPhilosophy(compensation)
  const reference = leagueReferenceOverall(s)
  const signed = players.reduce((sum, p) => sum + base * relativePlayerValue(p, reference) * philosophy, 0)
  // Nobody fills a vacancy until Free Agency exists, so price empty roster spots as an
  // average player. Otherwise payroll would shrink every year as players retire.
  const slots = Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0)
  const vacancies = Math.max(0, slots - players.length)
  const total = signed + vacancies * base * philosophy
  return { total: Math.round(total), rosterSize: Math.max(slots, players.length) }
}

/**
 * Staff cost (Draft 13 §2). Named HC, OC, DC and GM salaries are individually contracted:
 * STAND-IN at the standard salary until the employee salary design. Coaching Support and
 * Scouting come from the Team Settings budgets (0-100).
 */
export function estimateStaff(s: GameState, teamId: string): number {
  const settings = s.franchises.find((f) => f.id === teamId)?.settings
  const pay = (real: number) => nominal(s, s.clock.leagueYear, real, wageFactor(s))
  const roles = coachRolesFor(s)
  let total = 0
  const overhead = eraOverhead(s.clock.leagueYear)
  if (roles.includes('HC')) total += pay(BASE.headCoachSalary) * overhead
  if (roles.includes('OC')) total += pay(BASE.coordinatorSalary) * overhead
  if (roles.includes('DC')) total += pay(BASE.coordinatorSalary) * overhead
  if (s.league.universe.hasGms) total += pay(BASE.gmSalary) * overhead
  // Linear in the budget, priced like the other staff pay (inflation and prosperity).
  total += pay(BASE.coachingSupportMax * ((settings?.coachingSupportBudget ?? 0) / 100))
  total += pay(BASE.scoutingAtMax) * ((settings?.scoutingBudget ?? 50) / 100) ** 1.3
  return Math.round(total)
}

export function estimateFacilities(s: GameState, fin: FranchiseFinances, spending: number): FacilitiesEstimate {
  const multiplier = facilitiesMultiplier(spending)
  const standard = fin.stadium.capacity * nominal(s, s.clock.leagueYear, BASE.facilitiesPerSeat, eraOverhead(s.clock.leagueYear))
  return { multiplier, annualCost: Math.round(standard * multiplier), qualityTrend: facilitiesQualityTrend(spending) }
}

/**
 * STUB for a real marketing model. A standard budget scales with the metro, its spending power
 * and how much of the metro's football following the franchise already has.
 */
export function estimateMarketing(s: GameState, teamId: string, fin: FranchiseFinances, spending: number): MarketingEstimate {
  const team = s.franchises.find((t) => t.id === teamId)
  const following = 0.8 + 0.4 * (team ? metroFollowing(s, team) : 0)
  const residents = team ? exclusivePopulations(s.world, team.cityId).metro : 0
  const recommended = team ? Math.round(nominal(s, s.clock.leagueYear, BASE.marketingPerResident * residents, homeSpending(s, team.cityId)) * following) : 0
  const multiplier = spendingMultiplier(spending)
  return { recommended, multiplier, annualCost: Math.round(recommended * multiplier), strength: marketingStrength(spending) }
}

/** The franchise's fans as a share of its metro's football fans, 0-1. */
function metroFollowing(s: GameState, team: Franchise): number {
  const football = s.world.cities[team.cityId]?.group.footballFanPct ?? 0
  const own = team.fans.metro.casualFanPct + team.fans.metro.dieHardFanPct
  return football > 0 ? clamp(own / football, 0, 1) : 0
}

/**
 * Travel to away games: average distance to the other franchises, there and back, at this
 * year's Travel Cost Index (T&I §4.3–4.4). Precomputing this once the schedule exists is a
 * later refinement.
 */
export function estimateTravel(s: GameState, teamId: string): number {
  const team = s.franchises.find((t) => t.id === teamId)
  const others = s.franchises.filter((t) => t.id !== teamId)
  if (!team || !others.length) return 0
  const home = getCity(team.cityId)
  const avgMiles = others.reduce((sum, t) => sum + distanceMiles(home, getCity(t.cityId)), 0) / others.length
  const index = travelCostIndexFor(s.technology, s.clock.leagueYear) / 100
  return Math.round(awayGames(s) * avgMiles * 2 * nominal(s, s.clock.leagueYear, BASE.travelPerMile, index))
}

/**
 * Full-year revenue and expenses at the given policies (defaults to the franchise's own).
 * revenue.league here is only the revenue-sharing contribution (negative). The year-end
 * League Distribution is added by projection.ts, because it depends on every franchise.
 */
export function estimateYear(s: GameState, teamId: string, policies?: FinancialPolicies): AnnualEstimate | null {
  const fin = s.finances[teamId]
  if (!fin) return null
  const p = policies ?? fin.policies
  const year = s.clock.leagueYear

  const tickets = estimateTickets(s, teamId, fin, p.ticketPricing)
  const payroll = estimatePayroll(s, teamId, p.playerCompensation)
  const facilities = estimateFacilities(s, fin, p.stadiumFacilities)
  const marketing = estimateMarketing(s, teamId, fin, p.marketing)

  const deals = activeAgreements(fin, year)
  const mediaRevenue = deals.reduce((sum, a) => sum + Math.max(0, a.annualAmount), 0)
  const mediaCosts = deals.reduce((sum, a) => sum + Math.max(0, -a.annualAmount), 0)

  const fans = tickets.attendance * tickets.homeGames
  const team = s.franchises.find((t) => t.id === teamId)
  const otherRevenue = team ? Math.round(fans * nominal(s, year, BASE.otherRevenuePerFan, homeSpending(s, team.cityId))) : 0
  const otherFixed = nominal(s, year, BASE.otherFixed, eraOverhead(year))
  // Revenue sharing applies to operating revenue only, never to league money.
  const sharing = s.leagueFinances?.revenueSharing ?? 0
  const contributions = Math.round((tickets.revenue + mediaRevenue + otherRevenue) * sharing)

  return {
    revenue: {
      tickets: tickets.revenue,
      media: mediaRevenue,
      league: -contributions,
      other: otherRevenue,
    },
    expenses: {
      players: payroll.total,
      staff: estimateStaff(s, teamId),
      facilities: facilities.annualCost,
      other: Math.round(estimateTravel(s, teamId) + otherFixed + mediaCosts + marketing.annualCost),
    },
    tickets,
    facilities,
    marketing,
    contributions,
    rosterSize: payroll.rosterSize,
  }
}
