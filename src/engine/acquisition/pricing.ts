import { ACCEPTANCE, BENCH_SHARE, FOUNDING_MARKET, OFFER_UTILITY, PAYROLL_TARGET, POSITION_IMPACT, SELF_WORTH, VALUATION } from '@/data/acquisition'
import { FIRST_YEARS } from '@/data/expansion'
import type { Franchise, GameState } from '@/types/game'
import type { Player, Position } from '@/types/people'
import type { OrganizationView } from '@/types/scouting'
import { averagePlayerSalary, estimateYear } from '../finance/estimators'
import { projectLeague } from '../finance/league/projection'
import { marketContext, perceivedMarketValue, type MarketContext } from '../labor/market'
import { isAvailable, today } from '../league/availability'
import { isOnePlatoon } from '../league/positions'
import { deciderOf, organizationalValue, perceptionOf, startersFor, viewFor } from '../scouting/perception'
import { gmOf, keyedRng } from '../staff/staff'
import { interpolate } from '../util/interpolate'
import { ageThresholds } from '../talent/thresholds'
import { acquisitionFor, applySalaryLimits, committedPayroll, positionsOf, regularTemplate, salaryCap } from './contracts'

// Prices (Player Acquisition §2-§4). Two sides that never share information:
//  - the player knows his own worth from his ACTUAL attributes (with a modest upward bias) and
//    accepts somewhat less, less still as the market passes him by;
//  - each franchise prices him from its own imperfect Organizational Value, his expected role,
//    the alternatives it sees, its owner's Player Compensation philosophy and its payroll room.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Shared per-run inputs: the market context and the league's average salary. */
export interface Pricing {
  ctx: MarketContext
  /** Average salary this year (the Labor salary reference), never 0. */
  average: number
}

export function pricing(s: GameState): Pricing {
  const ctx = marketContext(s)
  const average = ctx.referenceSalary > 0 ? ctx.referenceSalary : averagePlayerSalary(s)
  return { ctx: { ...ctx, referenceSalary: average }, average }
}

// ---- The player's side ----

/** His fixed self-perception (§3): never rerolled per offer. */
export function selfWorthBias(s: GameState, p: Player): number {
  const S = SELF_WORTH
  const age = s.clock.leagueYear - p.birthYear
  const past = Math.max(0, age - ageThresholds(s, p.position).decline)
  const b = S.mean + keyedRng(p.id, 'self-worth').normal(0, S.sd) + S.perDiscipline * (p.attributes.discipline - 50) + S.perCharacter * (p.character - 55) + S.perYearPastDecline * past
  return clamp(b, S.min, S.max)
}

/** What he believes he deserves: Labor's Perceived Market Value × his self-perception. */
export const selfWorth = (s: GameState, pr: Pricing, p: Player) => perceivedMarketValue(s, p, pr.ctx) * selfWorthBias(s, p)

/**
 * The least he accepts (§3, §5): a share of his self-worth set by Bargaining Power, lower after
 * each market round that passes him by, and lower to stay where he's happy.
 */
export function acceptableSalary(s: GameState, pr: Pricing, p: Player, opts: { rounds?: number; staying?: boolean } = {}): number {
  const A = ACCEPTANCE
  const bp = s.leagueFinances?.labor.bargainingPower ?? 50
  let share = A.base + (A.bargaining * bp) / 100 - A.declinePerRound * (opts.rounds ?? 0)
  if (opts.staying) share -= A.loyalty * clamp((p.happiness - 50) / 50, -1, 1) + Math.min(A.loyalty, A.loyaltyPerSeason * p.seasons)
  return applySalaryLimits(s, selfWorth(s, pr, p) * Math.max(A.floor, share))
}

/** Seasons since a club joined by expansion, 0 in its first year; Infinity for every other club. */
const clubAge = (s: GameState, f: Franchise) => (f.joined ? s.clock.leagueYear - f.joined.year : Infinity)

/** How he weighs an offer beyond salary: playing time, winning, staying home (§3). */
export function offerAppeal(s: GameState, p: Player, teamId: string, starter: boolean): number {
  const U = OFFER_UTILITY
  const last = s.franchises.find((f) => f.id === teamId)?.seasons.at(-1)
  const games = last ? last.wins + last.losses + last.ties : 0
  const win = games ? (last!.wins + last!.ties / 2) / games : 0.5
  const home = p.teamId === teamId || p.reservedBy === teamId ? U.home * clamp((p.happiness - 50) / 50, 0, 1) : 0
  const team = s.franchises.find((f) => f.id === teamId)
  const fresh = team && home === 0 ? (FIRST_YEARS.appeal[clubAge(s, team)] ?? 0) : 0
  return 1 + fresh + (starter ? U.starter : 0) + U.winning * (win - 0.5) + home
}

// ---- The franchise's side ----

/** One franchise's working picture during a market run: its views, values by position, money. */
export interface TeamBook {
  teamId: string
  views: Record<string, OrganizationView>
  /** Appraisals already made this run (Organizational Value without depth). */
  values: Map<string, number>
  /** Values of the available players at each position, best first (kept current as it signs). */
  depth: Map<Position, number[]>
  committed: number
  target: number
  cap: number
  /** Money held back for draft selections still to come this year (§5 anticipating the Draft). */
  reserve: number
}

/**
 * Open a franchise's book. `values` may carry appraisals from earlier in the same market run:
 * perceptions don't change while the market runs, so a free agent is appraised once.
 */
export function openBook(s: GameState, teamId: string, target: number, values: Map<string, number> = new Map()): TeamBook {
  const book: TeamBook = { teamId, views: { ...s.scouting.views[teamId] }, values, depth: new Map(), committed: committedPayroll(s, teamId), target, cap: salaryCap(s), reserve: 0 }
  const at = today(s)
  for (const p of s.players) {
    if (p.teamId !== teamId || !isAvailable(p, at)) continue
    const list = book.depth.get(p.position) ?? []
    list.push(valueOf(s, book, p))
    book.depth.set(p.position, list)
  }
  for (const list of book.depth.values()) list.sort((a, b) => b - a)
  return book
}

/** Record a signing in the book. */
export function addToBook(book: TeamBook, position: Position, value: number, salary: number) {
  const list = book.depth.get(position) ?? []
  list.push(value)
  list.sort((a, b) => b - a)
  book.depth.set(position, list)
  book.committed += salary
}

/** Remove one player (by value) from the book's depth, e.g. his own expiring player while he's priced. */
export function withoutValue(book: TeamBook, position: Position, value: number): number[] {
  const list = [...(book.depth.get(position) ?? [])]
  const i = list.indexOf(value)
  if (i >= 0) list.splice(i, 1)
  return list
}

export const haveAt = (book: TeamBook, position: Position) => book.depth.get(position)?.length ?? 0

/** The franchise's Organizational Value for a player (decider's view), cached for the run. */
export function valueOf(s: GameState, book: TeamBook, p: Player): number {
  // Once he signs, his own staff's view counts, not the appraisal made while he was a free agent
  // (Jeff, Dec 18: the same roster was valued differently mid-run and from a fresh start).
  const own = p.teamId === book.teamId
  const key = own ? `own:${p.id}` : p.id
  const hit = book.values.get(key)
  if (hit !== undefined) return hit
  const v = viewFor(s, book.views, book.teamId, p, own)
  book.views[p.id] = v
  const value = organizationalValue(s, book.teamId, p, v, deciderOf(s, book.teamId))
  book.values.set(key, value)
  return value
}

/** The franchise's view of a player in this book (formed if this book hasn't looked yet). */
export function viewOf(s: GameState, book: TeamBook, p: Player): OrganizationView {
  return (book.views[p.id] ??= viewFor(s, book.views, book.teamId, p, p.teamId === book.teamId))
}

export const certaintyOf = (s: GameState, book: TeamBook, p: Player) => perceptionOf(viewOf(s, book, p), deciderOf(s, book.teamId)).certainty

/** Relative value (1 = league standard) of a perceived Organizational Value. */
export const relativeOf = (pr: Pricing, value: number) => (Math.max(1, value) / Math.max(1, pr.ctx.reference)) ** 1.5

/** Where he'd fit: 0 = starter, 1 = backup, 2 = deep reserve, against the players already there (`depth`, excluding him). */
export function roleOf(s: GameState, position: Position, depth: number[], value: number): 0 | 1 | 2 {
  const ahead = depth.filter((v) => v > value).length
  const starters = startersFor(s)[position]
  return ahead < starters ? 0 : ahead < starters * 2 ? 1 : 2
}

/**
 * The starter he would move to the bench: with every starting spot at his position filled and him
 * better than the last starter, that starter's value. Null when a spot is open or he wouldn't start.
 */
export function displacedStarter(s: GameState, position: Position, depth: number[], value: number): number | null {
  const n = startersFor(s)[position]
  const sorted = [...depth].sort((a, b) => b - a)
  if (sorted.length < n) return null
  const last = sorted[n - 1]!
  return value > last ? last : null
}

/**
 * A year of him to this franchise, marginal over who is already there (Jeff, Dec 18; Player
 * Acquisition §2: "improvement over existing players"). Into an open starting spot he's worth a
 * starter's price; replacing a starter, only what the team gains: his starter's worth less what
 * the replaced player loses by going to the bench, and never less than his worth as a backup.
 */
export function marginalWorth(s: GameState, pr: Pricing, teamId: string, position: Position, depth: number[], value: number): { worth: number; role: 0 | 1 | 2; displaced: number | null } {
  const role = roleOf(s, position, depth, value)
  const full = annualWorth(s, pr, teamId, value, role, position)
  const displaced = role === 0 ? displacedStarter(s, position, depth, value) : null
  if (displaced === null) return { worth: full, role, displaced }
  const loss = annualWorth(s, pr, teamId, displaced, 0, position) - annualWorth(s, pr, teamId, displaced, 1, position)
  return { worth: Math.max(annualWorth(s, pr, teamId, value, 1, position), full - loss), role, displaced }
}

/**
 * What he adds to this roster, for ranking choices (Jeff, Dec 18; reworked Dec 29): how much better
 * the players on the field get with him, his starters counting fully and backups by the share of
 * games they really play, times what the position means to winning. A starter for an open spot
 * adds all he is above what anyone could sign; one replacing a starter, the difference; a second
 * quarterback behind a good one, next to nothing.
 */
export function rosterGain(s: GameState, pr: Pricing, position: Position, depth: number[], value: number): number {
  const single = isOnePlatoon(s)
  const free = BENCH_SHARE.freeLevel * pr.ctx.reference
  const n = startersFor(s)[position]
  const bench = single ? BENCH_SHARE.onePlatoon : BENCH_SHARE.position[position]
  const total = (list: number[]) =>
    [...list].sort((a, b) => b - a).reduce((t, v, i) => t + Math.max(0, v - free) * (i < n ? 1 : i < 2 * n ? bench : bench * BENCH_SHARE.deep), 0)
  const impact = single ? 1 : interpolate(POSITION_IMPACT[position], s.clock.leagueYear)
  // The last part only settles ties among players who add nothing: the better one first.
  return (total([...depth, value]) - total(depth)) * impact + value * 0.001
}

/**
 * The most this franchise would pay him per year (§2, §4): the league's price for the quality it
 * perceives, by his expected role, the alternatives it sees and its owner's Player Compensation.
 * Never more than its cap room. Not limited here by the soft payroll target (see `room`).
 */
export function maxOffer(s: GameState, pr: Pricing, book: TeamBook, p: Player, alternatives: number, depth?: number[]): { max: number; role: 0 | 1 | 2; value: number } {
  const V = VALUATION
  const value = valueOf(s, book, p)
  const { worth, role } = marginalWorth(s, pr, book.teamId, p.position, depth ?? book.depth.get(p.position) ?? [], value)
  const scarcity = alternatives >= 2 ? V.alternativesDiscount : alternatives === 0 ? V.onlyChoicePremium : 1
  const max = worth * scarcity
  return { max: Math.round(Math.min(max, book.cap - book.committed)), role, value }
}

/** Whether a brand-new league is still signing its first rosters (§9). */
export function inFoundingMarket(s: GameState): boolean {
  const a = acquisitionFor(s)
  return !!a.founding && !a.closed
}

/**
 * A year of a player to a franchise, in money: the league's price for the quality it perceives,
 * by his role there, scaled by its owner's Player Compensation (starters only: no premiums for
 * marginal depth).
 */
export function annualWorth(s: GameState, pr: Pricing, teamId: string, value: number, role: 0 | 1 | 2, position?: Position): number {
  const V = VALUATION
  const comp = s.finances[teamId]?.policies.playerCompensation ?? 50
  // 0.7 to 1.3 by Player Compensation, less in a brand-new league's first market.
  const usual = 0.7 + (0.6 * comp) / 100
  const philosophy = inFoundingMarket(s) ? 1 + (usual - 1) * FOUNDING_MARKET.compensationWeight : usual
  const roleFactor = role === 0 ? V.role.starter : role === 1 ? V.role.backup : V.role.deep
  // What his position pays (Jeff, Dec 18), the same scale the players price themselves with.
  const price = (pr.average * relativeOf(pr, value) * (position ? (pr.ctx.positionScale[position] ?? 1) : 1)) / pr.ctx.meanValue
  return price * roleFactor * (role === 0 ? philosophy : Math.min(V.depthPhilosophyCap, philosophy))
}

/** Required roster spots still empty (regular-season template), counting one about to be filled at `position`. */
export function openRequired(s: GameState, book: TeamBook, position?: Position): number {
  let open = 0
  for (const [pos, n] of positionsOf(regularTemplate(s))) open += Math.max(0, n - haveAt(book, pos) - (pos === position ? 1 : 0))
  return open
}

/**
 * Money left under the soft payroll target (§4), keeping back enough for the required spots
 * still empty. The required roster can override the target later; the cap never.
 */
export function room(s: GameState, pr: Pricing, book: TeamBook, position: Position): number {
  const reserve = openRequired(s, book, position) * pr.average * PAYROLL_TARGET.reservePerSpot
  return Math.min(book.target, book.cap) - book.committed - reserve - book.reserve
}

/** The GM's negotiated price between the player's floor and the franchise's limit (§4). */
export function negotiatedSalary(s: GameState, teamId: string, floor: number, limit: number, competing: number | null): number {
  if (limit <= floor) return floor
  // Competition sets the price: at least what the next-best offer would have paid.
  const contested = competing === null ? floor + VALUATION.uncontested * (limit - floor) : Math.max(floor, Math.min(limit, competing))
  const skill = gmOf(s, teamId)?.ratings.negotiation ?? 50
  const kept = (VALUATION.negotiation * clamp(skill, 0, 100)) / 100
  return Math.round(contested - kept * (contested - floor))
}

/**
 * The soft payroll target (§4), from projected operating money for players: revenue (with the
 * league distribution) less every other expense, scaled by Player Compensation. Aggressive
 * owners add some cash; nobody's target is below a minimal required roster.
 */
export function payrollTargets(s: GameState, pr: Pricing): Record<string, number> {
  const T = PAYROLL_TARGET
  const league = projectLeague(s)
  // What new clubs paid to join comes once: not money for salaries.
  const fees = s.leagueFinances?.actual.revenue.expansionFees ?? 0
  const out: Record<string, number> = {}
  const slots = positionsOf(regularTemplate(s)).reduce((t, [, n]) => t + n, 0)
  for (const f of s.franchises) {
    const est = estimateYear(s, f.id)
    const fin = s.finances[f.id]
    if (!est || !fin) {
      out[f.id] = slots * pr.average
      continue
    }
    const revenue = est.revenue.tickets + est.revenue.media + est.revenue.league + est.revenue.other + (league?.distributions[f.id] ?? 0) - fees * (s.leagueFinances?.shares[f.id] ?? 0)
    const available = revenue - est.expenses.staff - est.expenses.facilities - est.expenses.other
    const comp = fin.policies.playerCompensation
    const scaled = Math.max(0, available) * (T.low + ((T.high - T.low) * comp) / 100)
    const cash = comp > 50 ? Math.max(0, fin.cash) * T.cashShare * ((comp - 50) / 50) : 0
    const start = FIRST_YEARS.payroll[clubAge(s, f)]
    out[f.id] = Math.round(Math.max(Math.min(scaled + cash, start === undefined ? Infinity : slots * pr.average * start), slots * pr.average * T.rosterFloorShare))
  }
  return out
}

export { marketContext }
