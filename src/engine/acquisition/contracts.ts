import { CONTRACT, MAX_CONTRACT_YEARS, OFFSEASON_ROSTER_FACTOR } from '@/data/acquisition'
import type { AcquisitionState, ReleaseObligation } from '@/types/acquisition'
import type { GameState, Phase } from '@/types/game'
import type { Contract, GuaranteeLevel, Player, PlayerMove, Position } from '@/types/people'
import { weeksIn } from '../calendar/plan'
import { isAvailable, today } from '../league/availability'
import { scaleTemplate } from '../league/universe/rosterTemplate'
import { numberRule, optionRule } from '../rules/rules'
import { pruneViewsOf, viewFor } from '../scouting/perception'
import { ageThresholds } from '../talent/thresholds'
import { interpolate } from '../util/interpolate'

// Contracts and roster rules (Player Acquisition §3, §8). Salary is flat for the term; the
// guarantee is the league rule at signing and stays with the contract. Release honors what is
// still owed under that guarantee: nothing (Game-by-Game), the rest of this season (Season
// Guaranteed) or every remaining year (Fully Guaranteed).

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export const emptyAcquisition = (year: number): AcquisitionState => ({
  year,
  round: 0,
  retained: false,
  closed: false,
  used: { freeAgency: 0, cuts: 0 },
  founding: null,
  offers: {},
  passed: [],
  targets: {},
  matchRights: {},
  obligations: [],
  draft: null,
  usedDraft: 0,
  picks: [],
  trades: [],
  tradeOffers: {},
  windows: [],
})

/** The acquisition state for the current League Year: a new year starts fresh, keeping only obligations still owed. */
export function acquisitionFor(s: GameState): AcquisitionState {
  const a = s.acquisition
  if (a && a.year === s.clock.leagueYear) return a
  return {
    ...emptyAcquisition(s.clock.leagueYear),
    obligations: (a?.obligations ?? []).filter((o) => o.year >= s.clock.leagueYear),
    picks: (a?.picks ?? []).filter((p) => p.year >= s.clock.leagueYear),
  }
}

// ---- Roster composition (§8) ----

type Template = Partial<Record<Position, number>>
/** The regular-season positional counts (the league rule). */
export const regularTemplate = (s: GameState): Template => s.league.universe.roster
/** The expanded offseason target: regular roster × OFFSEASON_ROSTER_FACTOR, spread like the template. */
export function offseasonTemplate(s: GameState): Template {
  const roster = regularTemplate(s)
  const total = Object.values(roster).reduce((t, n) => t + (n ?? 0), 0)
  return scaleTemplate(roster, Math.round(total * OFFSEASON_ROSTER_FACTOR))
}
export const positionsOf = (t: Template) => Object.entries(t).filter((e): e is [Position, number] => typeof e[1] === 'number')

const OFFSEASON: Phase[] = ['StartOfLeagueYear', 'FreeAgency', 'Draft', 'OffseasonWorkouts', 'TrainingCamp']
/** Before the preseason the expanded roster is the target; from then on the regular one. */
export const targetTemplate = (s: GameState): Template => (OFFSEASON.includes(s.clock.phase) ? offseasonTemplate(s) : regularTemplate(s))

/** Available players at a position on a franchise (roster limits count only available players, Labor §18.2). */
export const availableAt = (s: GameState, teamId: string, position: Position, at = today(s)) =>
  s.players.filter((p) => p.teamId === teamId && p.position === position && isAvailable(p, at))

// ---- Terms ----

export const coversYear = (c: Contract | null, year: number) => !!c && c.startYear <= year && year <= c.endYear
/** Under contract for this League Year (an expired one waits for Free Agency). */
export const isSigned = (s: GameState, p: Player) => !!p.teamId && coversYear(p.contract, s.clock.leagueYear)

export const guaranteeRule = (s: GameState) => optionRule(s, 'CONTRACT_GUARANTEES', 'Game-by-Game') as GuaranteeLevel

/** MINIMUM_SALARY: a multiple of the year's civilian salary; 0 while the rule is off. */
export function minimumSalary(s: GameState): number {
  const x = s.rules.enacted.MINIMUM_SALARY
  return typeof x === 'number' ? Math.round(x * s.economy.nationalEarnings) : 0
}

/** Median contract salary in force this year. */
export function medianSalary(s: GameState): number {
  // Asked for every offer in a market: worked out once per change to the league's players.
  const known = medians.get(s.players)
  if (known?.year === s.clock.leagueYear) return known.median
  const median = medianOf(s)
  medians.set(s.players, { year: s.clock.leagueYear, median })
  return median
}
const medians = new WeakMap<Player[], { year: number; median: number }>()

function medianOf(s: GameState): number {
  const pay = s.players.filter((p) => isSigned(s, p)).map((p) => p.contract!.salary).sort((a, b) => a - b)
  if (!pay.length) return 0
  const mid = Math.floor(pay.length / 2)
  return pay.length % 2 ? pay[mid]! : (pay[mid - 1]! + pay[mid]!) / 2
}

/** MAXIMUM_PLAYER_SALARY: a multiple of the median salary; Infinity while off (or with nothing to measure). */
export function maximumSalary(s: GameState): number {
  const x = s.rules.enacted.MAXIMUM_PLAYER_SALARY
  const median = medianSalary(s)
  return typeof x === 'number' && median > 0 ? Math.round(x * median) : Infinity
}

export const applySalaryLimits = (s: GameState, salary: number) => Math.round(clamp(salary, minimumSalary(s), maximumSalary(s)))

/**
 * Cap and floor basis (Rules catalog: consolidated revenue / franchise count). STAND-IN: this
 * year's projected consolidated revenue from the Labor salary reference, until prior-year
 * consolidated revenue is kept.
 */
const capBasis = (s: GameState) => (s.leagueFinances?.labor.salaryReference?.projectedRevenue ?? 0) / Math.max(1, s.franchises.length)
/** Hard SALARY_CAP per franchise; Infinity while off. */
export function salaryCap(s: GameState): number {
  const pct = s.rules.enacted.SALARY_CAP
  return typeof pct === 'number' && capBasis(s) > 0 ? Math.round((pct / 100) * capBasis(s)) : Infinity
}
/** SALARY_FLOOR per franchise; 0 while off. A year-end shortfall is charged to Player Salaries. */
export function salaryFloor(s: GameState): number {
  const pct = s.rules.enacted.SALARY_FLOOR
  return typeof pct === 'number' ? Math.round((pct / 100) * capBasis(s)) : 0
}

/** Guaranteed money owed to released players in a League Year. */
export const obligationsFor = (s: GameState, teamId: string, year = s.clock.leagueYear) =>
  acquisitionFor(s).obligations.filter((o) => o.teamId === teamId && o.year === year).reduce((t, o) => t + o.amount, 0)

/** This year's salary commitments: contracts covering the year plus release obligations (the cap basis). */
export function committedPayroll(s: GameState, teamId: string): number {
  const year = s.clock.leagueYear
  let total = obligationsFor(s, teamId, year)
  for (const p of s.players) if (p.teamId === teamId && coversYear(p.contract, year)) total += p.contract!.salary
  return total
}

/** Longest contract offered this League Year (Jeff, Dec 13). */
export const maxContractYears = (s: GameState) => Math.round(interpolate(MAX_CONTRACT_YEARS, s.clock.leagueYear))

/**
 * Contract length (§3): the GM decides from age, perceived value, certainty and Win Now/Future.
 * Never past the age cliff (Jeff, Dec 13): a player at or beyond his Decline Age signs for one
 * year; otherwise the term stops at the Decline Age.
 */
export function contractYears(s: GameState, teamId: string, p: Player, relValue: number, certainty: number): number {
  const age = s.clock.leagueYear - p.birthYear
  const th = ageThresholds(s, p.position)
  const cliff = th.decline + CONTRACT.yearsPastDecline - age
  const most = Math.min(maxContractYears(s), Math.max(1, cliff))
  if (most <= 1) return 1
  const quality = clamp((relValue - CONTRACT.longDealValue) / CONTRACT.longDealSpan, 0, 1) * clamp(certainty / 100, 0, 1)
  const future = ((s.franchises.find((f) => f.id === teamId)?.settings.winNowVsFuture ?? 50) - 50) / 50
  const youth = age < th.peak && future > 0 ? 1 : 0
  return clamp(Math.round(1 + (most - 1) * quality) + youth, 1, most)
}

/** The share of this regular season's pay still to come (1 before it starts, 0 once it's over). */
export function seasonPayLeft(s: GameState): number {
  if (!s.yearPlan) return 1
  const weeks = weeksIn(s.yearPlan, 'RegularSeason').length
  const season = s.season?.year === s.clock.leagueYear ? s.season : null
  if (!weeks || !season) return ['Playoffs', 'Championship', 'EndOfLeagueYear'].includes(s.clock.phase) ? 0 : 1
  return clamp(1 - season.paidWeeks / weeks, 0, 1)
}

/** What releasing him still costs, year by year, under his contract's own guarantee (§3). */
export function releaseCost(s: GameState, p: Player): { year: number; amount: number }[] {
  const c = p.contract
  const year = s.clock.leagueYear
  if (!c || !coversYear(c, year) || c.guarantee === 'Game-by-Game') return []
  const out = [{ year, amount: Math.round(c.salary * seasonPayLeft(s)) }]
  if (c.guarantee === 'Fully Guaranteed') for (let y = year + 1; y <= c.endYear; y++) out.push({ year: y, amount: c.salary })
  return out.filter((o) => o.amount > 0)
}
export const releaseTotal = (s: GameState, p: Player) => releaseCost(s, p).reduce((t, o) => t + o.amount, 0)

/** Release a player: he becomes a free agent; anything his guarantee still owes stays on the books. */
export function releasePlayer(s: GameState, playerId: string): GameState {
  const p = s.players.find((x) => x.id === playerId)
  if (!p?.teamId) return s
  const a = acquisitionFor(s)
  const owed: ReleaseObligation[] = releaseCost(s, p).map((o) => ({ teamId: p.teamId!, playerId, ...o }))
  const players = s.players.map((x) => (x.id === playerId ? { ...x, teamId: null, contract: null, reservedBy: undefined } : x))
  return { ...s, players, acquisition: { ...a, obligations: [...a.obligations, ...owed] } }
}

/** Phases in which a signing counts as a season on a roster (the offseason's do once the season starts). */
const SEASON: Phase[] = ['RegularSeason', 'Playoffs', 'Championship']

/** Add how he just joined `p.teamId` to his record. */
export function withMove(s: GameState, p: Player, move: Pick<PlayerMove, 'how' | 'salary' | 'from'>): Player {
  const { leagueYear: year, phase, gameWeek } = s.clock
  return { ...p, moves: [...(p.moves ?? []), { ...move, teamId: p.teamId!, year, phase, ...(gameWeek === null ? {} : { week: gameWeek }) }] }
}

/** Sign a player to a franchise at firm terms. The coach and GM form their own views of him. */
export function signPlayer(s: GameState, playerId: string, teamId: string, terms: { salary: number; years: number }, how: PlayerMove['how'] = 'signed'): GameState {
  const year = s.clock.leagueYear
  const contract: Contract = { salary: Math.round(terms.salary), startYear: year, endYear: year + Math.max(1, terms.years) - 1, guarantee: guaranteeRule(s) }
  const players = s.players.map((x) => {
    if (x.id !== playerId) return x
    const { reservedBy: _held, ...rest } = x
    const signed: Player = { ...rest, teamId, contract, ...(SEASON.includes(s.clock.phase) ? { lastContractYear: year } : {}) }
    // A renewal, or a holdout coming back, isn't a new arrival.
    return x.teamId === teamId || x.reservedBy === teamId ? signed : withMove(s, signed, { how, salary: contract.salary })
  })
  const signed = players.find((x) => x.id === playerId)!
  const views = { ...s.scouting.views, [teamId]: { ...s.scouting.views[teamId] } }
  views[teamId]![playerId] = viewFor({ ...s, players }, views[teamId]!, teamId, signed, true)
  const next = { ...s, players }
  const a = acquisitionFor(s)
  const { [playerId]: _m, ...matchRights } = a.matchRights
  return { ...next, scouting: { ...s.scouting, views: pruneViewsOf(next, views, playerId) }, acquisition: { ...a, matchRights } }
}

/** Stamp every contracted player with the season (Talent Pool §17.3): done as the regular season opens. */
export function stampSeasonRosters(s: GameState): GameState {
  const year = s.clock.leagueYear
  return { ...s, players: s.players.map((p) => (p.teamId && p.lastContractYear !== year ? { ...p, lastContractYear: year } : p)) }
}

export const FREE_AGENCY_SERVICE = (s: GameState) => numberRule(s, 'FREE_AGENCY_SERVICE_YEARS', 4)
/**
 * What the owner's choices were built on: his Team Settings and Player Compensation. Stamped on
 * each Free Agency and Draft decision so its options can be built again if he changes them before
 * choosing (Jeff, Dec 18), and only then: reopening alone never rerolls a list.
 */
export function ownerSettingsKey(s: GameState): string {
  const f = s.franchises.find((x) => x.id === s.userFranchiseId)
  return JSON.stringify([f?.settings ?? null, s.finances[s.userFranchiseId]?.policies.playerCompensation ?? null])
}
