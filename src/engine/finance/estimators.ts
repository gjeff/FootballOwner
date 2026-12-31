import { regularSeasonGames } from '@/engine/rules/competition'
import { getCity } from '@/data/cities'
import { BASE, spendingCurve } from '@/data/finance'
import { METRO_SIZE_BARRIER } from '@/data/popularity'
import { SETTLING } from '@/data/relocation'
import { LIGHTS } from '@/data/stadium'
import { namingIncome, upkeepFactor } from '../stadium/stadium'
import type { Franchise, GameState } from '@/types/game'
import type {
  AnnualEstimate,
  FacilitiesEstimate,
  FinancialPolicies,
  FranchiseFinances,
  MarketingEstimate,
  TicketEstimate,
} from '@/types/finance'
import { tripMiles } from '../league/travel'
import { eraOverhead, nominal, spendingFactor, wageFactor } from './economy'
import { areaPull, exclusivePopulations, footballAudience, rivalsNear, groupEntries, levelFor, metroGroup } from '../world/fans'
import { arrivedIn } from '../league/arrival'
import { roomIn } from '../world/room'
import { staffSalary } from '../staff/staff'
import { attendancePropensity, travelCostIndexFor } from '../technology/transport'
import { ATTENDANCE_ECONOMY, ATTENDANCE_IMPORTANCE, CHAMPIONSHIP_GATE_SHARE, IMPORTANCE } from '@/data/season'
import { NORMAL_ECONOMY } from '@/data/economy'
import { interpolate } from '../util/interpolate'
import { ruleAdjustments } from '../rules/effects'
import { activeAgreements } from './media'

// Full-year estimates for one franchise. Several of these are STUBS standing in for
// systems that don't exist yet; each says what will replace it. Keep their signatures:
// projection.ts and the screen only care about the numbers that come out.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// The state argument stays for when games come from the enacted rules (step 7).
export const homeGames = (s: GameState) => Math.ceil(regularSeasonGames(s) / 2)
export const awayGames = (s: GameState) => Math.floor(regularSeasonGames(s) / 2)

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

/** How readily people who don't follow a club yet come to see it: less in a town it has just moved to. */
export function warmth(team: Pick<Franchise, 'moves' | 'joined'>, year: number): number {
  const moved = arrivedIn(team)
  return moved === undefined ? 1 : Math.min(1, SETTLING.start + ((1 - SETTLING.start) * (year - moved)) / SETTLING.years)
}

/**
 * Fans who would come to a home game at the market price, with an average stadium, from every
 * group around the city (Demographics §11): the franchise's own casual and die-hard fans,
 * unaffiliated league fans, and football fans who don't follow the league. Each turns up at its
 * Attendance Propensity for the tier it lives in (T&I §4.10), each person once, in their most
 * committed category, less the barriers of a big metro (METRO_SIZE_BARRIER). Other franchises'
 * fans count as league fans.
 */
export function baseGameDemand(s: GameState, team: Franchise): number {
  const w = s.world
  const p = attendancePropensity(s)
  // A town warms to a club that has just moved in over some years (Jeff, Dec 31); its own fans come regardless.
  const warm = warmth(team, s.clock.leagueYear)
  const newcomer = arrivedIn(team) !== undefined
  const area = newcomer ? areaPull(w, team.cityId, rivalsNear(w, team.cityId, s.franchises, team.id)) : 1
  const room = newcomer ? roomIn(s, team.cityId, team.id).room : 1 // people near other clubs are already spoken for
  let demand = 0
  for (const entry of groupEntries(w)) {
    const level = levelFor(w, team, entry)
    if (!level) continue
    const g = entry.group
    const barrier = level === 'metro' ? (1 + g.population / METRO_SIZE_BARRIER.reference) ** -METRO_SIZE_BARRIER.exponent : 1
    const u = p.unaffiliated[level]
    const f = p.franchise[level]
    const casual = team.fans[level].casualFanPct
    const dieHard = team.fans[level].dieHardFanPct
    const share =
      warm *
        room *
        (level === 'market' ? area : 1) *
        ((1 - g.sportsFanPct) * u.nonSports +
          (g.sportsFanPct - g.footballFanPct) * u.sports +
          (g.footballFanPct - g.leagueFanPct) * u.football +
          Math.max(0, g.leagueFanPct - casual - dieHard) * u.league) +
      casual * f.casual +
      dieHard * f.dieHard
    demand += g.population * share * barrier
  }
  return demand
}

/** What people in the home metro will spend, relative to 2000. */
const homeSpending = (s: GameState, cityId: string) => spendingFactor(s, footballAudience(s.world, cityId).metro.strength)

/** A game's pull on the crowd by its importance (preseason little, playoffs a lot): a multiple of an ordinary game. */
export const importanceDemand = (importance: number) => interpolate(ATTENDANCE_IMPORTANCE, importance, 1)

/**
 * A game's crowd from the demand for an ordinary one. A game that matters less than usual draws
 * a share of the ordinary crowd, sold out or not: fewer of the people who'd come bother. One that
 * matters more brings more people wanting in, which only shows where there are seats to fill.
 * `conditions` (weather) keeps people away before capacity, so a game in demand still sells out.
 */
export function gameCrowd(demand: number, capacity: number, importance: number, conditions = 1): number {
  const f = importanceDemand(importance)
  return f < 1 ? Math.min(capacity, demand * conditions) * f : Math.min(capacity, demand * f * conditions)
}

/** The economy's pull on crowds this year: real growth above or below normal (Overall Economy). */
export const economyDemand = (s: Pick<GameState, 'economy'>) =>
  clamp(1 + ATTENDANCE_ECONOMY.perPoint * (s.economy.actual.growth - NORMAL_ECONOMY.growth.mean), ...ATTENDANCE_ECONOMY.limits)

/**
 * Attendance (T&I §13.2): demand from the fans around the city at their attendance propensity
 * (transportation included), moved by the economy; higher prices thin the crowd; capacity caps
 * it. The stadium itself works through the fans (popularity), not directly on the crowd. Each
 * game then scales `demand` by its importance and weather (gameWeek). The yearly attendance is
 * the regular season's average over its importance, capped game by game.
 */
export function estimateTickets(s: GameState, teamId: string, fin: FranchiseFinances, ticketPricing: number): TicketEstimate {
  const year = s.clock.leagueYear
  const team = s.franchises.find((t) => t.id === teamId)
  const marketPrice = team ? nominal(s, year, BASE.ticketPrice, homeSpending(s, team.cityId)) : 0
  const mult = priceMultiplier(ticketPricing)
  const lit = fin.stadium.lights ? LIGHTS.attendance : 1
  const demand = team ? Math.round(baseGameDemand(s, team) * economyDemand(s) * lit * ruleAdjustments(s).attendance * mult ** -BASE.priceElasticity) : 0
  const crowdAt = (importance: number) => gameCrowd(demand, fin.stadium.capacity, importance)
  const I = IMPORTANCE
  const samples = [0, 0.25, 0.5, 0.75, 1].map((x) => crowdAt(I.regularStart + x * (I.regularEnd - I.regularStart)))
  const attendance = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
  const preseasonCrowd = Math.round(crowdAt(I.preseason))
  const price = marketPrice * mult
  const actual = seasonGate(s, teamId)
  if (!actual) {
    const games = homeGames(s)
    return { marketPrice, price, demand, attendance, capacity: fin.stadium.capacity, homeGames: games, revenue: Math.round(attendance * price * games) }
  }
  // Ticket revenue is the sum of actual game attendance (Jeff, Dec 11): games already played at
  // the price paid on the day, the rest of the schedule at today's estimate, plus a finalist's
  // share of a neutral championship gate (Rules §9).
  const remaining = actual.scheduled - actual.played
  const crowd = actual.attendance + remaining * attendance
  const games = Math.max(1, actual.scheduled)
  return {
    marketPrice, price, demand, attendance: Math.round(crowd / games), capacity: fin.stadium.capacity, homeGames: actual.scheduled,
    revenue: Math.round(
      actual.revenue + remaining * attendance * price + actual.championshipShare + actual.preseasonRevenue + actual.preseasonLeft * preseasonCrowd * price,
    ),
  }
}

/** This season's home games for a franchise: scheduled and played, with actual crowds and gate. Null before a schedule exists. */
function seasonGate(s: GameState, teamId: string) {
  const season = s.season
  if (!season || season.year !== s.clock.leagueYear) return null
  let scheduled = 0
  let played = 0
  let attendance = 0
  let revenue = 0
  let championshipShare = 0
  let preseasonRevenue = 0
  let preseasonLeft = 0
  for (const g of season.games) {
    const box = season.box[g.id]
    if (g.neutral) {
      if (box && (g.homeId === teamId || g.awayId === teamId)) championshipShare += box.attendance * box.price * CHAMPIONSHIP_GATE_SHARE
      continue
    }
    if (g.homeId !== teamId) continue
    // Home preseason games bring in a gate too, with thin crowds (review §13); kept apart from the regular season's averages.
    if (g.phase === 'Preseason') {
      if (box) preseasonRevenue += box.attendance * box.price
      else preseasonLeft++
      continue
    }
    scheduled++
    if (box) {
      played++
      attendance += box.attendance
      revenue += box.attendance * box.price
    }
  }
  return { scheduled, played, attendance, revenue, championshipShare, preseasonRevenue, preseasonLeft }
}

// Player pay lives in ./salaries (one definition); re-exported here for existing callers.
export { averagePlayerSalary, payPhilosophy, playerSalary, relativePlayerValue } from './salaries'
import { averagePlayerSalary, payPhilosophy } from './salaries'
import { coversYear, obligationsFor, salaryFloor } from '../acquisition/contracts'

/**
 * Player salaries for the year (Player Acquisition §3): every contract covering the year, plus
 * guaranteed money owed to released players. Required roster spots not yet signed are priced at
 * the year's average salary times the Player Compensation philosophy, so the slider shows what
 * filling them is likely to cost. A salary floor shortfall is charged here at year end.
 */
export function estimatePayroll(s: GameState, teamId: string, compensation: number) {
  const year = s.clock.leagueYear
  const players = s.players.filter((p) => p.teamId === teamId)
  const signed = players.filter((p) => coversYear(p.contract, year))
  const salaries = signed.reduce((sum, p) => sum + p.contract!.salary, 0)
  const slots = Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0)
  const vacancies = Math.max(0, slots - signed.length)
  const average = s.leagueFinances?.labor.salaryReference?.averageSalary || averagePlayerSalary(s)
  const fullSeason = salaries + vacancies * average * payPhilosophy(compensation)
  const owed = obligationsFor(s, teamId, year)
  const floor = salaryFloor(s)
  // Once the season is under way, pay is what each player earned for the weeks he was on the
  // roster (Jeff, Dec 11), plus the current roster for the weeks still to come.
  const season = s.season
  let total = fullSeason
  if (season && season.year === year && s.yearPlan) {
    const weeks = Math.max(1, s.yearPlan.weeks.filter((w) => w.phase === 'RegularSeason').length)
    const left = Math.max(0, weeks - season.paidWeeks)
    total = (season.payroll[teamId] ?? 0) + (fullSeason * left) / weeks
  }
  total = Math.max(total + owed, floor)
  return { total: Math.round(total), rosterSize: Math.max(slots, players.length) }
}

/**
 * Staff cost (Draft 13 §2; General Management & Coaching §11): the named GM, HC, OC and DC at
 * their own salaries, plus Coaching Support and Scouting from the Team Settings budgets (0-100).
 * Severance is booked when it is paid, not estimated.
 */
export function estimateStaff(s: GameState, teamId: string): number {
  const settings = s.franchises.find((f) => f.id === teamId)?.settings
  let total = 0
  for (const p of [...s.gms, ...s.coaches]) if (p.teamId === teamId) total += staffSalary(s, p)
  // The shared spending curve, priced like the other staff pay (inflation and prosperity).
  const budgets = budgetCosts(s, settings?.coachingSupportBudget ?? 0, settings?.scoutingBudget ?? 0)
  total += budgets.coachingSupport + budgets.scouting
  return Math.round(total)
}

/** Annual cost of the Coaching Support and Scouting budgets at the given settings (shared curve, times wages). */
export function budgetCosts(s: GameState, coachingSupport: number, scouting: number) {
  const pay = (real: number) => nominal(s, s.clock.leagueYear, real, wageFactor(s))
  return {
    coachingSupport: pay(BASE.coachingSupportMax * spendingCurve(coachingSupport)),
    scouting: pay(BASE.scoutingAtMax * spendingCurve(scouting)),
  }
}

/**
 * Stadium & Facilities operating cost (Stadium & Facilities §3, §6): upkeep at the spending
 * philosophy, by size, roof and surface, more for a run-down venue, the tenant's share when
 * rented; plus rent. `qualityTrend` is the yearly condition change the spending gives.
 */
export function estimateFacilities(s: GameState, fin: FranchiseFinances, spending: number): FacilitiesEstimate {
  const multiplier = facilitiesMultiplier(spending)
  const standard = fin.stadium.capacity * nominal(s, s.clock.leagueYear, BASE.facilitiesPerSeat, eraOverhead(s.clock.leagueYear))
  const upkeep = standard * multiplier * upkeepFactor(fin.stadium)
  return { multiplier, annualCost: Math.round(upkeep + fin.stadium.annualRent), qualityTrend: facilitiesQualityTrend(spending) }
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
  const football = metroGroup(s.world, team.cityId)?.footballFanPct ?? 0
  const own = team.fans.metro.casualFanPct + team.fans.metro.dieHardFanPct
  return football > 0 ? clamp(own / football, 0, 1) : 0
}

/**
 * Travel to away games, there and back, at this year's Travel Cost Index (T&I §4.3–4.4). Once
 * the year's schedule exists, its actual away games (Schedule Generation §11); before that, the
 * season's away games at the average distance to the other franchises.
 */
export function estimateTravel(s: GameState, teamId: string): number {
  const team = s.franchises.find((t) => t.id === teamId)
  const others = s.franchises.filter((t) => t.id !== teamId)
  if (!team || !others.length) return 0
  const city = (id: string) => s.franchises.find((f) => f.id === id)?.cityId ?? team.cityId
  const season = s.season?.year === s.clock.leagueYear ? s.season : null
  const miles = season
    ? season.games.filter((g) => g.awayId === teamId && !g.neutral).reduce((sum, g) => sum + tripMiles(s, team.cityId, city(g.homeId)), 0)
    : awayGames(s) * (others.reduce((sum, t) => sum + tripMiles(s, team.cityId, t.cityId), 0) / others.length)
  const index = travelCostIndexFor(s.technology, s.clock.leagueYear) / 100
  return Math.round(miles * 2 * nominal(s, s.clock.leagueYear, BASE.travelPerMile, index))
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
  // Concessions and programs (more under lights), plus any naming-rights deal (Stadium review decision 7).
  const concessions = team ? fans * nominal(s, year, BASE.otherRevenuePerFan, homeSpending(s, team.cityId)) * (fin.stadium.lights ? LIGHTS.otherRevenue : 1) : 0
  const otherRevenue = Math.round(concessions + namingIncome(fin.stadium, year))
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
