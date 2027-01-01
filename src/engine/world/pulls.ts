import { CASUAL_FANS, FOOTBALL_SHARE, FRANCHISE_FANS, LEAGUE_INTEREST, SPORTS_INTEREST, type FanLevel } from '@/data/popularity'
import { getCity } from '@/data/cities'
import { PULLS } from '@/data/popularityPulls'
import type { Franchise, GameState } from '@/types/game'
import type { EnjoymentPart } from '@/types/world'
import { formatNumber, formatPercent } from '@/utils/format'
import { marketingStrength } from '../finance/estimators'
import { activeAgreements } from '../finance/media'
import { activeLeagueAgreements } from '../finance/league/media'
import { teamFullName } from '../league/teamNames'
import { ruleAdjustments } from '../rules/effects'
import { fansOf } from '../season/progress'
import { eventEnds, interestFor } from './events'
import { affiliatedPct, groupEntries, groupsByLevel, rivalsNear, type GroupEntry } from './fans'
import { populationsAgo, YEARS_KEPT } from './past'
import { audienceOf, drawsOf, fameScore, franchiseAudience, franchiseExposure, inSeasonPerformance, novelty, weekPopularity, winPct, type Draw } from './popularity'

// Why popularity is rising or falling (Jeff, Dec 31), said the way an owner would hear it. Nothing
// here is a guess: each reason is what the popularity step itself does with things as they stand,
// against the same year with that one thing ordinary. Its size is fans won or lost in a year, as a
// share of the fans there are now.

export interface Pull {
  text: string
  /** Yearly, as a share of today's fans. Above 0 helps, below hurts. */
  effect: number
}
export interface Pulls { good: Pull[]; bad: Pull[] }

/** A year is judged from one small step of it, as things stand: a whole year at once overshoots where a league is nearly full. */
const STEPS = 50

const LEVELS: FanLevel[] = ['metro', 'market', 'national']
const total = (x: Record<FanLevel, number>) => LEVELS.reduce((t, l) => t + x[l], 0)
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : formatNumber(n >= 1e4 ? Math.round(n / 1e3) * 1e3 : Math.round(n / 100) * 100))

/** Biggest first, without the ones too small to notice. */
function sorted(all: Pull[]): Pulls {
  const big = all.filter((p) => Math.abs(p.effect) >= PULLS.least).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
  return { good: big.filter((p) => p.effect > 0).slice(0, PULLS.most), bad: big.filter((p) => p.effect < 0).slice(0, PULLS.most) }
}

/** How fast an area's people are growing in number, each part of it counted by `of` who live there. */
function growthOf(s: GameState, entries: GroupEntry[], of: (e: GroupEntry) => number): number {
  const then = populationsAgo(s.world, YEARS_KEPT)
  let grown = 0
  let all = 0
  for (const e of entries) {
    const before = then.get(e.key) ?? 0
    const n = e.group.population * of(e)
    if (before <= 0 || n <= 0) continue
    grown += n * ((e.group.population / before) ** (1 / YEARS_KEPT) - 1)
    all += n
  }
  return all > 0 ? grown / all : 0
}

// ---- A franchise ----

const MEDIA_WORDS: Record<string, string> = { newspaper: 'newspaper', radio: 'radio', television: 'television', cable: 'cable', internet: 'internet', streaming: 'streaming' }

export function franchisePulls(s: GameState, teamId: string): Pulls {
  const team = s.franchises.find((f) => f.id === teamId)
  if (!team) return { good: [], bad: [] }
  const year = s.clock.leagueYear
  const fin = s.finances[teamId]
  const a = franchiseAudience(s.world, s.franchises, team)
  const casual = { metro: a.metro.casual, market: a.market.casual, national: a.national.casual }
  const fans = total(casual) + a.metro.dieHard + a.market.dieHard + a.national.dieHard
  if (fans <= 0) return { good: [], bad: [] }

  // A year of the real thing, as matters stand, and what it brings at each level.
  const totals = s.season?.year === year ? s.season.standings[teamId] : undefined
  const perf = inSeasonPerformance(team, totals, year)
  const blackout = ruleAdjustments(s).localTvExposure
  const exposure = franchiseExposure(s, fin, year, blackout)
  const C = CASUAL_FANS
  const leaving = (level: FanLevel) => Math.min(C.attritionLimits[1], Math.max(C.attritionLimits[0], (C.attrition * (1 - C.performanceSensitivity * perf.season)) / (1 + C.exposureRetention * exposure[level])))
  const next = weekPopularity(s, 0, STEPS)
  const b = franchiseAudience(next.world, next.teams, next.teams.find((f) => f.id === teamId)!)
  const draws = drawsOf(s, team, exposure, perf, fameScore(s, teamId))
  const gain = { metro: 0, market: 0, national: 0 }
  const plain = { metro: 0, market: 0, national: 0 }
  const mkt = marketingStrength(fin?.policies.marketing ?? 50)
  const fresh = novelty(team)
  for (const l of LEVELS) {
    gain[l] = Math.max(0, b[l].casual - casual[l] * (1 - leaving(l)) ** (1 / STEPS)) * STEPS
    const [lo, hi] = FRANCHISE_FANS.modifierLimits
    const m = Math.min(hi, Math.max(lo, Object.values(draws[l]).reduce((t, d) => t + d, 1)))
    plain[l] = gain[l] / (m * mkt ** FRANCHISE_FANS.marketing[l] * fresh)
  }
  const drawn = (d: Draw) => LEVELS.reduce((t, l) => t + plain[l] * mkt ** FRANCHISE_FANS.marketing[l] * fresh * draws[l][d], 0) / fans
  const out: Pull[] = []
  const add = (effect: number, good: string, bad: string) => out.push({ effect, text: effect > 0 ? good : bad })

  // Results.
  const last = team.seasons.at(-1)
  const record = (r: { wins: number; losses: number; ties: number }) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`
  const now = totals?.games ? totals : last
  if (now) {
    const when = totals?.games ? 'this season' : 'last season'
    const before = (totals?.games ? team.seasons : team.seasons.slice(0, -1)).slice(-5)
    const used = before.length ? before.reduce((t, r) => t + winPct(r), 0) / before.length : 0.5
    const wp = winPct({ ...now, year, champion: false, pointsFor: 0, pointsAgainst: 0 })
    const kept = LEVELS.reduce((t, l) => t + casual[l] * (C.attrition / (1 + C.exposureRetention * exposure[l]) - leaving(l)), 0) / fans
    add(drawn('season') + kept,
      wp >= 0.5 ? `Winning: ${record(now)} ${when}${wp > used + 0.1 ? ', better than your fans are used to' : ''}` : `${record(now)} ${when} is a step up from what your fans are used to`,
      wp < 0.5 ? `Losing: ${record(now)} ${when}${wp < used - 0.1 ? ', worse than your fans are used to' : ''}` : `${record(now)} ${when} is a letdown after what your fans are used to`)
  }
  const recent = team.seasons.slice(-5)
  if (recent.length > 1) {
    const avg = recent.reduce((t, r) => t + winPct(r), 0) / recent.length
    const said = `${formatPercent(avg)} of your games over the last ${recent.length} seasons`
    if (Math.abs(avg - 0.5) >= PULLS.streak) add(drawn('sustained'), `A winning team year after year: ${said}`, `Years of losing: you have won only ${said}`)
  }
  if (perf.champion) add(drawn('championship'), 'You are the champions', '')

  // What the owner decides.
  const marketing = LEVELS.reduce((t, l) => t + gain[l] * (1 - 1 / mkt ** FRANCHISE_FANS.marketing[l]), 0) / fans
  add(marketing, 'You spend more than most on marketing', 'You spend little on marketing')
  const deals = fin ? [...new Set(activeAgreements(fin, year).map((x) => MEDIA_WORDS[x.category] ?? x.category))] : []
  const stay = LEVELS.reduce((t, l) => t + casual[l] * (C.attrition - C.attrition / (1 + C.exposureRetention * exposure[l])), 0) / fans
  if (deals.length) add(drawn('media') + stay, `Your local ${list(deals)} ${deals.length === 1 ? 'deal keeps' : 'deals keep'} the team in front of people`, '')
  else {
    // What the usual club gets from its deals and this one goes without.
    const others = s.franchises.filter((f) => f.id !== teamId)
    const theirs = others.map((f) => franchiseExposure(s, s.finances[f.id], year, blackout))
    const having = theirs.filter((e) => total(e) > 0).length
    const missed = LEVELS.reduce((t, l) => {
      const e = theirs.reduce((x, o) => x + o[l], 0) / Math.max(1, others.length)
      return t + gain[l] * FRANCHISE_FANS.media[l] * e + casual[l] * (C.attrition - C.attrition / (1 + C.exposureRetention * e))
    }, 0) / fans
    if (having * 2 >= others.length) add(-missed, '', `You have no local media deal, and ${having === others.length ? 'every other team does' : 'most teams do'}`)
  }
  if (blackout < 1 && deals.some((d) => d === 'television' || d === 'cable')) {
    const full = franchiseExposure(s, fin, year)
    add(-(plain.metro * mkt * fresh * FRANCHISE_FANS.media.metro * (full.metro - exposure.metro)) / fans, '', 'Home games are blacked out on local television')
  }
  add(drawn('stadium'), 'People like going to your stadium', 'Your stadium is behind the times')
  add(drawn('pricing'), '', 'Your ticket prices are well above the market')

  // Who plays.
  const stars = s.players.filter((p) => p.teamId === teamId).sort((x, y) => (y.fame ?? 0) - (x.fame ?? 0))
  const known = stars.filter((p) => (p.fame ?? 0) >= PULLS.star).slice(0, 2).map((p) => `${p.firstName} ${p.lastName}`)
  add(drawn('fame'), known.length ? `People come to see ${list(known)}` : 'Your best players are well known', 'You have no players people have heard of')

  // Where it plays.
  if (fresh > 1.05) add(LEVELS.reduce((t, l) => t + gain[l] * (1 - 1 / fresh), 0) / fans, `The team is still new, and people are curious`, '')
  const levels = groupsByLevel(s.world, team.cityId)
  const near = (a.metro.casual + a.metro.dieHard + a.market.casual + a.market.dieHard) / fans
  const city = getCity(team.cityId).name
  add(growthOf(s, [...levels.metro, ...levels.market], (e) => e.group.leagueFanPct) * near, `More people live around ${city} every year`, `People are moving away from the ${city} area`)
  const open = a.metro.unaffiliated + a.market.unaffiliated
  const rivals = rivalsNear(s.world, team.cityId, s.franchises, teamId)
  const ordinary = (total(plain) - C.attrition * total(casual)) / fans
  const share = open / Math.max(1, a.metro.league + a.market.league)
  add(ordinary,
    `About ${short(open)} league fans in your area don't have a team yet`,
    share < PULLS.fewOpen
      ? `Few people are left to win over: only ${short(open)} league fans in your area don't have a team${rivals ? `, and ${rivals === 1 ? 'another club is' : `${rivals} other clubs are`} after them too` : ''}`
      : 'Some fans lose interest every year, and an ordinary year isn\'t enough to replace them')
  return sorted(out)
}

// ---- The league ----

/** Why the football is liked, and why not. */
const FOOTBALL: Record<EnjoymentPart, [good: string, bad: string]> = {
  close: ['more close games than they are used to', 'too many lopsided games'],
  drama: ['more comebacks and lead changes', 'games are decided early'],
  bigPlays: ['more big plays', 'fewer big plays'],
  lowScoring: ['fewer games where nobody can score', 'hardly anyone can score'],
  highScoring: ['fewer runaway scores', 'scoring has become too easy'],
  length: ['games don\'t drag on as long', 'games take too long'],
  penalties: ['fewer penalties', 'too many penalties'],
  badCalls: ['fewer bad calls', 'too many bad calls'],
  injuries: ['fewer serious injuries', 'too many serious injuries'],
}

/** How this season's football is going down (last season's, before it starts), -1 to 1, and why. Nothing until a Game Week has been judged. */
function verdictOnGames(s: GameState): { liked: number; said: string } {
  const season = s.world.enjoymentWhy?.season
  if (!season || season.year < s.clock.leagueYear - 1) return { liked: 0, said: '' }
  const liked = season.enjoyment / season.weeks
  const reasons = (Object.entries(season.parts) as [EnjoymentPart, number][]).map(([k, v]) => [k, v / season.weeks] as const)
    .filter(([, v]) => Math.sign(v) === Math.sign(liked) && Math.abs(v) >= PULLS.reason).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 2)
  const because = reasons.length ? `: ${list(reasons.map(([k]) => FOOTBALL[k][liked > 0 ? 0 : 1]))}` : ''
  return { liked, said: `${liked > 0 ? 'Fans are enjoying the games' : 'Fans aren\'t enjoying the games as much as they used to'}${because}` }
}

/** What moves football itself, whoever plays it: as a share of its fans. */
export function footballPulls(s: GameState): Pulls {
  const year = s.clock.leagueYear
  const entries = groupEntries(s.world)
  const now = audienceOf(entries)
  if (now.football <= 0) return { good: [], bad: [] }
  const out: Pull[] = []
  const add = (effect: number, good: string, bad: string) => out.push({ effect, text: effect > 0 ? good : bad })
  add(growthOf(s, entries, (e) => e.group.footballFanPct), 'The country is growing, so there are more people to be fans', 'The country is losing people')
  const sports = now.sports / Math.max(1, now.population)
  const ofSports = now.football / Math.max(1, now.sports)
  add((SPORTS_INTEREST.reversion * (SPORTS_INTEREST.equilibrium - sports)) / sports, 'More people follow sports every year', 'Fewer people follow sports than used to')
  add((FOOTBALL_SHARE.reversion * (FOOTBALL_SHARE.potential - ofSports)) / ofSports, 'Football is gaining on other sports', 'Football is losing ground to other sports')
  for (const e of s.worldEvents.schedule) {
    if (e.startYear > year || year > eventEnds(e) + PULLS.eventYears) continue
    const { temporary, persistent } = interestFor([e], year)
    const effect = (temporary.sports + SPORTS_INTEREST.reversion * persistent.sports) / sports + (temporary.footballShare + FOOTBALL_SHARE.reversion * persistent.footballShare) / ofSports
    if (effect) add(effect, `${e.name} (${e.startYear}) is turning people toward football`, `${e.name} (${e.startYear}) is turning people away from football`)
  }
  const { liked, said } = verdictOnGames(s)
  if (liked) add((FOOTBALL_SHARE.enjoyment * liked) / ofSports, said, said)
  return sorted(out)
}

export function leaguePulls(s: GameState): Pulls {
  const year = s.clock.leagueYear
  const lf = s.leagueFinances
  const entries = groupEntries(s.world)
  const now = audienceOf(entries)
  if (now.league <= 0 || !lf) return { good: [], bad: [] }
  const out: Pull[] = []
  const add = (effect: number, good: string, bad: string) => out.push({ effect, text: effect > 0 ? good : bad })
  const after = (state: GameState, enjoyment: number) => now.league + STEPS * (audienceOf(groupEntries(weekPopularity(state, enjoyment, STEPS).world)).league - now.league)
  const withLeague = (patch: Partial<typeof lf>): GameState => ({ ...s, leagueFinances: { ...lf, ...patch } })

  // The football, as this season's crowds (or, before it starts, last season's) judged it.
  const { liked, said } = verdictOnGames(s)
  const real = after(s, liked)
  if (liked) add((real - after(s, 0)) / now.league, said, said)

  // What the league does.
  add((real - after(withLeague({ marketing: 50 }), liked)) / now.league, 'The league spends heavily on marketing', 'The league spends little on marketing')
  const deals = [...new Set(activeLeagueAgreements(lf, year).map((x) => MEDIA_WORDS[x.category] ?? x.category))]
  if (deals.length) add((real - after(withLeague({ media: { ...lf.media, agreements: [] } }), liked)) / now.league, `The league's ${list(deals)} ${deals.length === 1 ? 'deal brings' : 'deals bring'} the games to people everywhere`, '')
  if (lf.labor.strike) add((real - after(withLeague({ labor: { ...lf.labor, strike: null } }), liked)) / now.league, '', 'The players are on strike')

  // Its clubs.
  const fresh = s.franchises.filter((f) => f.establishedYear === undefined && f.seasons.length <= PULLS.newSeasons)
  if (fresh.length) {
    const old: GameState = { ...s, franchises: s.franchises.map((f) => (fresh.includes(f) ? { ...f, establishedYear: f.foundedYear } : f)) }
    add((real - after(old, liked)) / now.league, fresh.length === s.franchises.length ? 'The league is still new, and people are curious' : `People are curious about the new ${fresh.length === 1 ? 'club' : 'clubs'} in ${list(fresh.map((f) => getCity(f.cityId).name))}`, '')
  }
  const fansIn = (y: number, id: string) => { const r = s.world.history.find((h) => h.year === y)?.franchises.find((f) => f.franchiseId === id); return r ? fansOf(r) : 0 }
  for (const f of s.foldedFranchises) if ((f.foldedYear ?? -Infinity) >= year - 1) add((-PULLS.foldLoss * fansIn(year - 1, f.id)) / now.league, '', `The ${teamFullName(f)} folded, and many of their fans gave up on the league`)
  for (const f of s.franchises) {
    const m = f.moves?.at(-1)
    if (m && m.year >= year - 1) add(-Math.max(0, fansIn(m.year, f.id) - currentFans(s, f)) / now.league / 2, '', `The ${teamFullName(f)} left ${getCity(m.from).name}, and many fans there lost interest`)
  }
  const plain = after(withLeague({ marketing: 50, media: { ...lf.media, agreements: [] }, labor: { ...lf.labor, strike: null } }), 0)
  const ordinary = (plain - now.league) / now.league
  const near = new Set(s.franchises.flatMap((f) => { const l = groupsByLevel(s.world, f.cityId); return [...l.metro, ...l.market].map((e) => e.key) }))
  const inReach = entries.reduce((t, e) => t + (near.has(e.key) ? e.group.population * e.group.footballFanPct : 0), 0) / Math.max(1, now.football)
  const teamless = entries.reduce((t, e) => t + e.group.population * Math.max(0, e.group.leagueFanPct - affiliatedPct(s.world, s.franchises, e)), 0) / now.league
  add(ordinary,
    `The clubs win over football fans who live near them: ${formatPercent(inReach)} of the country's`,
    now.league / Math.max(1, now.football) > PULLS.full * LEAGUE_INTEREST.saturation ? 'Most football fans already follow the league, so there are few left to win over'
      : inReach < PULLS.covered ? `Only ${formatPercent(inReach)} of football fans live near a club. The rest drift away`
      : `${formatPercent(teamless)} of league fans have no team of their own, and they drift away`)

  add(growthOf(s, entries, (e) => e.group.leagueFanPct), 'The country is growing, so there are more people to be fans', 'The country is losing people')
  return sorted(out)
}

const currentFans = (s: GameState, f: Franchise) => {
  const a = franchiseAudience(s.world, s.franchises, f)
  return LEVELS.reduce((t, l) => t + a[l].casual + a[l].dieHard, 0)
}

/** "Big", "Medium" or "Small", for a pull. */
export const sizeOf = (p: Pull) => (Math.abs(p.effect) >= PULLS.big ? 'Big' : Math.abs(p.effect) >= PULLS.medium ? 'Medium' : 'Small')
