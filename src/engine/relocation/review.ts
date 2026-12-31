import { getCity } from '@/data/cities'
import { RELOCATION_ADVICE, VERDICT } from '@/data/relocation'
import type { Franchise, GameState, PendingDecision } from '@/types/game'
import { formatMoney, formatNumber, formatPercent } from '@/utils/format'
import { teamNickname, teamShortName } from '../league/teamNames'
import { franchiseFanCounts, groupEntries } from '../world/fans'
import { populationsAgo } from '../world/past'
import { leagueShares, milesBetween, prospectOf, type Prospect } from './outlook'
import { assistanceFor, lastMove, leavingCosts, moveBlocked, quoteMove, type MoveQuote } from './move'
import { openCities } from './places'

// Should a club move, and where? (Jeff, Dec 31.) Each city is judged by the same yardstick
// (outlook.ts); a move is judged by how much better the new city is, and how long that takes to
// earn back what the move costs and the lean years after it. The player gets the reasons in plain
// words, the biggest first, never a formula.

export type Verdict = 'strong' | 'fair' | 'no'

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
function surveyOf(s: GameState): Survey {
  const hit = surveys.get(s)
  if (hit) return hit
  const shares = leagueShares(s)
  const cities = openCities(s)
  const made: Survey = { nation: nationNow(s), shares, cities, open: new Map(cities.map((c) => [c, prospectOf(s, c, undefined, shares)])), cases: new Map(), homes: new Map() }
  surveys.set(s, made)
  return made
}

const homeOf = (s: GameState, v: Survey, team: Franchise): Prospect => {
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
  // Moving in on another club's town costs that club, and the league doesn't gain by it.
  const taken = (VERDICT.crowding.town * Math.min(2, there.place.here.length) + VERDICT.crowding.area * there.place.inMarket.filter((c) => c.team.id !== team.id).length) * there.revenue
  const gain = there.worth - home.worth - taken
  const lean = VERDICT.lean * Math.max(0, there.revenue * (1 - there.newCrowd / Math.max(1, there.crowd)))
  const payback = gain > 0 ? Math.max(0, quote.net + lean) / gain : Infinity
  const share = gain / Math.max(1, home.revenue)
  const verdict: Verdict = payback <= VERDICT.strong.payback && share >= VERDICT.strong.gain ? 'strong' : payback <= VERDICT.fair.payback && share >= VERDICT.fair.gain ? 'fair' : 'no'
  return { teamId: team.id, home, there, quote, gain, lean, payback, verdict, score: (gain * 10 - quote.net - lean) / Math.max(1, home.revenue) }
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

/** The map's suggestions: the best few, never two next to each other. */
export function suggestedCities(s: GameState, teamId: string): MoveCase[] {
  const all = moveCases(s, teamId).filter((c) => c.gain > 0)
  const out: MoveCase[] = []
  const near = (a: MoveCase, b: MoveCase) => milesBetween(a.there.cityId, b.there.cityId) < VERDICT.apart
  for (const c of all) {
    if (out.some((x) => near(x, c))) continue
    // Of several towns in one area, the main city, unless the best of them is clearly better.
    const main = all.filter((x) => near(x, c) && x.verdict === c.verdict && x.gain >= 0.7 * c.gain && !out.some((y) => near(x, y))).sort((a, b) => b.there.place.city.now - a.there.place.city.now)[0] ?? c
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
interface Point { good: boolean; weight: number; text: string }

const about = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 10_000 ? `${Math.round(n / 1000)}K` : formatNumber(Math.round(n / 100) * 100))
const roundMiles = (n: number) => formatNumber(n >= 200 ? Math.round(n / 100) * 100 : Math.round(n / 10) * 10)
const cityName = (id: string) => getCity(id).name
const nearby = (p: Prospect) => [...p.place.here, ...p.place.inMarket]
const names = (list: string[]) => (list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
const clubsNear = (s: GameState, p: Prospect) => names(nearby(p).slice(0, 3).map((c) => `the ${teamNickname(c.team)}`)) + (nearby(p).length > 3 ? ' and others' : '')
const split = (points: Point[]) => {
  const list = points.filter((p) => p.weight > 0).sort((a, b) => b.weight - a.weight)
  return { pros: list.filter((p) => p.good).slice(0, 5).map((p) => p.text), cons: list.filter((p) => !p.good).slice(0, 5).map((p) => p.text) }
}

/** What both kinds of page say about a place: football country, growth, rivals. `rev` weighs them against each other. */
function common(s: GameState, p: Prospect, nation: Nation, rev: number): Point[] {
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
  if (place.here.length) out.push({ good: false, weight: 0.6 * rev * place.here.length, text: `${place.here.length === 1 ? 'Another club already plays' : `${place.here.length} other clubs already play`} in town: ${names(place.here.map((c) => `the ${teamNickname(c.team)}`))}. They would share the same fans` })
  else if (place.inMarket.length) out.push({ good: false, weight: 0.25 * rev * place.inMarket.length, text: `It shares its market with ${clubsNear(s, p)}` })
  if (place.pull < 0.75 && place.bigger) out.push({ good: false, weight: 0.6 * (1 - place.pull) * rev, text: `It is a small place in the shadow of ${cityName(place.bigger)}. Most of the people around it look there first` })
  if (place.strength >= 112) out.push({ good: true, weight: (place.strength / 100 - 1) * rev, text: 'People here have more money to spend than most' })
  else if (place.strength <= 88) out.push({ good: false, weight: (1 - place.strength / 100) * rev, text: 'People here have less money to spend than most' })
  return out
}

/** People for a club to draw on: a town in a big city's shadow has few of the area's people to itself. */
const own = (p: Prospect) => p.place.city.now + (p.place.market.now - p.place.city.now) * p.place.pull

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
  const last = lastMove(team)
  if (last && last.stayUntil > s.clock.leagueYear && last.assistance > 0) points.push({ good: true, weight: 0.3 * rev, text: `The club took ${formatMoney(last.assistance)} from the city and promised to stay until ${last.stayUntil}. Leaving early means paying part of it back` })

  const lists = split(points)
  if (s.options.standardCities) return { ...lists, verdict: `Stay in ${city}. With standardized cities, every town is worth the same.`, tone: 'good' }
  const review = reviewClubs(s).find((r) => r.team.id === teamId)!
  if (best && best.verdict !== 'no' && review.verdict === 'no') return { ...lists, verdict: `${city} will do for now. Other clubs have more to gain from moving.`, tone: 'even' }
  if (best?.verdict === 'strong' && review.verdict === 'strong') return { ...lists, verdict: `Think hard about moving the club out of ${city}. ${cityName(best.there.cityId)} looks like the best place to go.`, tone: 'bad' }
  if (best && best.verdict !== 'no') return { ...lists, verdict: `${city} will do, but ${cityName(best.there.cityId)} is worth a look.`, tone: 'even' }
  return { ...lists, verdict: `Stay in ${city}.`, tone: 'good' }
}

/** A city it could move to. */
export function moveReasons(s: GameState, c: MoveCase): Reasons {
  const v = surveyOf(s)
  const { there: p, home, quote } = c
  const city = cityName(p.cityId)
  const from = cityName(home.cityId)
  const rev = Math.max(home.revenue, p.revenue)
  const points = common(s, p, v.nation, p.revenue)
  const [now, then] = [own(p), own(home)]
  if (now > then * 1.15) points.push({ good: true, weight: Math.min(3, now / then - 1) * home.revenue, text: `${now > then * 2 ? 'Far more' : 'More'} people to draw on: about ${about(now)}, against ${about(then)} in ${from}` })
  else if (now < then * 0.87) points.push({ good: false, weight: (1 - now / then) * rev, text: `Fewer people to draw on: about ${about(now)}, against ${about(then)} in ${from}` })
  const near = p.place.nearest
  if (!nearby(p).length && near) points.push({ good: true, weight: 0.2 * p.revenue, text: near.miles >= 100 ? `There is no other club within ${roundMiles(near.miles)} miles` : `No other club shares the area, though the ${teamNickname(near.team)} are ${roundMiles(near.miles)} miles away` })
  if (p.place.football.market >= home.place.football.market * 1.1) points.push({ good: true, weight: 0.3 * p.revenue, text: `About ${about(p.place.football.market)} football fans live in the area` })

  // The road: miles, money and days.
  if (p.place.toLeague > home.place.toLeague * 1.3) points.push({ good: false, weight: p.travel - home.travel + 0.02 * p.revenue, text: `It is about ${roundMiles(p.place.toLeague)} miles from most other clubs. ${p.travel < 0.02 * p.revenue ? 'These days the travel is only a small expense' : `Travel would cost about ${formatMoney(Math.round(p.travel))} a year, ${formatPercent(p.travel / Math.max(1, p.revenue))} of what the club could bring in there`}` })
  else if (p.place.toLeague < home.place.toLeague * 0.75) points.push({ good: true, weight: home.travel - p.travel + 0.02 * p.revenue, text: 'It is closer to the other clubs, which saves on travel' })
  if (p.roadLoss > 0.02) points.push({ good: false, weight: p.roadLoss * p.revenue * 1.5, text: `Road games are ${days(p.hours)} away each way. Playing a full schedule from there would wear the club out` })

  points.push({ good: false, weight: (c.lean + quote.cost) / 10, text: `Few people here know the ${nick(s, c.teamId)}. Expect crowds of about ${about(p.newCrowd)} at first, against ${about(p.crowd)} once the town takes to them` })
  const covers = quote.assistance / Math.max(1, quote.cost)
  if (quote.assistance > 0) points.push({ good: covers >= 0.25, weight: covers >= 0.25 ? quote.assistance / 8 : 0.03 * rev, text: covers >= 0.25 ? `The city offers ${formatMoney(quote.assistance)} to help with the move or a new stadium` : `The city can only offer ${formatMoney(quote.assistance)}, a small part of what the move costs` })

  const lists = split(points)
  const years = Math.max(1, Math.round(c.payback))
  if (c.verdict === 'strong') return { ...lists, verdict: `A good move. It should pay for itself in about ${years} ${years === 1 ? 'year' : 'years'}.`, tone: 'good' }
  if (c.verdict === 'fair') return { ...lists, verdict: `Worth considering, if you can wait: it would take about ${years} years to pay for itself.`, tone: 'even' }
  const why = p.roadLoss > 0.25 ? ' It is too far away for now.' : c.gain <= 0 ? ` It wouldn't bring in more than ${from} does.` : c.payback > 40 ? ' It would hardly ever pay for itself.' : c.payback > VERDICT.fair.payback ? ` It would take about ${years} years to pay for itself.` : ' The gain is too small for the trouble.'
  return { ...lists, verdict: `I would advise against moving to ${city} right now.${why}`, tone: 'bad' }
}

const nick = (s: GameState, id: string) => teamNickname(s.franchises.find((f) => f.id === id)!)
const days = (hours: number) => { const d = hours / 24; return d < 1.75 ? 'more than a day' : `about ${Math.round(d)} days` }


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
    const since = lastMove(f)?.year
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
  return team.id === s.userFranchiseId ? `Your club may have outgrown ${from}. ${to} looks like a better home.` : `The ${teamShortName(s, team)} ${team.mascot} may do better in ${to} than in ${from}.`
}
