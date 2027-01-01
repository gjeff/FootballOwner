import { getCity } from '@/data/cities'
import { CITY_GRADES, CLUBS, FEE, PICKS_SHARE, LOSE_EXTRA, PROTECT, PULL_BACK, SUGGEST, WORTH_HOLDING, YEARS_BETWEEN } from '@/data/expansion'
import { VERDICT } from '@/data/relocation'
import type { RookiePlace } from '@/types/acquisition'
import type { Franchise, GameState } from '@/types/game'
import { formatMoney, formatNumber, formatPercent } from '@/utils/format'
import { isOnePlatoon } from '../league/positions'
import { assistanceFor, moveVenues, roundOffer } from '../relocation/move'
import { milesBetween, prospectOf, type Prospect } from '../relocation/outlook'
import { about, clubName, common, days, homeProspect, known, names, own, round2, roundMiles, split, surveyOf, type Grade, type Reasons } from '../relocation/review'
import { exposed } from './protect'
import { startersFor } from '../scouting/perception'
import { interpolate } from '../util/interpolate'

// Growing the league (Jeff, Dec 31): how many clubs join, how they fill their rosters, and which
// cities they go to. The owner picks the cities for the whole league; a new owner pays the league
// for his club and gets what help the city offers. A city is judged by the same yardstick as for a
// move (relocation/outlook.ts), against the league's usual club instead of one club's home.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const cityName = (id: string) => getCity(id).name

// ---- Whether, and how many ----

/** The year clubs last joined; -Infinity if none ever has. */
export const lastGrowth = (s: GameState) => Math.max(-Infinity, ...[...s.franchises, ...s.foldedFranchises].map((f) => f.joined?.year ?? -Infinity))

/** The most clubs that can join this year. */
export const mostClubs = (s: GameState) => Math.max(0, Math.min(CLUBS.most, Math.floor(s.franchises.length * CLUBS.share), CLUBS.league - s.franchises.length))

export function expansionBlocked(s: GameState): string | null {
  if (s.clock.phase !== 'StartOfLeagueYear') return 'Clubs can only join at the Start of League Year, before the schedule is made.'
  if (!s.franchises.some((f) => f.seasons.length)) return 'The league has to play a season first.'
  const next = lastGrowth(s) + YEARS_BETWEEN
  if (next > s.clock.leagueYear) return `The clubs that joined in ${lastGrowth(s)} need time to find their feet. The league can grow again in ${next}.`
  if (!mostClubs(s)) return s.franchises.length >= CLUBS.league ? `The league is as big as it can get, at ${CLUBS.league} clubs.` : 'The league is too small to take in new clubs.'
  return null
}

/** Two, as a rule, or one to make an odd league even. */
export const usualClubs = (s: GameState) => Math.min(mostClubs(s), s.franchises.length % 2 ? 1 : CLUBS.usual)

// ---- How they fill their rosters ----

export interface RosterPlan {
  /** Hold an Expansion Draft, each club protecting this many players. */
  draft: boolean
  protect: number
  rookies: RookiePlace
  extraPicks: boolean
}

/** Starters on a team, kickers aside: 22 with separate offenses and defenses, 11 before that. */
export function starterCount(s: GameState): number {
  const n = startersFor(s)
  return (Object.keys(n) as (keyof typeof n)[]).filter((p) => (p !== 'K' && p !== 'P') && (!isOnePlatoon(s) || s.league.universe.roster[p])).reduce((t, p) => t + n[p], 0)
}
export const rosterSize = (s: GameState) => Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0)

/** Players each club protects unless the owner says otherwise. */
export function usualProtection(s: GameState, clubs: number): number {
  const share = clubs / Math.max(1, s.franchises.length)
  const v = clamp(PROTECT.share - PROTECT.perShare * Math.max(0, share - PROTECT.few), PROTECT.least, PROTECT.share)
  return Math.round(starterCount(s) * Math.round(v / PROTECT.step) * PROTECT.step)
}

/** Players each club may add to its list after losing one. */
export const pullBack = (s: GameState) => Math.max(1, Math.round(starterCount(s) * PULL_BACK))

/** Picks for each new club, and the most any club can lose: no more than there are players to choose from once clubs add to their lists. */
export function draftSize(s: GameState, clubs: number, protect: number): { picks: number; lose: number } {
  const teams = Math.max(1, s.franchises.length)
  const full = Math.round(rosterSize(s) * PICKS_SHARE)
  const lose = Math.ceil((full * clubs) / teams) + LOSE_EXTRA
  const step = 1 + pullBack(s)
  const there = s.franchises.reduce((t, f) => t + Math.min(lose, Math.ceil(Math.max(0, exposed(s, f.id).length - protect) / step)), 0)
  return { picks: Math.min(full, Math.floor(there / Math.max(1, clubs))), lose }
}

/** Whether there is anyone to choose from: with one-year contracts and free agency, nearly every player is on the market anyway. */
export function draftUseful(s: GameState, protect: number): boolean {
  return draftSize(s, 1, protect).picks >= WORTH_HOLDING
}

export function usualPlan(s: GameState, clubs: number): RosterPlan {
  const protect = usualProtection(s, clubs)
  return { draft: draftUseful(s, protect), protect, rookies: 'first', extraPicks: false }
}

// ---- The cities ----

const PLANNED = 'planned-'
export const isPlanned = (f: Pick<Franchise, 'id'>) => f.id.startsWith(PLANNED)

/** The league as if the clubs already decided on were there, so the next one is judged with them in place. */
export function withPlanned(s: GameState, cityIds: string[]): GameState {
  if (!cityIds.length) return s
  const none = { casualFanPct: 0, dieHardFanPct: 0 }
  const model = s.franchises[0]!
  const clubs = cityIds.map((cityId, i): Franchise => ({
    ...model, id: `${PLANNED}${i + 1}`, cityId, name: cityName(cityId), mascot: '', abbreviation: '', seasons: [], moves: undefined, joined: undefined, establishedYear: undefined,
    fans: { metro: none, market: none, national: none },
  }))
  return { ...s, franchises: [...s.franchises, ...clubs] }
}

export interface CityCase {
  there: Prospect
  /** What the owner of a club here pays the league. */
  fee: number
  assistance: number
  stay: number
  grade: Grade
  /** What an ordinary club here is worth against the league's usual club. */
  level: number
}

const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
const realClubs = (s: GameState) => s.franchises.filter((f) => !isPlanned(f))

/** The league's usual club: what it is worth to its town in a year, and its price. */
const usual = new WeakMap<GameState, { worth: number; value: number }>()
function usualClub(s: GameState) {
  const hit = usual.get(s)
  if (hit) return hit
  const clubs = realClubs(s)
  const made = {
    worth: s.options.standardCities ? 1 : Math.max(1, middle(clubs.map((f) => homeProspect(s, f.id).worth))),
    value: Math.max(0, clubs.reduce((t, f) => t + Math.max(0, s.finances[f.id]?.franchiseValue ?? 0), 0) / Math.max(1, clubs.length)),
  }
  usual.set(s, made)
  return made
}

function caseFor(s: GameState, there: Prospect): CityCase {
  const v = surveyOf(s)
  const u = usualClub(s)
  const standard = !!s.options.standardCities
  const fresh = (there.place.nearest?.miles ?? 0) >= SUGGEST.miles ? SUGGEST.fresh * there.revenue : 0
  const level = standard ? 1 : (there.worth + fresh) / u.worth
  const G = CITY_GRADES
  const grade: Grade = standard ? 'good'
    : level < G.never || (there.tooClose && there.room < VERDICT.grades.crowded) ? 'never'
    : there.tooClose || level < G.close ? 'no'
    : level < G.fair ? 'close' : level < G.good ? 'fair' : level < G.great ? 'good' : 'great'
  const help = standard ? { amount: 0, stay: 0 } : assistanceFor(s, there, v.nation.football, v.nation.growth)
  const fee = roundOffer(u.value * interpolate(FEE.years, s.clock.leagueYear) * clamp(Math.max(0, level) ** FEE.city, ...FEE.limits))
  return { there, fee, assistance: help.amount, stay: help.stay, grade, level }
}

/** One city, by any name for it. `s` already has the clubs planned so far (withPlanned). */
export function cityCase(s: GameState, cityId: string): CityCase {
  const v = surveyOf(s)
  const metro = s.world.cities[cityId]?.metro
  const id = v.cities.find((c) => s.world.cities[c]?.metro === metro) ?? cityId
  return caseFor(s, v.open.get(id) ?? prospectOf(s, id, undefined, v.shares))
}

/** The best places left for a club, best first, never two next to each other. */
export function suggestedHomes(s: GameState): CityCase[] {
  if (s.options.standardCities) return []
  const v = surveyOf(s)
  const all = v.cities.map((c) => caseFor(s, v.open.get(c)!)).filter((c) => !c.there.tooClose && c.there.room >= VERDICT.roomy && !['no', 'never'].includes(c.grade)).sort((a, b) => b.level - a.level)
  const out: CityCase[] = []
  const near = (a: CityCase, b: CityCase) => milesBetween(a.there.cityId, b.there.cityId) < VERDICT.apart
  for (const c of all) {
    if (out.some((x) => near(x, c))) continue
    const main = all.filter((x) => near(x, c) && x.level >= 0.75 * c.level && !out.some((y) => near(x, y)))
      .sort((a, b) => Number(known.has(b.there.cityId)) - Number(known.has(a.there.cityId)) || b.there.place.city.now - a.there.place.city.now)[0] ?? c
    out.push(main)
    if (out.length >= SUGGEST.cities) break
  }
  return out
}

/** Why nobody can have a club here; null when someone would. */
export function cityBlocked(s: GameState, c: CityCase): string | null {
  const metro = s.world.cities[c.there.cityId]?.metro
  if (s.franchises.some((f) => isPlanned(f) && s.world.cities[f.cityId]?.metro === metro)) return 'You have already put a new club here.'
  return c.grade === 'never' ? `Nobody would pay to own a club in ${cityName(c.there.cityId)}.` : null
}

export function cityReasons(s: GameState, c: CityCase): Reasons {
  const p = c.there
  const city = cityName(p.cityId)
  if (s.options.standardCities) return { pros: [], cons: [], tone: 'good', verdict: 'With standardized cities, every town is worth the same. Pick any you like.' }
  const v = surveyOf(s)
  const rev = Math.max(1, p.revenue)
  const points = common(s, p, v.nation, rev)
  const near = p.place.nearest
  if (p.room < 0.95 && near && !p.place.here.length) points.push({ good: false, weight: (1 - p.room) * rev * (p.tooClose ? 3 : 1), text: p.tooClose ? `The ${clubName(near.team).trim()} are only ${roundMiles(near.miles)} miles away. This is their territory` : `Many people here already follow the ${clubName(near.team).trim()}, ${roundMiles(near.miles)} miles away, and that club would lose some of them` })
  else if (near && !p.place.here.length && !p.place.inMarket.length) points.push({ good: true, weight: 0.25 * rev, text: `The nearest club, the ${clubName(near.team).trim()}, is ${roundMiles(near.miles)} miles away: new territory for the league` })

  const people = own(p) * p.room
  const sizes = realClubs(s).map((f) => { const h = homeProspect(s, f.id); return own(h) * h.room }).sort((a, b) => a - b)
  const smaller = sizes.filter((x) => x < people).length
  if (smaller >= sizes.length / 2) points.push({ good: true, weight: (0.3 + smaller / sizes.length) * rev, text: `About ${about(people)} people to draw on, more than ${smaller} of the ${sizes.length} clubs have now` })
  else if (smaller < sizes.length * 0.2) points.push({ good: false, weight: 0.8 * rev, text: smaller ? `About ${about(people)} people to draw on. Only ${smaller} of the ${sizes.length} clubs ${smaller === 1 ? 'has' : 'have'} fewer` : `About ${about(people)} people to draw on, fewer than any club has now` })
  if (p.place.football.marketPct >= v.nation.football * 0.88) points.push({ good: true, weight: 0.2 * rev, text: `About ${about(p.place.football.market)} football fans live in the area` })

  const crowds = middle(realClubs(s).map((f) => homeProspect(s, f.id).crowd))
  if (p.crowd < crowds * 0.7) points.push({ good: false, weight: (1 - p.crowd / crowds) * 2 * rev, text: `Expect crowds of about ${about(p.crowd)} once the town takes to the club, where the usual club can draw ${about(crowds)}` })
  points.push({ good: false, weight: 0.1 * rev, text: `Crowds would start at about ${about(p.newCrowd)} and take years to grow` })

  const venues = p.tooClose ? [] : moveVenues(s, { name: city, mascot: '' }, p.cityId, p.crowd)
  const best = venues.filter((x) => x.id.startsWith('real-')).sort((a, b) => b.stadium.capacity - a.stadium.capacity)[0]
  const build = venues.find((x) => x.id.startsWith('build-'))
  if (best && best.stadium.capacity >= p.crowd * 0.85) points.push({ good: true, weight: 0.15 * rev, text: `${best.label} is standing there, with ${formatNumber(best.stadium.capacity)} seats` })
  else if (p.crowd > 1_000 && build) points.push({ good: false, weight: 0.3 * rev, text: `${best ? `${best.label} only holds ${formatNumber(best.stadium.capacity)}` : 'There is no real stadium in town'}. One that fits the crowds would cost about ${formatMoney(round2(build.cost))}` })

  if (p.travel > 0.05 * p.revenue) points.push({ good: false, weight: p.travel, text: `It is about ${roundMiles(p.place.toLeague)} miles from most other clubs. Travel would take ${formatPercent(p.travel / rev)} of what the club brings in, and every other club has to make the trip too` })
  if (p.roadLoss > 0.02) points.push({ good: false, weight: p.roadLoss * rev * 1.5, text: `Road games are ${days(p.hours)} away each way. Playing a full schedule from there would wear the club out` })
  if (c.assistance > 0.15 * rev) points.push({ good: true, weight: c.assistance / 6, text: `The city puts in ${formatMoney(c.assistance)}, which gives the new owner a head start` })
  return { ...split(points), ...advise(c, city, near?.team ?? null) }
}

function advise(c: CityCase, city: string, near: Franchise | null): Pick<Reasons, 'verdict' | 'tone'> {
  const p = c.there
  if (p.tooClose && near) return { tone: 'bad', verdict: `${c.grade === 'never' ? 'Forget it' : 'I would look elsewhere'}. ${city} belongs to the ${clubName(near).trim()}, and there isn't room for another club.` }
  if (p.roadLoss > 0.25) return { tone: 'bad', verdict: `Not yet. ${city} is too far from everyone else for now. Look again when travel gets faster.` }
  switch (c.grade) {
    case 'great': return { tone: 'good', verdict: `Put a club here. ${city} would be one of the better markets in the league.` }
    case 'good': return { tone: 'good', verdict: `A good place for a club. Once it settles in, it should do about as well as most.` }
    case 'fair': return { tone: 'even', verdict: `It could work. ${city} would be one of the league's smaller markets, but a well-run club can live on it.` }
    case 'close': return { tone: 'even', verdict: `Risky. A club in ${city} would be scraping by for a long time.` }
    case 'never': return { tone: 'bad', verdict: `Absolutely not. ${city} is far too small for this league. The club would be playing to about ${about(p.crowd)} people and would go broke.` }
    default: return { tone: 'bad', verdict: `I would look elsewhere. A club in ${city} would struggle to pay its players.` }
  }
}

/** Every new club, read out for a headline: "Phoenix and Charlotte". */
export const cityList = (ids: string[]) => names(ids.map(cityName))
