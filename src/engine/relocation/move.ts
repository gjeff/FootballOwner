import { getCity } from '@/data/cities'
import { BASE } from '@/data/finance'
import { ASSISTANCE, MOVE_COST, MOVE_FANS } from '@/data/relocation'
import { FOUNDING_OPTIONS, MAX_CAPACITY, NEW_VENUE } from '@/data/stadium'
import { REAL_VENUES } from '@/data/venues'
import type { Stadium } from '@/types/finance'
import type { Franchise, FranchiseMove, GameState } from '@/types/game'
import type { NewsItem } from '@/types/events'
import type { FanDemographics, FranchiseDemographics, WorldState } from '@/types/world'
import { phaseKey } from '../events/engine'
import { nominal } from '../finance/economy'
import { estimateYear } from '../finance/estimators'
import { dropSettledMediaDecisions, raiseMediaDecisions } from '../finance/decisions'
import { generateOpportunities } from '../finance/media'
import { sum } from '../finance/ledger'
import { promiseOf } from '../league/arrival'
import { alignmentStructure, generateAlignment } from '../league/alignment'
import { cleanAbbreviation, stadiumName, teamFullName, teamNickname } from '../league/teamNames'
import { keyedRng } from '../staff/staff'
import { availableTech, constructionCost, rentFor, type VenueOption } from '../stadium/stadium'
import { bookOf, finalValue, newBook } from '../stadium/value'
import { payForStadium } from '../stadium/loans'
import { travelCostIndexFor } from '../technology/transport'
import { interpolate } from '../util/interpolate'
import { mapGroups } from '../world/demographics'
import { cityGeo, groupEntries, levelFor, nationPopulation } from '../world/fans'
import { validateFans } from '../world/popularity'
import { arrivalFans, milesBetween, type Prospect } from './outlook'
import { placeOf, type Place } from './places'

// Moving a club (Jeff, Dec 31): what it costs, what the new city puts in, who comes along, and the
// move itself. Only in the New Year, before the schedule is made. The money is one-time Other
// revenue and expense of the year; a stadium built there is paid for like any other.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
/** Two figures: nobody offers a club $41,236. */
export const roundOffer = (v: number) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1); return Math.round(v / p) * p }

export const lastMove = (team: Pick<Franchise, 'moves'>): FranchiseMove | undefined => team.moves?.at(-1)

// ---- Whether it can happen now ----

export function moveBlocked(s: GameState, teamId: string, cityId?: string): string | null {
  const team = s.franchises.find((f) => f.id === teamId)
  if (!team || !s.finances[teamId]) return 'No such club.'
  if (s.options.standardCities) return 'This league plays with standardized city populations, so every city is worth the same and there is nothing to gain by moving.'
  if (s.clock.phase !== 'StartOfLeagueYear') return 'Clubs can only move at the Start of League Year, before the schedule is made.'
  if (lastMove(team)?.year === s.clock.leagueYear) return 'The club has only just arrived.'
  if (!team.seasons.length) return 'The club hasn\'t played a season yet.'
  if (cityId && s.world.cities[cityId]?.metro === s.world.cities[team.cityId]?.metro) return 'The club already plays here.'
  return null
}

// ---- What the city offers ----

/** Help from the city: tax breaks, land, a stadium fund. More for a growing football town with no club, and more as public money for sports becomes usual. */
export function assistanceFor(s: GameState, p: Prospect, nationalFootball: number, nationalGrowth: number): { amount: number; stay: number } {
  const A = ASSISTANCE
  const year = s.clock.leagueYear
  const { place } = p
  const keen =
    (1 + A.growth * clamp(place.market.pct - nationalGrowth, -0.4, 1)) *
    (nationalFootball > 0 ? place.football.marketPct / nationalFootball : 1) ** A.appetite *
    (place.strength / 100) *
    clamp((A.size / Math.max(1e-6, place.market.now / nationPopulation(s.world, 'usa'))) ** A.sizeEffect, ...A.sizeLimits) *
    (place.here.length ? A.withClub : place.nearest && place.nearest.miles < 75 ? A.nearClub : 1)
  return { amount: roundOffer((p.tickets + p.revenue * 0.05) * interpolate(A.years, year) * clamp(keen, ...A.limits)), stay: Math.round(interpolate(A.stay, year)) }
}

// ---- What it costs ----

export interface MoveQuote {
  /** Rent to get out of the lease, or what the old stadium fetches. */
  lease: number
  salvage: number
  uproot: number
  hauling: number
  /** Part of an earlier city's help to pay back for leaving early. */
  repay: number
  cost: number
  assistance: number
  stay: number
  /** Out of the club's pocket: the cost less what comes in. */
  net: number
}

/** The part of a quote that doesn't depend on where the club goes. */
export function leavingCosts(s: GameState, teamId: string): Pick<MoveQuote, 'lease' | 'salvage' | 'uproot' | 'repay'> {
  const year = s.clock.leagueYear
  const team = s.franchises.find((f) => f.id === teamId)!
  const st = s.finances[teamId]!.stadium
  const book = bookOf(s, st, year)
  const est = estimateYear(s, teamId)
  const last = promiseOf(team)
  const left = last && last.stayUntil > year ? (last.stayUntil - year) / Math.max(1, last.stayUntil - last.year) : 0
  return {
    lease: st.ownership === 'rented' ? Math.round(st.annualRent * MOVE_COST.leaseYears) : 0,
    salvage: st.ownership === 'owned' ? Math.round(Math.min(book.value, finalValue(s, year, book))) : 0,
    uproot: est ? Math.round(MOVE_COST.uproot.expenses * sum(est.expenses) + MOVE_COST.uproot.revenue * Math.max(0, est.revenue.tickets + est.revenue.media + est.revenue.other)) : 0,
    repay: last ? Math.round(last.assistance * left) : 0,
  }
}

export function quoteMove(s: GameState, teamId: string, cityId: string, help: { amount: number; stay: number }, leaving = leavingCosts(s, teamId)): MoveQuote {
  const year = s.clock.leagueYear
  const team = s.franchises.find((f) => f.id === teamId)!
  const hauling = Math.round(MOVE_COST.loads * milesBetween(team.cityId, cityId) * nominal(s, year, BASE.travelPerMile, travelCostIndexFor(s.technology, year) / 100))
  const cost = leaving.lease + leaving.uproot + hauling + leaving.repay
  return { ...leaving, hauling, cost, assistance: help.amount, stay: help.stay, net: cost - help.amount - leaving.salvage }
}

// ---- Where it could play ----

/** A real stadium standing in the city this year, with room for `seats`. */
const seatsIn = (v: (typeof REAL_VENUES)[number], year: number) => v.seats.filter(([y]) => y <= year).at(-1)?.[1] ?? v.seats[0]![1]

/** Homes for a club in a city (Jeff, Dec 31): real stadiums standing there, local grounds to rent, or a new one. The best fit comes first. */
export function moveVenues(s: GameState, team: Pick<Franchise, 'name' | 'mascot'>, cityId: string, crowd: number): VenueOption[] {
  const year = s.clock.leagueYear
  const tech = availableTech(s)
  const max = interpolate(MAX_CAPACITY, year)
  const round100 = (v: number) => Math.round(v / 100) * 100
  const metro = s.world.cities[cityId]?.metro
  const turf = (dome: boolean) => (tech.turf && dome ? 'turf' : 'grass') as Stadium['surface']
  const real = REAL_VENUES.filter((v) => s.world.cities[v.cityId]?.metro === metro && v.opened <= year && (v.closed ?? 9999) > year && (!v.dome || tech.enclosed)).map((v): VenueOption => {
    const capacity = seatsIn(v, year)
    const quality = Math.round(clamp(68 - (year - v.opened) * 0.6, 35, 68))
    const rent = rentFor(s, year, capacity, quality)
    return {
      id: `real-${v.name}`, label: v.name, blurb: `Standing since ${v.opened}. The club would be a tenant.`, cost: 0,
      stadium: { name: v.name, yearBuilt: v.opened, ownership: 'rented', capacity, condition: 60, quality, roof: v.dome ? 'enclosed' : 'outdoor', surface: turf(!!v.dome), lights: tech.lights, annualRent: rent, naming: null },
    }
  })
  // The one that fits best: not too small for the crowd, nor so big the club pays to keep up empty seats.
  const fit = (o: VenueOption) => Math.abs(Math.log(o.stadium.capacity / Math.max(1_000, crowd * 1.15)))
  real.sort((a, b) => fit(a) - fit(b))
  const L = FOUNDING_OPTIONS.local
  const named = (salt: string, enclosed = false) => stadiumName(team, enclosed, keyedRng(cityId, salt, year))
  // Nobody has an enormous stadium standing empty: past this size, build one.
  const small = Math.min(round100(max * MOVE_COST.localMost), Math.max(FOUNDING_OPTIONS.minCapacity, round100(crowd * L.size)))
  const local: VenueOption = {
    id: 'local', label: 'Local grounds', blurb: 'A ballpark or athletic grounds in town, about the size the club needs.', cost: 0,
    stadium: { name: named('local'), yearBuilt: year - 20, ownership: 'rented', capacity: small, condition: L.condition, quality: L.quality, roof: 'outdoor', surface: 'grass', lights: tech.lights, annualRent: rentFor(s, year, small, L.quality), naming: null },
  }
  const build = NEW_VENUE.buildSizes.slice(0, 2).map((m, i): VenueOption => {
    const capacity = Math.min(max, Math.max(FOUNDING_OPTIONS.minCapacity, round100(crowd * m)))
    const cost = constructionCost(s, year, capacity, NEW_VENUE.buildQuality)
    return {
      id: `build-${i}`, label: 'Build a new stadium', blurb: 'The club\'s own, to today\'s standards.', cost,
      stadium: { name: named(`build-${i}`), yearBuilt: year, ownership: 'owned', capacity, condition: 100, quality: NEW_VENUE.buildQuality, roof: 'outdoor', surface: 'grass', lights: tech.lights, annualRent: 0, naming: null, book: newBook(s, year, cost) },
    }
  })
  const good = real.slice(0, 3)
  return good.length && fit(good[0]!) < Math.log(1.7) ? [...good, local, ...build] : [local, ...good, ...build]
}

// ---- Who comes along ----

const pct = (f: FanDemographics, k: number) => ({ casualFanPct: f.casualFanPct * k, dieHardFanPct: f.dieHardFanPct * k })

/** The club's fans the day after: hardly anyone where it was, a few takers where it is going, and far fewer around the nation. */
export function fansAfterMove(w: WorldState, team: Pick<Franchise, 'cityId' | 'fans'>, cityId: string, place: Place): FranchiseDemographics {
  const miles = milesBetween(team.cityId, cityId)
  const near = MOVE_FANS.keep.share * 0.5 ** (miles / MOVE_FANS.keep.half)
  // A short move loses fewer of the fans who never lived near it anyway.
  const far = MOVE_FANS.national + (0.8 - MOVE_FANS.national) * 0.5 ** (miles / (2 * MOVE_FANS.keep.half))
  const to = cityGeo(w, cityId)
  const welcome = arrivalFans(place)
  const at = (keys: string[], fresh: FanDemographics) => {
    let people = 0
    let casual = 0
    let dieHard = 0
    for (const key of keys) {
      const c = w.counties[key]
      if (!c) continue
      const level = levelFor(w, team, { key, nationId: c.nationId, group: c.group })
      people += c.group.population
      if (!level) continue
      const kept = pct(team.fans[level], level === 'national' ? far : near)
      casual += c.group.population * kept.casualFanPct
      dieHard += c.group.population * kept.dieHardFanPct
    }
    return people > 0 ? { casualFanPct: casual / people + fresh.casualFanPct, dieHardFanPct: dieHard / people + fresh.dieHardFanPct } : fresh
  }
  return { metro: at([to.metro], welcome.metro), market: at(to.market, welcome.market), national: pct(team.fans.national, far) }
}

/** A club's fans who live in or around a city, wherever the club plays. */
export function fansAround(w: WorldState, team: Pick<Franchise, 'cityId' | 'fans'>, cityId: string): number {
  const c = cityGeo(w, cityId)
  return [c.metro, ...c.market].reduce((t, key) => {
    const g = w.counties[key]
    const level = g && levelFor(w, team, { key, nationId: g.nationId, group: g.group })
    return level ? t + g.group.population * (team.fans[level].casualFanPct + team.fans[level].dieHardFanPct) : t
  }, 0)
}

// ---- The move ----

export interface MovePlan {
  teamId: string
  cityId: string
  quote: MoveQuote
  venue: VenueOption
  name: string
  mascot: string
  abbreviation: string
  /** Redraw the divisions around the new map. */
  realign: boolean
}

export const canRealign = (s: GameState) => alignmentStructure(s.league.alignment) !== 'Single League'

export function relocate(s: GameState, plan: MovePlan): GameState {
  if (moveBlocked(s, plan.teamId, plan.cityId)) return s
  const year = s.clock.leagueYear
  const team = s.franchises.find((f) => f.id === plan.teamId)!
  const fin = s.finances[plan.teamId]!
  const { quote } = plan
  const place = placeOf(s, plan.cityId, team.id)
  const move: FranchiseMove = {
    year, from: team.cityId, to: plan.cityId, name: team.name, mascot: team.mascot,
    assistance: quote.assistance, stayUntil: year + quote.stay,
  }
  const moved: Franchise = {
    ...team,
    cityId: plan.cityId,
    name: plan.name.trim() || getCity(plan.cityId).name,
    mascot: plan.mascot.trim() || team.mascot,
    abbreviation: cleanAbbreviation(plan.abbreviation) || team.abbreviation,
    fans: fansAfterMove(s.world, team, plan.cityId, place),
    moves: [...(team.moves ?? []), move],
  }

  // Those left behind go back to the league at large, except the ones who are done with it.
  const L = MOVE_FANS.leaveLeague
  const world = mapGroups(s.world, (g) => ({ ...g }))
  for (const e of groupEntries(world)) {
    const was = levelFor(world, team, e)
    const is = levelFor(world, moved, e)
    if (!was) continue
    const lost = (k: 'casualFanPct' | 'dieHardFanPct') => Math.max(0, team.fans[was][k] - (is ? moved.fans[is][k] : 0))
    e.group.leagueFanPct = Math.max(0, e.group.leagueFanPct - lost('casualFanPct') * L.casual - lost('dieHardFanPct') * L.dieHard)
  }
  const teams = s.franchises.map((f) => (f.id === team.id ? moved : f))
  const valid = validateFans(world, teams)

  // The money: one-time, in this year's Other lines. The old stadium is gone, whatever is still owed on it isn't.
  const income = quote.assistance + quote.salvage
  const paid = {
    ...fin,
    cash: fin.cash + income - quote.cost,
    actual: { revenue: { ...fin.actual.revenue, other: fin.actual.revenue.other + income }, expenses: { ...fin.actual.expenses, other: fin.actual.expenses.other + quote.cost } },
    relocation: { year, income, cost: quote.cost },
  }
  const housed = { ...(plan.venue.cost ? payForStadium(s, paid, plan.venue.cost) : paid), stadium: plan.venue.stadium, media: { agreements: [], opportunities: [] } }

  let next: GameState = {
    ...s,
    world: valid.world,
    franchises: valid.teams,
    finances: { ...s.finances, [team.id]: housed },
    league: plan.realign && canRealign(s) ? { ...s.league, alignment: generateAlignment(valid.teams, alignmentStructure(s.league.alignment)) } : s.league,
    decisions: s.decisions.filter((d) => d.kind !== 'relocationAdvice'),
  }
  // Local broadcasters in the old city are out; the new city's come calling.
  const opportunities = generateOpportunities(next, team.id, housed, keyedRng(team.id, 'moved', year))
  next = { ...next, finances: { ...next.finances, [team.id]: { ...housed, media: { agreements: [], opportunities } } } }
  next = raiseMediaDecisions(dropSettledMediaDecisions(next))
  return { ...next, events: { ...next.events, news: [moveNews(next, team, moved), ...next.events.news] } }
}

function moveNews(s: GameState, was: Franchise, is: Franchise): NewsItem {
  const from = getCity(was.cityId)
  const to = getCity(is.cityId)
  const years = s.clock.leagueYear - Math.max(lastMove(was)?.year ?? 0, was.establishedYear ?? was.foundedYear)
  const renamed = is.mascot !== was.mascot ? ` They will be called the ${teamFullName(is)}.` : ''
  return {
    id: `news-move-${s.clock.leagueYear}-${was.id}`,
    headline: `${teamNickname(was)} Leave ${from.name} for ${to.name}`,
    description: `The ${teamFullName(was)} are moving to ${to.name}, ${to.state}${years > 1 ? ` after ${years} years in ${from.name}` : ''}.${renamed} They will play at ${s.finances[is.id]!.stadium.name}. In ${from.name}, fans gathered outside the gates, some in tears and some burning their pennants.`,
    category: 'franchise', year: s.clock.leagueYear, phase: s.clock.phase, date: s.clock.date, display: 'breaking',
    presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase), teamId: was.id, relevance: 95,
  }
}
