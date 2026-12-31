import {
  CONDITION_UPKEEP, CONSTRUCTION_PER_SEAT, DRIFT, EXPANSION, FOUNDING_OPTIONS, MAX_CAPACITY, NAMING_COMPANIES, NAMING_RIGHTS, NEW_VENUE,
  qualityCostFactor, RENOVATIONS, RENT_SHARE, RENTED_UPKEEP_SHARE, TECH_COST_SHARE, UPKEEP_FACTORS,
} from '@/data/stadium'
import type { Franchise, GameState } from '@/types/game'
import type { OwnerArchetype, PlayingSurface, RoofType, Stadium } from '@/types/finance'
import { interpolate } from '../util/interpolate'
import { createRng } from '../util/rng'
import { nominal } from '../finance/economy'
import { numberRule } from '../rules/rules'
import { stadiumName } from '../league/teamNames'
import { payForStadium } from './loans'
import { bookOf, invest, newBook } from './value'

// Stadium & Facilities (Detail - Stadium and Facilities, Draft 1; review decisions in
// claude/Stadium and Facilities Review.md). Occasional capital decisions, not a construction
// simulation: every project takes effect at once, is paid once (a stadium loan covers a
// shortfall, loans.ts) and is allowed only at the Start of League Year.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round100 = (v: number) => Math.round(v / 100) * 100

// ---- Costs ----

/** Nominal cost of building a venue this size and quality this year (§6). */
export function constructionCost(s: Pick<GameState, 'economy'>, year: number, capacity: number, quality: number): number {
  return Math.round(nominal(s, year, capacity * interpolate(CONSTRUCTION_PER_SEAT, year) * qualityCostFactor(quality)))
}

/** Nominal yearly rent for a venue this size and quality, set when a lease starts. */
export function rentFor(s: Pick<GameState, 'economy'>, year: number, capacity: number, quality: number): number {
  return Math.round(constructionCost(s, year, capacity, quality) * interpolate(RENT_SHARE, year))
}

/**
 * Upkeep multiplier of a venue (on top of the spending curve): its roof and surface, poor condition,
 * and the tenant's share when it is rented. Rent itself is added separately.
 */
export function upkeepFactor(st: Stadium): number {
  let f = st.roof === 'enclosed' ? UPKEEP_FACTORS.enclosed : st.roof === 'retractable' ? UPKEEP_FACTORS.retractable : 1
  if (st.surface === 'turf') f *= UPKEEP_FACTORS.turf
  f *= 1 + CONDITION_UPKEEP * Math.max(0, (50 - st.condition) / 50)
  if (st.ownership === 'rented') f *= RENTED_UPKEEP_SHARE
  return f
}

// ---- Technologies (§7): available once their innovation has happened; never installed automatically ----

export interface StadiumTech {
  lights: boolean
  turf: boolean
  enclosed: boolean
  retractable: boolean
}

export function availableTech(s: Pick<GameState, 'events'>): StadiumTech {
  const done = (id: string) => !!s.events.completed[id]
  return { lights: done('LIGHTS'), turf: done('TURF'), enclosed: done('DOME'), retractable: done('RETRACTABLE_ROOF') }
}

/** Is this roof closed for a game in this weather? A retractable roof closes for rain, snow or cold. */
export const roofClosed = (roof: RoofType, weather: { precipitation: string; temperature: number }) =>
  roof === 'enclosed' || (roof === 'retractable' && (weather.precipitation !== 'none' || weather.temperature < RETRACTABLE_CLOSE_BELOW))
export const RETRACTABLE_CLOSE_BELOW = 45

// ---- Condition and quality, year by year (review decision 5) ----

/**
 * The year's drift from the Stadium & Facilities spending (`trend`, the yearly change the spending
 * curve gives: about −5 at Bare Minimum, 0 at Standard, +6 at Lavish). Spending drives condition
 * (a rented venue's stays inside a band); quality falls behind contemporary standards every year
 * and improves only in a well-kept venue with spending above standard.
 */
export function driftStadium(st: Stadium, trend: number): Stadium {
  const [lo, hi] = DRIFT.rentedBand
  const moved = st.condition + trend
  const condition = Math.round(st.ownership === 'rented' ? clamp(moved, lo, hi) : clamp(moved, 0, 100))
  const gain = condition >= DRIFT.improveAbove && trend > 0 ? trend * DRIFT.improveShare : 0
  const quality = Math.round(clamp(st.quality - DRIFT.obsolescence + gain, 0, 100))
  return { ...st, condition: clamp(condition, 0, 100), quality }
}

// ---- New venues ----

export interface VenueOption {
  id: string
  label: string
  blurb: string
  stadium: Stadium
  /** Paid once, now (nominal). 0 for a rental. */
  cost: number
}

function venue(
  team: Pick<Franchise, 'name' | 'mascot'>, year: number, ownership: 'owned' | 'rented', capacity: number, quality: number, condition: number,
  tech: { roof?: RoofType; surface?: PlayingSurface; lights?: boolean }, rent: number, name: string,
): Stadium {
  return {
    name, yearBuilt: year, ownership, capacity, condition, quality,
    roof: tech.roof ?? 'outdoor', surface: tech.surface ?? 'grass', lights: tech.lights ?? false, annualRent: ownership === 'rented' ? rent : 0, naming: null,
  }
}

/** Deterministic names for options, so the same choices read the same each time they're shown. */
const optionName = (team: Pick<Franchise, 'name' | 'mascot'>, enclosed: boolean, salt: number) => stadiumName(team, enclosed, createRng(salt >>> 0))

/**
 * A new franchise's choice of venue (§5): affordable local grounds, a larger rental where it makes
 * sense, and building its own grounds. Sized from the crowd it can expect (`demand`), so nothing is
 * the same for every city or year. Lights come with a venue once the era has them.
 */
export function foundingOptions(s: Pick<GameState, 'economy' | 'events'>, team: Pick<Franchise, 'name' | 'mascot'>, year: number, demand: number): VenueOption[] {
  const F = FOUNDING_OPTIONS
  const tech = availableTech(s)
  // Never bigger than the era's largest venues.
  const max = interpolate(MAX_CAPACITY, year)
  const size = (m: number) => Math.min(max, Math.max(F.minCapacity, round100(demand * m)))
  const local = size(F.local.size)
  const larger = size(F.larger.size)
  const built = size(F.build.size)
  const lights = tech.lights
  const cost = constructionCost(s, year, built, F.build.quality)
  const options: VenueOption[] = [
    {
      id: 'local', label: 'Rent local grounds', blurb: 'An existing ballpark or athletic grounds near the center of town. Cheap, small and well used.',
      stadium: venue(team, year - 20, 'rented', local, F.local.quality, F.local.condition, { lights }, rentFor(s, year, local, F.local.quality), optionName(team, false, local)),
      cost: 0,
    },
  ]
  if (larger >= local + 500) {
    options.push({
      id: 'larger', label: 'Rent a larger venue', blurb: 'Fairgrounds or a big ballpark: room to grow, at a higher rent.',
      stadium: venue(team, year - 15, 'rented', larger, F.larger.quality, F.larger.condition, { lights }, rentFor(s, year, larger, F.larger.quality), optionName(team, false, larger + 1)),
      cost: 0,
    })
  }
  options.push({
    id: 'build', label: 'Build your own grounds', blurb: 'Your own venue, owned outright. Expensive for a club whose crowds are still a guess.',
    stadium: { ...venue(team, year, 'owned', built, F.build.quality, F.build.condition, { lights }, 0, optionName(team, false, built + 2)), book: newBook(s, year, cost) },
    cost,
  })
  return options
}

/** How an AI owner picks a new franchise's venue. */
export function aiFoundingChoice(owner: OwnerArchetype | null, options: VenueOption[], cash: number): VenueOption {
  const pick = (id: string) => options.find((o) => o.id === id)
  const build = pick('build')
  if ((owner === 'bigSpender' || owner === 'reckless') && build && build.cost <= cash * 1.5) return build
  if (owner === 'bigSpender' || owner === 'reckless' || owner === 'steady') return pick('larger') ?? options[0]!
  return options[0]!
}

/** A replacement venue in the franchise's location (§4 Find or Build New Stadium): builds at several sizes, and a larger rental. */
export function newVenueOptions(s: GameState, team: Franchise, demand: number, tech: Partial<StadiumTech> = {}): VenueOption[] {
  const year = s.clock.leagueYear
  const avail = availableTech(s)
  const roof: RoofType = tech.retractable && avail.retractable ? 'retractable' : tech.enclosed && avail.enclosed ? 'enclosed' : 'outdoor'
  const surface: PlayingSurface = tech.turf && avail.turf ? 'turf' : 'grass'
  const lights = avail.lights
  const max = interpolate(MAX_CAPACITY, year)
  const out: VenueOption[] = NEW_VENUE.buildSizes.map((m, i) => {
    const capacity = Math.min(max, Math.max(FOUNDING_OPTIONS.minCapacity, round100(demand * m)))
    const st = venue(team, year, 'owned', capacity, NEW_VENUE.buildQuality, 100, { roof, surface, lights }, 0, optionName(team, roof !== 'outdoor', capacity + i))
    const cost = Math.round(constructionCost(s, year, capacity, NEW_VENUE.buildQuality) * (1 + techShare({ roof, surface: surface === 'turf' ? 'turf' : null, lights: false })))
    return { id: `build-${i}`, label: `Build: ${capacity.toLocaleString('en-US')} seats`, blurb: 'A new venue of your own, to today\'s standards.', stadium: { ...st, book: newBook(s, year, cost) }, cost }
  })
  const rentalCap = Math.min(max, round100(demand * NEW_VENUE.rentalSize))
  out.push({
    id: 'rent', label: `Rent: ${rentalCap.toLocaleString('en-US')} seats`, blurb: 'Lease a larger venue in town. No capital cost, but no capital improvements either.',
    stadium: venue(team, year - 25, 'rented', rentalCap, NEW_VENUE.rentalQuality, 60, { lights }, rentFor(s, year, rentalCap, NEW_VENUE.rentalQuality), optionName(team, false, rentalCap + 9)),
    cost: 0,
  })
  return out
}

const techShare = (t: { roof?: RoofType | null; surface?: 'turf' | 'grass' | null; lights?: boolean }) =>
  (t.roof === 'retractable' ? TECH_COST_SHARE.retractable : t.roof === 'enclosed' ? TECH_COST_SHARE.enclosed : 0) +
  (t.surface === 'turf' ? TECH_COST_SHARE.turf : t.surface === 'grass' ? TECH_COST_SHARE.grass : 0) +
  (t.lights ? TECH_COST_SHARE.lights : 0)

// ---- Projects on the current venue (§4) ----

export type RenovationLevel = keyof typeof RENOVATIONS

export interface TechChange {
  roof?: RoofType
  surface?: PlayingSurface
  lights?: boolean
}

export interface ProjectQuote {
  cost: number
  stadium: Stadium
}

/** Rebuilding this venue today, at its current size and quality: the yardstick for renovations. */
const rebuildCost = (s: GameState, st: Stadium) => constructionCost(s, s.clock.leagueYear, st.capacity, Math.max(st.quality, 50))

export function renovationQuote(s: GameState, st: Stadium, level: RenovationLevel, change: TechChange = {}): ProjectQuote {
  const r = RENOVATIONS[level]
  const quality = 'qualityTo' in r ? Math.max(st.quality, r.qualityTo) : Math.min(100, st.quality + r.qualityGain)
  const roof = change.roof ?? st.roof
  const surface = change.surface ?? st.surface
  const lights = change.lights ?? st.lights
  const changed = { roof: roof !== st.roof ? roof : null, surface: surface !== st.surface ? surface : null, lights: lights && !st.lights }
  const cost = Math.round(rebuildCost(s, st) * (r.costShare + techShare(changed)))
  return { cost, stadium: { ...st, condition: Math.max(st.condition, r.condition), quality, roof, surface, lights, book: invest(s, s.clock.leagueYear, bookOf(s, st, s.clock.leagueYear), cost, r.years) } }
}

export function expansionQuote(s: GameState, st: Stadium, step: number): ProjectQuote {
  const max = interpolate(MAX_CAPACITY, s.clock.leagueYear)
  const capacity = Math.min(max, round100(st.capacity * (1 + step)))
  const added = Math.max(0, capacity - st.capacity)
  const cost = Math.round(constructionCost(s, s.clock.leagueYear, added, Math.max(st.quality, 50)) * EXPANSION.premium)
  return { cost, stadium: { ...st, capacity, book: invest(s, s.clock.leagueYear, bookOf(s, st, s.clock.leagueYear), cost) } }
}

// ---- Rules (§4): validated here for the owner and the AI alike ----

export const OUTSIDE_WINDOW = 'Available only at the Start of League Year.'

export type StadiumProject =
  | { kind: 'renovate'; level: RenovationLevel; change?: TechChange }
  | { kind: 'expand'; step: number }
  | { kind: 'replace'; option: VenueOption }

/** Why this project can't be done now, or null when it can. */
export function projectBlocked(s: GameState, teamId: string, p: StadiumProject): string | null {
  const fin = s.finances[teamId]
  if (!fin) return 'No franchise.'
  if (s.clock.phase !== 'StartOfLeagueYear') return OUTSIDE_WINDOW
  const st = fin.stadium
  const avail = availableTech(s)
  if (p.kind !== 'replace' && st.ownership === 'rented') return 'Rented venues can only be replaced, not renovated or expanded.'
  if (p.kind === 'expand') {
    if (st.capacity >= interpolate(MAX_CAPACITY, s.clock.leagueYear)) return 'The venue is already as large as this era allows.'
  }
  const c = p.kind === 'renovate' ? p.change ?? {} : p.kind === 'replace' ? { roof: p.option.stadium.roof, surface: p.option.stadium.surface, lights: p.option.stadium.lights } : {}
  if (c.roof === 'enclosed' && st.roof !== 'enclosed' && !avail.enclosed) return 'Domed stadiums have not been invented yet.'
  if (c.roof === 'retractable' && st.roof !== 'retractable' && !avail.retractable) return 'Retractable roofs have not been invented yet.'
  if (c.surface === 'turf' && st.surface !== 'turf' && !avail.turf) return 'Artificial turf has not been invented yet.'
  if (c.lights && !st.lights && !avail.lights) return 'Stadium lighting has not been invented yet.'
  return null
}

export function quoteProject(s: GameState, teamId: string, p: StadiumProject): ProjectQuote {
  const st = s.finances[teamId]!.stadium
  if (p.kind === 'renovate') return renovationQuote(s, st, p.level, p.change)
  if (p.kind === 'expand') return expansionQuote(s, st, p.step)
  return { cost: p.option.cost, stadium: { ...p.option.stadium, naming: null } }
}

/**
 * Carry out a project (§4, §6): the new venue or the improved one takes effect at once; the net
 * outlay is paid once from cash (a stadium loan covers any shortfall) and recorded as a capital
 * investment, never an operating expense. A replaced venue is simply gone. Naming rights stay with
 * an improved venue and end with a replaced one.
 */
export function applyProject(s: GameState, teamId: string, p: StadiumProject): GameState {
  if (projectBlocked(s, teamId, p)) return s
  const fin = s.finances[teamId]!
  const q = quoteProject(s, teamId, p)
  const stadium: Stadium = p.kind === 'replace' ? q.stadium : { ...q.stadium, naming: fin.stadium.naming ?? null }
  const next = { ...payForStadium(s, fin, q.cost), stadium }
  return { ...s, finances: { ...s.finances, [teamId]: next } }
}

// ---- Naming rights (review decision 7) ----

/** Naming rights can be sold once the league's advertising rules allow them (COMMERCIAL_ADVERTISING 5). */
export const namingAllowed = (s: GameState) => numberRule(s, 'COMMERCIAL_ADVERTISING', 0) >= NAMING_RIGHTS.minLevel

/** Companies not already on another stadium. */
function freeCompanies(s: GameState): string[] {
  const taken = new Set(Object.values(s.finances).map((f) => f.stadium.naming?.company).filter(Boolean))
  return NAMING_COMPANIES.filter((c) => !taken.has(c))
}

/** The naming-rights offer a franchise would get this year, or null. Stable within a year. */
export function namingOffer(s: GameState, teamId: string): { company: string; annualAmount: number; years: number } | null {
  const fin = s.finances[teamId]
  if (!fin || fin.stadium.naming || !namingAllowed(s)) return null
  const free = freeCompanies(s)
  if (!free.length) return null
  let h = 0
  for (const ch of `${teamId}|${s.clock.leagueYear}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const company = free[h % free.length]!
  const annualAmount = Math.round(nominal(s, s.clock.leagueYear, fin.stadium.capacity * NAMING_RIGHTS.perSeat * (0.6 + fin.stadium.quality / 125)))
  return { company, annualAmount, years: NAMING_RIGHTS.years }
}

/** The stadium renamed for a company: the usual suffix logic with the company in place of the city. */
export function namedFor(st: Stadium, company: string): string {
  const suffix = st.name.split(' ').at(-1) ?? 'Stadium'
  return `${company} ${suffix}`
}

export function sellNamingRights(s: GameState, teamId: string): GameState {
  const offer = namingOffer(s, teamId)
  const fin = s.finances[teamId]
  if (!offer || !fin) return s
  const year = s.clock.leagueYear
  const stadium: Stadium = {
    ...fin.stadium,
    name: namedFor(fin.stadium, offer.company),
    naming: { company: offer.company, annualAmount: offer.annualAmount, startYear: year, endYear: year + offer.years - 1, originalName: fin.stadium.name },
  }
  return { ...s, finances: { ...s.finances, [teamId]: { ...fin, stadium } } }
}

/** Naming-rights income this year (franchise Other revenue). */
export const namingIncome = (st: Stadium, year: number) => (st.naming && st.naming.startYear <= year && st.naming.endYear >= year ? st.naming.annualAmount : 0)

/** Start of League Year: an expired naming deal ends and the old name returns. */
export function endExpiredNaming(st: Stadium, year: number): Stadium {
  return st.naming && st.naming.endYear < year ? { ...st, name: st.naming.originalName, naming: null } : st
}

// ---- AI franchises (§9): the same projects under the same rules, decided at the Start of League Year ----

/** PROVISIONAL thresholds for AI venue decisions. */
export const AI_STADIUM = {
  /** Renovate an owned venue in this poor a condition... */
  renovateBelow: 40,
  /** ...when the work costs no more than this share of a year's revenue (or cash covers it). */
  affordableShare: 0.5,
  /** Grow (expand or move) when demand runs this far past capacity... */
  crowdedAbove: 1.3,
  /** ...and the credit rating is at least this good. */
  creditFor: ['AAA', 'AA', 'A'],
  /** Chance a year that an AI franchise sells naming rights it is offered. */
  sellNaming: 0.5,
}

export interface AiVenueContext {
  demand: number
  revenue: number
}

/**
 * One AI franchise's venue decision for the year, if any (exact thresholds TBD in the design;
 * these are provisional). Uses only the franchise's own numbers and the rules above.
 */
export function aiStadiumProject(s: GameState, teamId: string, ctx: AiVenueContext): StadiumProject | null {
  const fin = s.finances[teamId]
  const team = s.franchises.find((t) => t.id === teamId)
  if (!fin || !team || !fin.owner) return null
  const st = fin.stadium
  const A = AI_STADIUM
  const canPay = (cost: number) => cost <= Math.max(fin.cash, 0) || cost <= ctx.revenue * A.affordableShare
  const healthy = A.creditFor.includes(fin.creditRating)
  if (ctx.demand > st.capacity * A.crowdedAbove && healthy) {
    if (st.ownership === 'owned') {
      const p: StadiumProject = { kind: 'expand', step: EXPANSION.steps[1]! }
      if (!projectBlocked(s, teamId, p) && canPay(quoteProject(s, teamId, p).cost)) return p
    } else {
      const options = newVenueOptions(s, team, ctx.demand)
      const rental = options.find((o) => o.id === 'rent' && o.stadium.capacity > st.capacity)
      const build = options.find((o) => o.id.startsWith('build') && canPay(o.cost))
      const pick = fin.owner === 'bigSpender' || fin.owner === 'reckless' ? (build ?? rental) : (rental ?? build)
      if (pick) return { kind: 'replace', option: pick }
    }
  }
  if (st.ownership === 'owned' && st.condition < A.renovateBelow) {
    const level: RenovationLevel = st.quality < 40 ? 'major' : 'minor'
    const p: StadiumProject = { kind: 'renovate', level }
    if (canPay(quoteProject(s, teamId, p).cost)) return p
  }
  return null
}
