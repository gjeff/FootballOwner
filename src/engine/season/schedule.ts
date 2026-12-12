import { getCity } from '@/data/cities'
import type { GameState } from '@/types/game'
import type { ScheduledGame, SeasonState } from '@/types/season'
import { weeksIn } from '../calendar/plan'
import { distanceMiles } from '../league/geo'
import { optionRule } from '../rules/rules'
import { competitionRules } from '../rules/competition'
import { createRng, type Rng } from '../util/rng'

// PROVISIONAL schedule generator (Jeff, Dec 11) until the Schedule Generation design: round-robin
// rounds by the circle method, home and away alternating, extra rounds repeating earlier ones
// with home and away swapped. SCHEDULE_BALANCE "Regional" picks the rounds with the shortest
// total travel first; the others keep the rotation order. Byes per team (BYE_WEEKS) are made by
// spreading the games over the extra weeks; with an odd team count one team sits out each round.

type Pair = [string, string]

/** Circle-method rounds for a single round robin; null is the bye seat for odd counts. */
function circleRounds(ids: string[]): Pair[][] {
  const seats: (string | null)[] = ids.length % 2 ? [...ids, null] : [...ids]
  const n = seats.length
  const rounds: Pair[][] = []
  for (let r = 0; r < n - 1; r++) {
    const round: Pair[] = []
    for (let i = 0; i < n / 2; i++) {
      const a = seats[i]!
      const b = seats[n - 1 - i]!
      if (a === null || b === null) continue
      // Alternate who hosts so each team's home and away games balance out.
      round.push((r + i) % 2 === 0 ? [a, b] : [b, a])
    }
    rounds.push(round)
    seats.splice(1, 0, seats.pop()!)
  }
  return rounds
}

const roundMiles = (s: GameState, round: Pair[]) => {
  const city = (id: string) => getCity(s.franchises.find((f) => f.id === id)!.cityId)
  return round.reduce((t, [h, a]) => t + distanceMiles(city(h), city(a)), 0)
}

/** The regular season's rounds: `count` of them, cycling the round robin with home and away swapped on repeats. */
function regularRounds(s: GameState, count: number, rng: Rng): Pair[][] {
  const ids = s.franchises.map((f) => f.id)
  const shuffled = [...ids]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = rng.int(0, i)
    ;[shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]
  }
  let base = circleRounds(shuffled)
  if (optionRule(s, 'SCHEDULE_BALANCE', 'Regional') === 'Regional') base = [...base].sort((x, y) => roundMiles(s, x) - roundMiles(s, y))
  const out: Pair[][] = []
  for (let i = 0; out.length < count && base.length; i++) {
    const cycle = Math.floor(i / base.length)
    const round = base[i % base.length]!
    out.push(cycle % 2 === 0 ? round : round.map(([h, a]) => [a, h] as Pair))
  }
  return out
}

/** Even out home games: flip games from teams with too many home dates to teams with too few. */
function balanceHomes(rounds: Pair[][]): Pair[][] {
  const out = rounds.map((r) => r.map((g) => [...g] as Pair))
  const count = () => {
    const home = new Map<string, number>()
    const total = new Map<string, number>()
    for (const r of out) for (const [h, a] of r) {
      home.set(h, (home.get(h) ?? 0) + 1)
      total.set(h, (total.get(h) ?? 0) + 1)
      total.set(a, (total.get(a) ?? 0) + 1)
    }
    return { home, total }
  }
  for (let guard = 0; guard < 200; guard++) {
    const { home, total } = count()
    const over = (id: string) => (home.get(id) ?? 0) - Math.ceil((total.get(id) ?? 0) / 2)
    const under = (id: string) => Math.floor((total.get(id) ?? 0) / 2) - (home.get(id) ?? 0)
    let flipped = false
    for (const r of out) {
      for (const g of r) {
        if (over(g[0]) > 0 && under(g[1]) > 0) {
          g.reverse()
          flipped = true
          break
        }
      }
      if (flipped) break
    }
    if (!flipped) break
  }
  return out
}

/** Spread `rounds` of games over `weeks` weeks so nobody plays twice in a week (per-team byes). */
function spread(rounds: Pair[][], weeks: number, rng: Rng): Pair[][] {
  if (weeks <= rounds.length) return rounds.slice(0, weeks)
  const games = rounds.flat()
  for (let attempt = 0; attempt < 50; attempt++) {
    const out: Pair[][] = Array.from({ length: weeks }, () => [])
    const busy: Set<string>[] = Array.from({ length: weeks }, () => new Set())
    const order = [...games]
    for (let i = order.length - 1; i > 0; i--) {
      const j = rng.int(0, i)
      ;[order[i], order[j]] = [order[j]!, order[i]!]
    }
    let ok = true
    for (const g of order) {
      const free = [...Array(weeks).keys()].filter((w) => !busy[w]!.has(g[0]) && !busy[w]!.has(g[1]))
      if (!free.length) { ok = false; break }
      const w = free.reduce((a, b) => (out[b]!.length < out[a]!.length ? b : a))
      out[w]!.push(g)
      busy[w]!.add(g[0]).add(g[1])
    }
    if (ok) return out
  }
  // Fallback: whole-league off weeks at the end.
  return [...rounds, ...Array.from({ length: weeks - rounds.length }, () => [] as Pair[])]
}

const emptyTotals = () => ({ games: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0, rushAtt: 0, rushYds: 0, passAtt: 0, passYds: 0, rushYdsAllowed: 0, passYdsAllowed: 0, giveaways: 0, takeaways: 0, penalties: 0, penaltyYds: 0 })

export const emptyLeagueTotals = (): SeasonState['league'] => ({
  games: 0, points: 0, touchdowns: 0, plays: 0, rushAtt: 0, rushYds: 0, passAtt: 0, passComp: 0, passYds: 0, firstDowns: 0, fumbles: 0, giveaways: 0,
  penalties: 0, penaltyYds: 0, punts: 0, fga: 0, fgm: 0, drives: 0, elapsedSeconds: 0, liveSeconds: 0, badCalls: 0, injuries: 0, seriousInjuries: 0,
  careerEndingRisk: 0, catastrophic: 0, ties: 0, shutouts: 0, marginTotal: 0, leadChanges: 0, attendance: 0,
})

export const emptyTeamTotals = emptyTotals

/**
 * Build the year's preseason and regular-season schedule (step on entering the Preseason and the
 * Regular Season; idempotent). Postseason games are added week by week from the standings.
 */
export function ensureSchedule(s: GameState): GameState {
  const year = s.clock.leagueYear
  if (s.season?.year === year) return s
  const plan = s.yearPlan
  if (!plan) return s
  const rng = createRng(s.rngState)
  const rules = competitionRules(s)
  const games: ScheduledGame[] = []
  const add = (phase: ScheduledGame['phase'], week: number, date: string, [homeId, awayId]: Pair) =>
    games.push({ id: `g-${year}-${phase === 'Preseason' ? 'p' : 'r'}${week}-${games.length}`, phase, week, date, homeId, awayId, neutral: false, elimination: false, played: false })

  const pre = weeksIn(plan, 'Preseason')
  const preRounds = regularRounds(s, pre.length, rng)
  pre.forEach((w, i) => preRounds[i]?.forEach((p) => add('Preseason', w.week, w.date, p)))

  const regular = weeksIn(plan, 'RegularSeason')
  const rounds = spread(balanceHomes(regularRounds(s, rules.regularSeasonGames, rng)), regular.length, rng)
  regular.forEach((w, i) => rounds[i]?.forEach((p) => add('RegularSeason', w.week, w.date, p)))

  const season: SeasonState = {
    year, games, box: {}, players: {}, standings: Object.fromEntries(s.franchises.map((f) => [f.id, emptyTotals()])),
    league: emptyLeagueTotals(), lastWeek: null, lastProcessed: null, champion: null, payroll: {}, paidWeeks: 0,
  }
  return { ...s, season, lastSeason: s.season && s.season.year !== year ? s.season : s.lastSeason, rngState: rng.state() }
}

/** Standings order: win percentage (ties count half), then point difference, then points scored. */
export function standingsOrder(season: SeasonState, ids: string[]): string[] {
  const t = (id: string) => season.standings[id] ?? emptyTotals()
  const pct = (id: string) => {
    const x = t(id)
    const g = x.wins + x.losses + x.ties
    return g ? (x.wins + x.ties / 2) / g : 0
  }
  return [...ids].sort((a, b) => pct(b) - pct(a) || (t(b).pointsFor - t(b).pointsAgainst) - (t(a).pointsFor - t(a).pointsAgainst) || t(b).pointsFor - t(a).pointsFor || a.localeCompare(b))
}

/**
 * Postseason games for this week (Playoffs / Championship), seeded from the standings: single
 * elimination, best against worst, top seeds sitting out to fill the bracket. The championship is
 * at a neutral site generated anew (Rules §9).
 */
export function postseasonGames(s: GameState, phase: 'Playoffs' | 'Championship', week: number, date: string): ScheduledGame[] {
  const season = s.season
  if (!season) return []
  const rules = competitionRules(s)
  const seeded = standingsOrder(season, s.franchises.map((f) => f.id))
  // Teams still alive: the qualifiers minus anyone who lost a postseason game.
  const field = rules.championshipFormat === 'playoffTournament' ? seeded.slice(0, Math.min(rules.playoffTeams, seeded.length)) : seeded.slice(0, 2)
  const losers = new Set<string>()
  for (const g of season.games) {
    if (!g.played || (g.phase !== 'Playoffs' && g.phase !== 'Championship')) continue
    const box = season.box[g.id]
    if (!box) continue
    losers.add(box.score[0] > box.score[1] ? g.awayId : g.homeId)
  }
  const alive = field.filter((id) => !losers.has(id))
  if (alive.length < 2) return []
  let playing = alive
  if (phase === 'Playoffs') {
    const size = 2 ** Math.ceil(Math.log2(alive.length))
    const byes = size - alive.length
    playing = alive.slice(byes)
  } else playing = alive.slice(0, 2)
  const out: ScheduledGame[] = []
  for (let i = 0; i < playing.length / 2; i++) {
    const homeId = playing[i]!
    const awayId = playing[playing.length - 1 - i]!
    out.push({
      id: `g-${season.year}-${phase === 'Playoffs' ? 'po' : 'ch'}${week}-${i}`, phase, week, date, homeId, awayId,
      neutral: phase === 'Championship', elimination: true, played: false,
    })
  }
  return out
}
