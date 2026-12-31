import { arrivedIn, promiseOf } from '../league/arrival'
import { clubReach } from '../technology/transport'
import { getCity } from '@/data/cities'
import { allWorldData } from '@/data/world'
import { RELOCATION_ADVICE, VERDICT } from '@/data/relocation'
import type { Franchise, GameState, PendingDecision } from '@/types/game'
import { formatMoney, formatNumber, formatPercent } from '@/utils/format'
import { teamFullName, teamNickname } from '../league/teamNames'
import { franchiseFanCounts, groupEntries } from '../world/fans'
import { populationsAgo } from '../world/past'
import { leagueShares, milesBetween, prospectOf, type Prospect } from './outlook'
import { assistanceFor, lastMove, leavingCosts, moveBlocked, moveVenues, quoteMove, type MoveQuote } from './move'
import { openCities } from './places'

// Should a club move, and where? (Jeff, Dec 31.) Each city is judged by the same yardstick
// (outlook.ts); a move is judged by how much better the new city is, and how long that takes to
// earn back what the move costs and the lean years after it. The player gets the reasons in plain
// words, the biggest first, never a formula.

export type Verdict = 'strong' | 'fair' | 'no'
/** The same in finer steps, for the advice in words: from a chance not to miss to something nobody should try. */
export type Grade = 'great' | 'good' | 'fair' | 'close' | 'no' | 'never'

export interface MoveCase {
  teamId: string
  home: Prospect
  there: Prospect
  quote: MoveQuote
  /** A year's gain once settled. */
  gain: number
  /** Money missed while the new town warms to the club. */
  lean: number
  /** Years to earn it all back; Infinity when it never does. */
  payback: number
  verdict: Verdict
  grade: Grade
  /** For ranking: ten years of gain after the cost, as a share of the club's revenue at home. */
  score: number
}

/** Nation-wide figures to compare a city with. */
export interface Nation { football: number; growth: number }

export function nationNow(s: GameState): Nation {
  const ago = populationsAgo(s.world)
  let people = 0
  let fans = 0
  let then = 0
  for (const e of groupEntries(s.world)) {
    people += e.group.population
    fans += e.group.population * e.group.footballFanPct
    then += ago.get(e.key) ?? e.group.population
  }
  return { football: people > 0 ? fans / people : 0, growth: then > 0 ? people / then - 1 : 0 }
}

/** Everything worked out once for a state: the whole map takes a moment, so it is kept while nothing changes. */
interface Survey {
  nation: Nation
  shares: { metro: number; market: number }
  cities: string[]
  /** Each city with every club where it is now. */
  open: Map<string, Prospect>
  cases: Map<string, MoveCase[]>
  homes: Map<string, Prospect>
}
const surveys = new WeakMap<GameState, Survey>()
export function surveyOf(s: GameState): Survey {
  const hit = surveys.get(s)
  if (hit) return hit
  const shares = leagueShares(s)
  const cities = openCities(s)
  const made: Survey = { nation: nationNow(s), shares, cities, open: new Map(cities.map((c) => [c, prospectOf(s, c, undefined, shares)])), cases: new Map(), homes: new Map() }
  surveys.set(s, made)
  return made
}

export const homeOf = (s: GameState, v: Survey, team: Franchise): Prospect => {
  const hit = v.homes.get(team.id)
  if (hit) return hit
  const p = prospectOf(s, team.cityId, team.id, v.shares)
  v.homes.set(team.id, p)
  return p
}

/** Another club's presence only matters nearby, so far cities are the same whoever asks. */
const LOCAL = 200
function thereFor(s: GameState, v: Survey, team: Franchise, cityId: string): Prospect {
  const near = milesBetween(team.cityId, cityId) < LOCAL
  return (near ? undefined : v.open.get(cityId)) ?? prospectOf(s, cityId, team.id, v.shares)
}

function makeCase(s: GameState, v: Survey, team: Franchise, cityId: string, leaving: ReturnType<typeof leavingCosts>): MoveCase {
  const home = homeOf(s, v, team)
  const there = thereFor(s, v, team, cityId)
  const quote = quoteMove(s, team.id, cityId, assistanceFor(s, there, v.nation.football, v.nation.growth), leaving)
  // New territory is good for the whole league.
  const fresh = (there.place.nearest?.miles ?? 0) >= VERDICT.fresh.miles ? VERDICT.fresh.share * there.revenue : 0
  const gain = there.worth - home.worth + fresh
  const lean = VERDICT.lean * Math.max(0, there.revenue * (1 - there.newCrowd / Math.max(1, there.crowd)))
  const payback = gain > 0 ? Math.max(0, quote.net + lean) / gain : Infinity
  const share = gain / Math.max(1, home.revenue)
  const verdict: Verdict = there.tooClose ? 'no' : payback <= VERDICT.strong.payback && share >= VERDICT.strong.gain ? 'strong' : payback <= VERDICT.fair.payback && share >= VERDICT.fair.gain ? 'fair' : 'no'
  const G = VERDICT.grades
  const grade: Grade =
    verdict === 'strong' ? (payback <= G.great.payback && share >= G.great.gain ? 'great' : 'good')
    : verdict === 'fair' ? 'fair'
    : there.worth < G.never * home.worth || (there.tooClose && there.room < G.crowded) ? 'never'
    : !there.tooClose && gain > -G.close * Math.max(0, home.worth) ? 'close' : 'no'
  return { teamId: team.id, home, there, quote, gain, lean, payback, verdict, grade, score: (gain * 10 - quote.net - lean) / Math.max(1, home.revenue) }
}

const RANK: Record<Verdict, number> = { strong: 2, fair: 1, no: 0 }

/** Every city it could move to, best first. */
export function moveCases(s: GameState, teamId: string): MoveCase[] {
  const v = surveyOf(s)
  const hit = v.cases.get(teamId)
  if (hit) return hit
  const team = s.franchises.find((f) => f.id === teamId)
  if (!team || s.options.standardCities) return []
  const leaving = leavingCosts(s, teamId)
  const metro = s.world.cities[team.cityId]?.metro
  const list = v.cities.filter((c) => s.world.cities[c]!.metro !== metro).map((c) => makeCase(s, v, team, c, leaving))
    .sort((a, b) => RANK[b.verdict] - RANK[a.verdict] || b.score - a.score)
  v.cases.set(teamId, list)
  return list
}

/** One city, by any name in the list. */
export function moveCase(s: GameState, teamId: string, cityId: string): MoveCase | null {
  const metro = s.world.cities[cityId]?.metro
  return moveCases(s, teamId).find((c) => s.world.cities[c.there.cityId]?.metro === metro) ?? null
}

export const homeProspect = (s: GameState, teamId: string) => homeOf(s, surveyOf(s), s.franchises.find((f) => f.id === teamId)!)

/** Cities the game's own data treats as places for a club: when several towns share an area, one of these speaks for it. */
export const known = new Set(allWorldData().flatMap((d) => d.cities.map((c) => c.id)))

/** The map's suggestions: the best few, never on top of another club, never two next to each other. A close call may fill the list, and says so. */
export function suggestedCities(s: GameState, teamId: string): MoveCase[] {
  // Once travel is easy, a move across the bay reaches the same people: nothing to suggest.
  const from = s.franchises.find((f) => f.id === teamId)!.cityId
  const hop = (c: MoveCase) => clubReach(s) > VERDICT.apart && milesBetween(from, c.there.cityId) < VERDICT.apart
  const all = moveCases(s, teamId).filter((c) => !hop(c) && !c.there.tooClose && c.there.room >= VERDICT.roomy && (c.verdict !== 'no' || c.grade === 'close'))
  const out: MoveCase[] = []
  const near = (a: MoveCase, b: MoveCase) => milesBetween(a.there.cityId, b.there.cityId) < VERDICT.apart
  for (const c of all) {
    if (out.some((x) => near(x, c)) || (c.verdict === 'no' && out.length >= VERDICT.enough)) continue
    // Of several towns in one area, the one people know, then the biggest, unless the best of them is clearly better.
    const main = all.filter((x) => near(x, c) && x.verdict === c.verdict && x.there.worth >= 0.6 * c.there.worth && !out.some((y) => near(x, y)))
      .sort((a, b) => Number(known.has(b.there.cityId)) - Number(known.has(a.there.cityId)) || b.there.place.city.now - a.there.place.city.now)[0] ?? c
    out.push(main)
    if (out.length >= VERDICT.suggestions) break
  }
  return out
}

export interface ClubReview { team: Franchise; best: MoveCase | null; /** 'strong' only for the league's leading cases. */ verdict: Verdict }

/** The league's clubs, the owner's first, then those with the best reason to move. */
export function reviewClubs(s: GameState): ClubReview[] {
  // Not everyone can have the same new city: the club with the most to gain has first claim on it,
  // and the others are judged by what is left.
  const taken: string[] = []
  const order = s.franchises.map((team) => ({ team, cases: suggestedCities(s, team.id) })).sort((a, b) => (b.cases[0]?.score ?? -9) - (a.cases[0]?.score ?? -9))
  const all = order.map(({ team, cases }) => {
    const best = cases.find((c) => c.verdict !== 'no' && taken.every((t) => milesBetween(t, c.there.cityId) >= VERDICT.apart)) ?? null
    // The owner's own club is judged for itself, and doesn't hold a city it may never ask for.
    if (team.id === s.userFranchiseId) return { team, best: cases[0] && cases[0].verdict !== 'no' ? cases[0] : null }
    if (best) taken.push(best.there.cityId)
    return { team, best }
  })
  const leading = all.flatMap((x) => (x.team.id !== s.userFranchiseId && x.best?.verdict === 'strong' ? [x.best] : [])).sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.round(all.length * VERDICT.leading)))
  return all
    .map((x): ClubReview => ({ ...x, verdict: x.best?.verdict === 'strong' && !leading.includes(x.best) && x.team.id !== s.userFranchiseId ? 'fair' : (x.best?.verdict ?? 'no') }))
    .sort((a, b) => Number(b.team.id === s.userFranchiseId) - Number(a.team.id === s.userFranchiseId) || RANK[b.verdict] - RANK[a.verdict] || (b.best?.score ?? 0) - (a.best?.score ?? 0))
}

// ---- In words ----

export interface Reasons { pros: string[]; cons: string[]; verdict: string; tone: 'good' | 'even' | 'bad' }
export interface Point { good: boolean; weight: number; text: string }

export const about = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 10_000 ? `${Math.round(n / 1000)}K` : formatNumber(Math.round(n / 100) * 100))
export const roundMiles = (n: number) => formatNumber(n >= 500 ? Math.round(n / 100) * 100 : Math.round(n / 10) * 10)
const cityName = (id: string) => getCity(id).name
/** "Boston Carabins", with its city for a club that goes by another name: nobody knows a league's mascots by heart (Jeff, Dec 31). */
export const clubName = (t: Franchise) => (t.name === cityName(t.cityId) ? teamFullName(t) : `${teamFullName(t)} (${cityName(t.cityId)})`)
const nearby = (p: Prospect) => [...p.place.here, ...p.place.inMarket]
export const names = (list: string[]) => (list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
export const clubsNear = (s: GameState, p: Prospect) => names(nearby(p).slice(0, 3).map((c) => `the ${clubName(c.team)}`)) + (nearby(p).length > 3 ? ' and others' : '')
export const split = (points: Point[]) => {
  const list = points.filter((p) => p.weight > 0).sort((a, b) => b.weight - a.weight)
  return { pros: list.filter((p) => p.good).slice(0, 5).map((p) => p.text), cons: list.filter((p) => !p.good).slice(0, 5).map((p) => p.text) }
}

/** What both kinds of page say about a place: football country, growth, rivals. `rev` weighs them against each other. */
export function common(s: GameState, p: Prospect, nation: Nation, rev: number): Point[] {
  const out: Point[] = []
  const { place } = p
  const keen = nation.football > 0 ? place.football.marketPct / nation.football : 1
  const city = cityName(p.cityId)
  if (keen >= 1.12) out.push({ good: true, weight: (keen - 1) * rev, text: `${city} is football country: ${formatPercent(place.football.marketPct)} of the people around it follow the game, against ${formatPercent(nation.football)} nationwide` })
  else if (keen <= 0.88) out.push({ good: false, weight: (1 - keen) * rev, text: `Not many people here care about football yet: ${formatPercent(place.football.marketPct)}, against ${formatPercent(nation.football)} nationwide` })
  const faster = place.market.pct - nation.growth
  if (place.market.pct < -0.01) out.push({ good: false, weight: (0.2 - place.market.pct) * rev, text: `The area is losing people: ${about(-place.market.added)} fewer than ten years ago` })
  else if (faster >= 0.05) out.push({ good: true, weight: faster * rev, text: `It is growing quickly: ${about(place.market.added)} more people than ten years ago, up ${formatPercent(place.market.pct)}` })
  else if (faster <= -0.05) out.push({ good: false, weight: -faster * rev, text: `It isn't growing as fast as the rest of the country: up ${formatPercent(place.market.pct)} in ten years, against ${formatPercent(nation.growth)}` })
  if (place.here.length) out.push({ good: false, weight: 0.6 * rev * place.here.length, text: `${place.here.length === 1 ? 'Another club already plays' : `${place.here.length} other clubs already play`} in town: ${names(place.here.map((c) => `the ${clubName(c.team)}`))}. They would share the same fans` })
  else if (place.inMarket.length && p.room >= 0.95) out.push({ good: false, weight: 0.25 * rev * place.inMarket.length, text: `It shares its market with ${clubsNear(s, p)}` })
  if (place.pull < 0.75 && place.bigger) out.push({ good: false, weight: 0.6 * (1 - place.pull) * rev, text: `It is a small place in the shadow of ${cityName(place.bigger)}. Most of the people around it look there first` })
  if (place.strength >= 112) out.push({ good: true, weight: (place.strength / 100 - 1) * rev, text: 'People here have more money to spend than most' })
  else if (place.strength <= 88) out.push({ good: false, weight: (1 - place.strength / 100) * rev, text: 'People here have less money to spend than most' })
  return out
}

/** People for a club to draw on: a town in a big city's shadow has few of the area's people to itself. */
export const own = (p: Prospect) => p.place.city.now + (p.place.market.now - p.place.city.now) * p.place.pull

/** The club where it is. */
export function homeReasons(s: GameState, teamId: string): Reasons {
  const v = surveyOf(s)
  const team = s.franchises.find((f) => f.id === teamId)!
  const home = homeOf(s, v, team)
  const best = suggestedCities(s, teamId)[0]
  const city = cityName(team.cityId)
  const rev = home.revenue
  const points = common(s, home, v.nation, rev)
  const others = s.franchises.filter((f) => f.id !== teamId).map((f) => homeOf(s, v, f))
  const middle = (f: (p: Prospect) => number) => others.map(f).sort((a, b) => a - b)[Math.floor(others.length / 2)] ?? 0
  const size = middle(own)
  const here = own(home)
  if (size && here < size * 0.7) points.push({ good: false, weight: (1 - here / size) * rev, text: `It is a small market: about ${about(here)} people for the club to draw on, where most clubs have ${about(size)}` })
  else if (size && here > size * 1.4) points.push({ good: true, weight: Math.min(1, here / size - 1) * rev, text: `It is a big market: about ${about(here)} people for the club to draw on, where most clubs have ${about(size)}` })
  const town = middle((p) => p.place.city.now)
  if (town && home.place.city.now < town * 0.5) points.push({ good: false, weight: 0.35 * rev, text: `${city} itself isn't a very large city: ${about(home.place.city.now)} people` })
  if (!nearby(home).length && home.place.nearest && home.place.nearest.miles >= 100) points.push({ good: true, weight: 0.15 * rev, text: `No other club is within ${roundMiles(home.place.nearest.miles)} miles` })

  const fans = franchiseFanCounts(s.world, team)
  const local = fans.metro.casual + fans.metro.dieHard + fans.market.casual + fans.market.dieHard
  const since = lastMove(team)?.year ?? team.establishedYear ?? team.foundedYear
  const years = s.clock.leagueYear - since
  if (local > 0) points.push({ good: true, weight: Math.min(0.5, 0.03 * years + 0.05) * rev, text: years >= 5 ? `After ${years} years here, the ${teamNickname(team)} have ${about(local)} local fans, and nearly all of them would be lost by leaving` : `The ${teamNickname(team)} have ${about(local)} local fans, who would be lost by leaving` })
  if (years >= 10) points.push({ good: true, weight: 0.08 * rev, text: 'Moving would turn fans away all over the country, not just here' })
  const trip = middle((p) => p.place.toLeague)
  if (trip && home.place.toLeague < trip * 0.8 && home.travel + home.roadLoss * rev > 0) points.push({ good: true, weight: (home.travel * trip) / Math.max(1, home.place.toLeague) - home.travel, text: 'It is a short trip to most other clubs, which saves on travel' })
  else if (trip && home.place.toLeague > trip * 1.4) points.push({ good: false, weight: home.travel + home.roadLoss * rev, text: `It is a long way from most clubs, about ${roundMiles(home.place.toLeague)} miles` })
  const last = promiseOf(team)
  if (last && last.stayUntil > s.clock.leagueYear && last.assistance > 0) points.push({ good: true, weight: 0.3 * rev, text: `The club took ${formatMoney(last.assistance)} from the city and promised to stay until ${last.stayUntil}. Leaving early means paying part of it back` })

  const lists = split(points)
  if (s.options.standardCities) return { ...lists, verdict: `Stay in ${city}. With standardized cities, every town is worth the same.`, tone: 'good' }
  const review = reviewClubs(s).find((r) => r.team.id === teamId)!
  if (best && best.verdict !== 'no' && review.verdict === 'no') return { ...lists, verdict: `${city} will do for now. Other clubs have more to gain from moving.`, tone: 'even' }
  if (best?.verdict === 'strong' && review.verdict === 'strong') return { ...lists, verdict: `Think hard about moving the club out of ${city}. ${cityName(best.there.cityId)} looks like the best place to go.`, tone: 'bad' }
  if (best && best.verdict !== 'no') return { ...lists, verdict: `${city} will do, but ${cityName(best.there.cityId)} is worth a look.`, tone: 'even' }
  return { ...lists, verdict: `Stay in ${city}.`, tone: 'good' }
}

/** A city it could move to. The reasons compare it with staying: what is true of any new town says little. */
export function moveReasons(s: GameState, c: MoveCase): Reasons {
  const v = surveyOf(s)
  const { there: p, home, quote } = c
  const team = s.franchises.find((f) => f.id === c.teamId)!
  const [city, from] = [cityName(p.cityId), cityName(home.cityId)]
  const rev = Math.max(home.revenue, p.revenue)
  const points = common(s, p, v.nation, p.revenue)

  // Other clubs, near or far.
  const near = p.place.nearest
  if (p.room < 0.95 && near && !p.place.here.length) points.push({ good: false, weight: (1 - p.room) * rev * (p.tooClose ? 3 : 1), text: p.tooClose ? `The ${clubName(near.team)} are only ${roundMiles(near.miles)} miles away. This is their territory` : `Many people here already follow the ${clubName(near.team)}, ${roundMiles(near.miles)} miles away` })
  else if (!nearby(p).length && near) points.push({ good: true, weight: 0.2 * p.revenue, text: `The nearest club, the ${clubName(near.team)}, is ${roundMiles(near.miles)} miles away, so the club would have the area to itself` })

  // People: against home, and against the league.
  const [now, then] = [own(p) * p.room, own(home) * home.room]
  if (now > then * 1.15) points.push({ good: true, weight: Math.min(3, now / then - 1) * home.revenue, text: `${now > then * 2 ? 'Far more' : 'More'} people to draw on: about ${about(now)}, against ${about(then)} in ${from}` })
  else if (now < then * 0.87) points.push({ good: false, weight: (1 - now / then) * rev * 1.5, text: `${now < then * 0.4 ? 'Far fewer' : 'Fewer'} people to draw on: about ${about(now)}, against ${about(then)} in ${from}` })
  const sizes = s.franchises.filter((f) => f.id !== c.teamId).map((f) => { const h = homeOf(s, v, f); return own(h) * h.room }).sort((a, b) => a - b)
  const smaller = sizes.filter((x) => x < now).length
  if (sizes.length >= 6 && smaller < sizes.length * 0.2) points.push({ good: false, weight: 0.35 * rev, text: smaller ? `It would still be one of the smallest markets in the league: only ${smaller} ${smaller === 1 ? 'club has' : 'clubs have'} fewer people to draw on` : 'It would be the smallest market in the league' })
  if (p.place.football.market * p.room >= home.place.football.market * 1.1) points.push({ good: true, weight: 0.3 * p.revenue, text: `About ${about(p.place.football.market)} football fans live in the area` })

  // What it comes to: crowds and money once settled, and what it takes to get there.
  const crowd = p.crowd / Math.max(1, home.crowd)
  if (crowd < 0.85) points.push({ good: false, weight: (1 - crowd) * rev * 2, text: `Crowds would be smaller: about ${about(p.crowd)} once the club has settled in, where ${from} can give it ${about(home.crowd)}` })
  else if (crowd < 1.2) points.push({ good: false, weight: 0.6 * rev, text: `Crowds would be ${crowd > 1.03 ? 'only a little' : 'no'} better than in ${from}: about ${about(p.crowd)} once the club has settled in, against ${about(home.crowd)}` })
  const cost = quote.net + c.lean
  if (c.gain > 0 && c.verdict !== 'strong' && cost > 0) points.push({ good: false, weight: Math.min(2, c.payback / 12) * 0.5 * rev, text: `Counting the lean first years, the move would cost about ${formatMoney(round2(cost))}, to bring in about ${formatMoney(round2(c.gain))} more a year` })
  points.push({ good: false, weight: (c.lean + quote.cost) / (c.verdict === 'no' ? 40 : 12), text: `It takes years to win over a new town. Expect crowds of about ${about(p.newCrowd)} at first` })

  // Somewhere to play.
  const venues = p.tooClose ? [] : moveVenues(s, team, p.cityId, p.crowd)
  const best = venues.filter((x) => x.id.startsWith('real-')).sort((a, b) => b.stadium.capacity - a.stadium.capacity)[0]
  const build = venues.find((x) => x.id.startsWith('build-'))
  if (best && best.stadium.capacity >= p.crowd * 0.85) points.push({ good: true, weight: 0.12 * rev, text: `${best.label} is standing there, with ${formatNumber(best.stadium.capacity)} seats` })
  else if (p.crowd > 1_000 && build) points.push({ good: false, weight: 0.3 * rev, text: `${best ? `${best.label} only holds ${formatNumber(best.stadium.capacity)}` : 'There is no real stadium in town'}. One that fits the crowds would cost about ${formatMoney(round2(build.cost))}` })

  // The road, when it still matters.
  if (p.place.toLeague > home.place.toLeague * 1.3 && p.travel > 0.02 * p.revenue) points.push({ good: false, weight: p.travel - home.travel + 0.02 * p.revenue, text: `It is about ${roundMiles(p.place.toLeague)} miles from most other clubs. Travel would cost about ${formatMoney(Math.round(p.travel))} a year, ${formatPercent(p.travel / Math.max(1, p.revenue))} of what the club could bring in there` })
  else if (p.place.toLeague < home.place.toLeague * 0.75 && home.travel > 0.02 * home.revenue) points.push({ good: true, weight: home.travel - p.travel + 0.02 * p.revenue, text: 'It is closer to the other clubs, which saves on travel' })
  if (p.roadLoss > 0.02) points.push({ good: false, weight: p.roadLoss * p.revenue * 1.5, text: `Road games are ${days(p.hours)} away each way. Playing a full schedule from there would wear the club out` })

  const covers = quote.assistance / Math.max(1, quote.cost)
  if (quote.assistance > 0) points.push({ good: covers >= 0.25, weight: covers >= 0.25 ? quote.assistance / 8 : 0.03 * rev, text: covers >= 0.25 ? `The city offers ${formatMoney(quote.assistance)} to help with the move or a new stadium` : `The city can only offer ${formatMoney(quote.assistance)}, a small part of what the move costs` })

  return { ...split(points), ...advise(c, city, from, near?.team ?? null) }
}

/** The last word, as strong as the case is. */
function advise(c: MoveCase, city: string, from: string, near: Franchise | null): Pick<Reasons, 'verdict' | 'tone'> {
  const p = c.there
  const n = Math.max(1, Math.round(c.payback))
  const years = `${n} ${n === 1 ? 'year' : 'years'}`
  if (c.grade === 'great') return { tone: 'good', verdict: `Go. Chances like ${city} don't come along often, and it should pay for itself in about ${years}.` }
  if (c.grade === 'good') return { tone: 'good', verdict: `A good move. ${city} is a clear step up from ${from}, and should pay for itself in about ${years}.` }
  if (c.grade === 'fair') return { tone: 'even', verdict: `Worth considering, if you can wait. ${city} is better than ${from}, but it would take about ${years} to pay for itself.` }
  if (p.tooClose && near) return { tone: 'bad', verdict: `${c.grade === 'never' ? 'Forget it' : 'I would advise against it'}. ${city} belongs to the ${clubName(near)}, and there isn't room for another club.` }
  if (p.roadLoss > 0.25) return { tone: 'bad', verdict: `Not yet. ${city} is too far from everyone else for now. Look again when travel gets faster.` }
  if (c.grade === 'close') return { tone: 'even', verdict: `A close call, but I would stay. ${city} could support a club about as well as ${from} does. That isn't enough to give up the fans you have and pay for a move.` }
  if (c.grade === 'never') return { tone: 'bad', verdict: p.crowd < c.home.crowd * 0.2 ? `Absolutely not. ${city} is far too small for this league. The club would be playing to about ${about(p.crowd)} people and would go broke.` : `A terrible idea. ${city} would bring in a fraction of what ${from} does.` }
  return { tone: 'bad', verdict: `I would advise against it. ${city} could have a club one day, but this one would do ${p.worth < c.home.worth * 0.65 ? 'much worse' : 'worse'} there than in ${from}.` }
}

/** Two figures, for sums that are only estimates. */
export const round2 = (v: number) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, Math.abs(v)))) - 1); return Math.round(v / k) * k }
export const days = (hours: number) => { const d = hours / 24; return d < 1.75 ? 'more than a day' : `about ${Math.round(d)} days` }


// ---- The New Year suggestion ----

const ANY = 'relocation'
const forClub = (id: string) => `relocation:${id}`

/** At most one club a year that clearly should think about moving, as an optional item for the owner's attention. */
export function adviseRelocation(s: GameState): GameState {
  const year = s.clock.leagueYear
  if (s.options.standardCities || s.decisions.some((d) => d.kind === 'relocationAdvice')) return s
  const cool = s.events.suggestionCooldowns
  if ((cool[ANY] ?? 0) > year) return s
  const settled = (f: Franchise) => {
    const since = arrivedIn(f)
    const seasons = since === undefined ? f.seasons.length : f.seasons.filter((x) => x.year >= since).length
    return seasons >= RELOCATION_ADVICE.settled && (cool[forClub(f.id)] ?? 0) <= year && !moveBlocked(s, f.id)
  }
  // A club that couldn't pay for it isn't put forward.
  const canPay = (c: MoveCase) => (s.finances[c.teamId]?.cash ?? 0) - c.quote.net > -0.5 * c.home.revenue
  const pick = s.franchises.filter(settled).map((f) => suggestedCities(s, f.id)[0]).filter((c): c is MoveCase => c?.verdict === 'strong' && canPay(c)).sort((a, b) => b.score - a.score)[0]
  if (!pick) return s
  const decision: PendingDecision = {
    id: `relocation-${year}-${pick.teamId}`, kind: 'relocationAdvice', mandatory: false, createdOn: s.clock.date, expiresOn: s.yearPlan?.phases.FreeAgency.start,
    refs: { teamId: pick.teamId, cityId: pick.there.cityId },
  }
  return {
    ...s,
    decisions: [...s.decisions, decision],
    events: { ...s.events, suggestionCooldowns: { ...cool, [ANY]: year + RELOCATION_ADVICE.any, [forClub(pick.teamId)]: year + RELOCATION_ADVICE.sameClub } },
  }
}

/** The New Year is over: clubs can't move any more. */
export const dropRelocationAdvice = (s: GameState): GameState =>
  s.decisions.some((d) => d.kind === 'relocationAdvice') ? { ...s, decisions: s.decisions.filter((d) => d.kind !== 'relocationAdvice') } : s

export function adviceText(s: GameState, d: PendingDecision): string {
  const team = s.franchises.find((f) => f.id === d.refs.teamId)
  if (!team) return 'A club should think about moving.'
  const [from, to] = [cityName(team.cityId), cityName(String(d.refs.cityId))]
  return team.id === s.userFranchiseId ? `Your club may have outgrown ${from}. ${to} looks like a better home.` : `The ${clubName(team)} may do better in ${to}.`
}
