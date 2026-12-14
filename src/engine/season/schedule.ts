import { getCity } from '@/data/cities'
import { FOCUSED_CONFERENCE_SHARE, MATCHUP_ATTEMPTS, MAX_EXTRA_WEEKS, MAX_HOME_AWAY_STREAK, OPPONENT_WEIGHTS, WEEK_ATTEMPTS } from '@/data/schedule'
import type { GameState } from '@/types/game'
import type { ScheduledGame, SeasonState } from '@/types/season'
import { buildYearPlan, weeksIn } from '../calendar/plan'
import { seasonShape } from '../calendar/shape'
import { fireEvent } from '../events/engine'
import { realign, simplerStructure } from '../league/alignment'
import { distanceMiles } from '../league/geo'
import { competitionRules } from '../rules/competition'
import { optionRule } from '../rules/rules'
import { createRng, type Rng } from '../util/rng'
import { playoffWeeks } from './playoffs'
import { rankContext, rankTeams } from './standings'

// Schedule Generation (Schedule Generation, Standings & Playoffs §2-§10; review decisions Dec 13).
// Built once a year at the end of the New Year processing (the only time realignment, expansion,
// contraction or relocation can happen), then fixed: strikes and other events affect the games,
// not the schedule.
//
//  1. Alignment: realigned for this year's franchises and DIVISION_STRUCTURE (a structure the
//     league has shrunk below falls back to the next simpler one, with news).
//  2. Matchups: how often each pair meets, by SCHEDULE_BALANCE. Full round robins where the game
//     count allows; the rest is chosen team by team, fewest meetings first (no repeat before
//     everyone has been played once), then not last season's opponents, then by mode (nearby for
//     Regional). Exclusive modes never go outside the group; the others end with a league-wide
//     pass for anything left. When N x G is odd one team (rotating by season) plays G - 1.
//  3. Venues: two meetings split one each; each team's home games within one of half (prior
//     season's imbalance decides who gets the extra home date).
//  4. Game Weeks: no team twice in a week; at least BYE_WEEKS byes each; weeks added only when the
//     matchups can't fit. Weeks are then reordered to avoid first/last-week and back-to-back byes,
//     immediate rematches and home or away streaks longer than three.
//  5. Dates: the calendar is rebuilt with the schedule's week counts (7-day spacing, compressed as
//     needed, no minimum; extra byes are dropped first when the season doesn't fit at 7 days).
// The preseason reuses the process with nearby opponents, any conference, and avoids Week 1's
// regular-season pairings. Group modes without groups play as Balanced.

type Pair = [string, string]
type Mode = 'regional' | 'balanced' | 'focused' | 'exclusive'

const MODES: Record<string, Mode> = { Regional: 'regional', 'Group Exclusive': 'exclusive', 'Group Focused': 'focused', Balanced: 'balanced' }
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

// ---- Matchups ----

/** What the generator knows about last season: opponents, home and away counts, who played short. */
interface History {
  opponents: Set<string>
  home: Map<string, number>
  games: Map<string, number>
  short: Set<string>
}

function lastSeasonHistory(s: GameState, year: number): History {
  const h: History = { opponents: new Set(), home: new Map(), games: new Map(), short: new Set() }
  const season = [s.season, s.lastSeason].find((x) => x?.year === year - 1)
  if (!season) return h
  for (const g of season.games) {
    if (g.phase !== 'RegularSeason') continue
    h.opponents.add(key(g.homeId, g.awayId))
    h.home.set(g.homeId, (h.home.get(g.homeId) ?? 0) + 1)
    h.games.set(g.homeId, (h.games.get(g.homeId) ?? 0) + 1)
    h.games.set(g.awayId, (h.games.get(g.awayId) ?? 0) + 1)
  }
  const most = Math.max(0, ...h.games.values())
  for (const [id, n] of h.games) if (n < most) h.short.add(id)
  return h
}

class Matchups {
  readonly count = new Map<string, number>()
  readonly games = new Map<string, number>()
  add(a: string, b: string, n = 1) {
    this.count.set(key(a, b), (this.count.get(key(a, b)) ?? 0) + n)
    this.games.set(a, (this.games.get(a) ?? 0) + n)
    this.games.set(b, (this.games.get(b) ?? 0) + n)
  }
  remove(a: string, b: string) {
    this.count.set(key(a, b), this.count.get(key(a, b))! - 1)
    this.games.set(a, this.games.get(a)! - 1)
    this.games.set(b, this.games.get(b)! - 1)
  }
  meetings = (a: string, b: string) => this.count.get(key(a, b)) ?? 0
}

/** Every pair of a group meeting `times` times (full round robins). */
function roundRobins(m: Matchups, ids: string[], times: number) {
  if (times <= 0) return
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) m.add(ids[i]!, ids[j]!, times)
}

/**
 * Fill each team's `need` with opponents from `allowed` pairs, most-needing team first, each time
 * the cheapest opponent. A team left needing two with no partner takes over an existing game of
 * this pass (b-c becomes a-b and a-c). Whatever can't be placed is returned for the next pass.
 */
function fill(m: Matchups, need: Map<string, number>, allowed: (a: string, b: string) => boolean, cost: (a: string, b: string) => number, rng: Rng): Map<string, number> {
  const left = new Map(need)
  const added: Pair[] = []
  const jitter = new Map([...need.keys()].map((id) => [id, rng.next()]))
  const gaveUp = new Set<string>()
  for (let guard = 0; guard < 100_000; guard++) {
    const open = [...left.entries()].filter(([id, n]) => n > 0 && !gaveUp.has(id)).map(([id]) => id)
    if (!open.length) break
    const a = open.reduce((x, y) => (left.get(y)! > left.get(x)! || (left.get(y) === left.get(x) && jitter.get(y)! > jitter.get(x)!) ? y : x))
    const partners = open.filter((b) => b !== a && allowed(a, b))
    if (partners.length) {
      const b = partners.reduce((x, y) => (cost(a, y) - 0.01 * left.get(y)! < cost(a, x) - 0.01 * left.get(x)! ? y : x))
      m.add(a, b)
      added.push([a, b])
      left.set(a, left.get(a)! - 1)
      left.set(b, left.get(b)! - 1)
      continue
    }
    // Repair: take over a game of this pass between two teams a may also play (b-c becomes a-b, a-c).
    const i = left.get(a)! >= 2 ? added.findIndex(([b, c]) => b !== a && c !== a && allowed(a, b) && allowed(a, c)) : -1
    if (i >= 0) {
      const [b, c] = added.splice(i, 1)[0]!
      m.remove(b, c)
      m.add(a, b)
      m.add(a, c)
      added.push([a, b], [a, c])
      left.set(a, left.get(a)! - 2)
      continue
    }
    // Nothing fits: this team's remaining need goes to the next pass.
    gaveUp.add(a)
  }
  return left
}

interface Groups {
  /** Conferences when there are two, else divisions when there are several, else none. */
  level: 'conference' | 'division' | null
  groupOf: Map<string, string>
  members: Map<string, string[]>
  /** Divisions inside conferences (Conferences & Divisions only). */
  divisionOf: Map<string, string> | null
  divisions: Map<string, string[]> | null
}

function groupsOf(s: GameState): Groups {
  const active = new Set(s.franchises.map((f) => f.id))
  const confs = s.league.alignment.conferences
    .map((c) => ({ ...c, divisions: c.divisions.map((d) => ({ ...d, teamIds: d.teamIds.filter((id) => active.has(id)) })).filter((d) => d.teamIds.length) }))
    .filter((c) => c.divisions.length)
  const g: Groups = { level: null, groupOf: new Map(), members: new Map(), divisionOf: null, divisions: null }
  const put = (map: Map<string, string[]>, of: Map<string, string>, id: string, ids: string[]) => {
    map.set(id, ids)
    for (const t of ids) of.set(t, id)
  }
  if (confs.length > 1) {
    g.level = 'conference'
    for (const c of confs) put(g.members, g.groupOf, c.id, c.divisions.flatMap((d) => d.teamIds))
    if (confs.some((c) => c.divisions.length > 1)) {
      g.divisionOf = new Map()
      g.divisions = new Map()
      for (const c of confs) for (const d of c.divisions) put(g.divisions, g.divisionOf, d.id, d.teamIds)
    }
  } else if (confs[0] && confs[0].divisions.length > 1) {
    g.level = 'division'
    for (const d of confs[0].divisions) put(g.members, g.groupOf, d.id, d.teamIds)
  }
  return g
}

/** Pick the team that plays one game short in a group where N x G is odd, rotating by season (§7). */
function shortTeam(ids: string[], history: History, rng: Rng): string {
  const fresh = ids.filter((id) => !history.short.has(id))
  return rng.pick(fresh.length ? fresh : ids)
}

/**
 * In-group games for Focused (review §8): every group rival once, and another full round whenever
 * the games outside would exceed twice those inside; capped at the season. 4-team division: 5 → 3,
 * 10 → 6, 15 → 6, 20 → 9.
 */
export function focusedGroupGames(games: number, rivals: number): number {
  if (rivals <= 0) return 0
  const rounds = Math.max(1, Math.ceil(games / (3 * rivals)))
  return Math.min(games, rounds * rivals)
}

/** Fill a group's teams to `perTeam` games among themselves: full round robins, then the rest by preference. */
function withinGroup(m: Matchups, ids: string[], perTeam: Map<string, number>, cost: (a: string, b: string) => number, rng: Rng): Map<string, number> {
  const inGroup = new Set(ids)
  const min = Math.min(...ids.map((id) => perTeam.get(id) ?? 0))
  const rounds = ids.length > 1 ? Math.floor(min / (ids.length - 1)) : 0
  roundRobins(m, ids, rounds)
  const need = new Map(ids.map((id) => [id, (perTeam.get(id) ?? 0) - rounds * (ids.length - 1)]))
  return fill(m, need, (a, b) => inGroup.has(a) && inGroup.has(b), cost, rng)
}

function regularMatchups(s: GameState, games: number, history: History, rng: Rng): Matchups {
  const ids = s.franchises.map((f) => f.id)
  const groups = groupsOf(s)
  let mode = MODES[optionRule(s, 'SCHEDULE_BALANCE', 'Regional')] ?? 'regional'
  if ((mode === 'focused' || mode === 'exclusive') && !groups.level) mode = 'balanced'
  const m = new Matchups()
  const miles = distances(s)
  const cost = (a: string, b: string) =>
    OPPONENT_WEIGHTS.meeting * m.meetings(a, b) +
    (history.opponents.has(key(a, b)) ? OPPONENT_WEIGHTS.lastSeason : 0) +
    (mode === 'regional' ? OPPONENT_WEIGHTS.regionalDistance * miles(a, b) : 0) +
    OPPONENT_WEIGHTS.jitter * rng.next()

  if (mode === 'exclusive') {
    // Each group alone: never an outside opponent (§4); an odd group with an odd count plays one short.
    for (const members of groups.members.values()) {
      const target = new Map(members.map((id) => [id, games]))
      if ((members.length * games) % 2) target.set(shortTeam(members, history, rng), games - 1)
      withinGroup(m, members, target, cost, rng)
    }
    return m
  }

  const target = new Map(ids.map((id) => [id, games]))
  if ((ids.length * games) % 2) target.set(shortTeam(ids, history, rng), games - 1)
  let need = new Map(target)
  const pass = (allowed: (a: string, b: string) => boolean) => (need = fill(m, need, allowed, cost, rng))

  if (mode === 'focused') {
    // The smallest group gets the formula; with conferences and divisions, the conference comes
    // next toward ~70% of the season, then the rest of the league.
    const inner = groups.divisions ?? groups.members
    const innerOf = groups.divisionOf ?? groups.groupOf
    for (const members of inner.values()) {
      const perTeam = new Map(members.map((id) => [id, Math.min(need.get(id)!, focusedGroupGames(games, members.length - 1))]))
      const short = withinGroup(m, members, perTeam, cost, rng)
      for (const id of members) need.set(id, need.get(id)! - (perTeam.get(id)! - (short.get(id) ?? 0)))
    }
    if (groups.divisions) {
      const confGames = Math.round(games * FOCUSED_CONFERENCE_SHARE)
      const forConf = new Map(ids.map((id) => [id, Math.max(0, Math.min(need.get(id)!, confGames - (target.get(id)! - need.get(id)!)))]))
      const rest = new Map(ids.map((id) => [id, need.get(id)! - forConf.get(id)!]))
      need = forConf
      pass((a, b) => groups.groupOf.get(a) === groups.groupOf.get(b) && innerOf.get(a) !== innerOf.get(b))
      for (const id of ids) need.set(id, need.get(id)! + rest.get(id)!)
    }
    pass((a, b) => groups.groupOf.get(a) !== groups.groupOf.get(b))
  } else {
    // Regional and Balanced: everyone once before anyone twice (full round robins), the rest by preference.
    const rounds = Math.floor(Math.min(...need.values()) / Math.max(1, ids.length - 1))
    roundRobins(m, ids, rounds)
    for (const id of ids) need.set(id, need.get(id)! - rounds * (ids.length - 1))
  }
  // Anything left, league-wide (never for Exclusive).
  pass((a, b) => a !== b)
  return m
}

/** Distance between two franchises as a 0-1 share of the league's longest. */
function distances(s: GameState): (a: string, b: string) => number {
  const city = new Map(s.franchises.map((f) => [f.id, getCity(f.cityId)]))
  const cache = new Map<string, number>()
  let longest = 1
  const ids = [...city.keys()]
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const d = distanceMiles(city.get(ids[i]!)!, city.get(ids[j]!)!)
      cache.set(key(ids[i]!, ids[j]!), d)
      longest = Math.max(longest, d)
    }
  return (a, b) => (cache.get(key(a, b)) ?? 0) / longest
}

// ---- Venues ----

/**
 * Home and away (§6): two meetings split one each; the odd meeting of a pair is oriented so each
 * team's home count is within one of half its games, the extra home date going to teams that had
 * fewer home games than away games last season.
 */
function venues(m: Matchups, history: History, rng: Rng): Pair[] {
  const games: Pair[] = []
  const odd: { a: string; b: string; home: string }[] = []
  const home = new Map<string, number>()
  const addHome = (id: string, n = 1) => home.set(id, (home.get(id) ?? 0) + n)
  const pairs = [...m.count.entries()].filter(([, n]) => n > 0)
  for (const [k, n] of pairs) {
    const [a, b] = k.split('|') as [string, string]
    for (let i = 0; i < Math.floor(n / 2); i++) games.push([a, b], [b, a])
    addHome(a, Math.floor(n / 2))
    addHome(b, Math.floor(n / 2))
    if (n % 2) odd.push({ a, b, home: '' })
  }
  const total = (id: string) => m.games.get(id) ?? 0
  const owed = (id: string) => (history.games.get(id) ?? 0) - 2 * (history.home.get(id) ?? 0)
  const hi = (id: string) => Math.ceil(total(id) / 2)
  const lo = (id: string) => Math.floor(total(id) / 2)
  // First orientation: the team further below its share hosts.
  for (const e of rng.pick([0, 1]) ? odd : [...odd].reverse()) {
    const need = (id: string) => hi(id) - (home.get(id) ?? 0) + 0.1 * owed(id)
    e.home = need(e.a) >= need(e.b) ? e.a : e.b
    addHome(e.home)
  }
  // Repair by flipping paths of odd games: from a team with too many home games to one with too few.
  const path = (from: string, wanted: (id: string) => boolean): typeof odd | null => {
    const prev = new Map<string, { node: string; edge: (typeof odd)[number] } | null>([[from, null]])
    const queue = [from]
    while (queue.length) {
      const u = queue.shift()!
      if (u !== from && wanted(u)) {
        const out: typeof odd = []
        for (let x = u; prev.get(x); x = prev.get(x)!.node) out.push(prev.get(x)!.edge)
        return out
      }
      for (const e of odd) {
        if (e.home !== u) continue
        const v = e.a === u ? e.b : e.a
        if (prev.has(v)) continue
        prev.set(v, { node: u, edge: e })
        queue.push(v)
      }
    }
    return null
  }
  const flip = (edges: typeof odd) => {
    for (const e of edges) {
      const was = e.home
      e.home = e.a === was ? e.b : e.a
      addHome(was, -1)
      addHome(e.home)
    }
  }
  const ids = [...m.games.keys()]
  for (let guard = 0; guard < ids.length * 4; guard++) {
    const over = ids.find((id) => (home.get(id) ?? 0) > hi(id))
    if (!over) break
    const p = path(over, (id) => (home.get(id) ?? 0) < hi(id))
    if (!p) break
    flip(p)
  }
  for (let guard = 0; guard < ids.length * 4; guard++) {
    const under = ids.find((id) => (home.get(id) ?? 0) < lo(id))
    if (!under) break
    const donor = ids.find((id) => (home.get(id) ?? 0) > lo(id) && path(id, (x) => x === under))
    if (!donor) break
    flip(path(donor, (x) => x === under)!)
  }
  // Teams owed a home date (odd game count, more away than home last season) take the extra one.
  for (const id of ids.filter((x) => total(x) % 2 && owed(x) > 0 && (home.get(x) ?? 0) === lo(x))) {
    const donor = ids.find((x) => x !== id && (home.get(x) ?? 0) === hi(x) && total(x) % 2 && owed(x) <= 0 && path(x, (y) => y === id))
    if (donor) flip(path(donor, (y) => y === id)!)
  }
  for (const e of odd) games.push(e.home === e.a ? [e.a, e.b] : [e.b, e.a])
  return games
}

// ---- Game Weeks ----

/**
 * Put each game in a week (an edge colouring): greedy, then Kempe-chain swaps between two weeks
 * when a game has no week free for both teams. Null when it can't be done in `weeks`.
 */
function assignWeeks(games: Pair[], weeks: number, rng: Rng): Pair[][] | null {
  const order = [...games]
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i)
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  // Busiest teams first.
  const load = new Map<string, number>()
  for (const [h, a] of games) {
    load.set(h, (load.get(h) ?? 0) + 1)
    load.set(a, (load.get(a) ?? 0) + 1)
  }
  order.sort((x, y) => load.get(y[0])! + load.get(y[1])! - load.get(x[0])! - load.get(x[1])!)
  const at: Map<string, number>[] = Array.from({ length: weeks }, () => new Map()) // team -> game index, per week
  const week: number[] = Array.from({ length: order.length }, () => -1)
  const busy = (w: number, t: string) => at[w]!.has(t)
  const put = (gi: number, w: number) => {
    week[gi] = w
    at[w]!.set(order[gi]![0], gi)
    at[w]!.set(order[gi]![1], gi)
  }
  const take = (gi: number) => {
    const w = week[gi]!
    at[w]!.delete(order[gi]![0])
    at[w]!.delete(order[gi]![1])
    week[gi] = -1
  }
  /** Swap weeks w1 and w2 along the alternating chain starting at team t in w1. */
  const kempe = (t: string, w1: number, w2: number, avoid: string): boolean => {
    const chain: number[] = []
    let node = t
    let w = w1
    const seen = new Set<number>()
    for (;;) {
      const gi = at[w]!.get(node)
      if (gi === undefined || seen.has(gi)) break
      seen.add(gi)
      chain.push(gi)
      const [h, a] = order[gi]!
      node = h === node ? a : h
      if (node === avoid) return false
      w = w === w1 ? w2 : w1
    }
    const targets = chain.map((gi) => (week[gi] === w1 ? w2 : w1))
    for (const gi of chain) take(gi)
    chain.forEach((gi, i) => put(gi, targets[i]!))
    return true
  }
  // Place each game in a free week; failing that, a Kempe swap between two weeks; failing that,
  // force it into a week and bump the (at most two) games in its way back onto the queue, never
  // straight back into the week they were bumped from.
  const queue = order.map((_, gi) => gi)
  const tabu = new Map<number, number>()
  for (let steps = 0; queue.length; steps++) {
    if (steps > order.length * 30) return null
    const gi = queue.shift()!
    const [h, a] = order[gi]!
    const free = [...Array(weeks).keys()].filter((w) => !busy(w, h) && !busy(w, a))
    if (free.length) {
      // The emptiest such week keeps byes spread.
      put(gi, free.reduce((x, y) => (at[y]!.size < at[x]!.size || (at[y]!.size === at[x]!.size && rng.next() < 0.5) ? y : x)))
      continue
    }
    let placed = false
    const hFree = [...Array(weeks).keys()].filter((w) => !busy(w, h))
    const aFree = [...Array(weeks).keys()].filter((w) => !busy(w, a))
    for (const w1 of hFree) {
      for (const w2 of aFree) {
        if (w1 === w2) continue
        // a is busy in w1: move a's chain in w1 to w2 (a is free there), unless it runs back to h.
        if (kempe(a, w1, w2, h) && !busy(w1, h) && !busy(w1, a)) {
          put(gi, w1)
          placed = true
          break
        }
      }
      if (placed) break
    }
    if (placed) continue
    const options = [...Array(weeks).keys()].filter((w) => tabu.get(gi) !== w)
    const w = rng.pick(options.length ? options : [...Array(weeks).keys()])
    for (const t of [h, a]) {
      const other = at[w]!.get(t)
      if (other === undefined) continue
      take(other)
      tabu.set(other, w)
      queue.push(other)
    }
    put(gi, w)
  }
  const out: Pair[][] = Array.from({ length: weeks }, () => [])
  order.forEach((g, gi) => out[week[gi]!]!.push(g))
  return out
}

/** How poorly a week order meets the soft preferences (§6-§7). */
function orderCost(weeks: Pair[][], teams: string[]): number {
  let cost = 0
  const last = weeks.length - 1
  for (const t of teams) {
    let streak = 0
    let side = ''
    let prevBye = false
    let prevOpp = ''
    weeks.forEach((wk, w) => {
      const g = wk.find(([h, a]) => h === t || a === t)
      if (!g) {
        if (w === 0 || w === last) cost += 3
        if (prevBye) cost += 2
        prevBye = true
        prevOpp = ''
        return
      }
      prevBye = false
      const opp = g[0] === t ? g[1] : g[0]
      if (opp === prevOpp) cost += 2
      prevOpp = opp
      const s = g[0] === t ? 'H' : 'A'
      streak = s === side ? streak + 1 : 1
      side = s
      if (streak > MAX_HOME_AWAY_STREAK) cost += 1
    })
  }
  return cost
}

/**
 * Lower the soft-preference cost with moves that keep the schedule valid: swapping two whole
 * weeks, or swapping the venues of two meetings of the same pair (each still hosts once).
 */
function improveOrder(weeks: Pair[][], teams: string[], rng: Rng): Pair[][] {
  let best = weeks.map((w) => w.map((g) => [...g] as Pair))
  let bestCost = orderCost(best, teams)
  for (let i = 0; i < 1500 && bestCost > 0; i++) {
    const next = best.map((w) => [...w])
    if (rng.next() < 0.5) {
      const x = rng.int(0, next.length - 1)
      const y = rng.int(0, next.length - 1)
      if (x === y) continue
      ;[next[x], next[y]] = [next[y]!, next[x]!]
    } else {
      // A meeting and a later meeting of the same pair at the other venue trade venues.
      const w = rng.int(0, next.length - 1)
      if (!next[w]!.length) continue
      const gi = rng.int(0, next[w]!.length - 1)
      const [h, a] = next[w]![gi]!
      const other: [number, number][] = []
      next.forEach((wk, w2) => wk.forEach(([h2, a2], g2) => { if (h2 === a && a2 === h) other.push([w2, g2]) }))
      if (!other.length) continue
      const [w2, g2] = rng.pick(other)
      next[w] = next[w]!.map((g, k) => (k === gi ? [a, h] : g))
      next[w2] = next[w2]!.map((g, k) => (k === g2 ? [h, a] : g))
    }
    const c = orderCost(next, teams)
    if (c <= bestCost) [best, bestCost] = [next, c]
  }
  return best
}

/** The games in weeks: the fewest weeks from `minWeeks` that fit, up to MAX_EXTRA_WEEKS more. */
function inWeeks(games: Pair[], teams: string[], minWeeks: number, rng: Rng, maxWeeks = minWeeks + MAX_EXTRA_WEEKS): Pair[][] | null {
  for (let w = Math.max(1, minWeeks); w <= maxWeeks; w++) {
    for (let attempt = 0; attempt < WEEK_ATTEMPTS; attempt++) {
      const weeks = assignWeeks(games, w, rng)
      if (weeks) return improveOrder(weeks, teams, rng)
    }
  }
  return null
}

// ---- The year's schedule ----

export interface YearSchedule {
  preseason: Pair[][]
  regular: Pair[][]
}

/** Generate the year's preseason and regular season, week by week (no dates yet). */
export function generateSchedule(s: GameState, rng: Rng): YearSchedule {
  const rules = competitionRules(s)
  const year = s.clock.leagueYear
  const teams = s.franchises.map((f) => f.id)
  const history = lastSeasonHistory(s, year)
  const regular = weekly(() => venues(regularMatchups(s, rules.regularSeasonGames, history, rng), history, rng), teams, rules.byeWeeks, rng)

  let preseason: Pair[][] = []
  if (rules.preseasonGames > 0) {
    // Nearby opponents from any conference, not Week 1's pairings (§8).
    const week1 = new Set((regular[0] ?? []).map(([h, a]) => key(h, a)))
    const miles = distances(s)
    const none: History = { opponents: new Set(), home: new Map(), games: new Map(), short: new Set() }
    preseason = weekly(
      () => {
        const pm = new Matchups()
        const need = new Map(teams.map((id) => [id, rules.preseasonGames]))
        if ((teams.length * rules.preseasonGames) % 2) need.set(rng.pick(teams), rules.preseasonGames - 1)
        const cost = (a: string, b: string) =>
          OPPONENT_WEIGHTS.meeting * pm.meetings(a, b) +
          OPPONENT_WEIGHTS.preseasonDistance * miles(a, b) +
          (week1.has(key(a, b)) ? OPPONENT_WEIGHTS.meeting / 2 : 0) +
          OPPONENT_WEIGHTS.jitter * rng.next()
        fill(pm, need, (a, b) => a !== b, cost, rng)
        return venues(pm, none, rng)
      },
      teams,
      0,
      rng,
    )
  }
  return { preseason, regular }
}

/** Fewest weeks a set of games needs: the busiest team's games plus the byes, or more when the teams can't all be paired. */
function minimumWeeks(games: Pair[], teams: string[], byes: number): number {
  const load = new Map<string, number>()
  for (const [h, a] of games) {
    load.set(h, (load.get(h) ?? 0) + 1)
    load.set(a, (load.get(a) ?? 0) + 1)
  }
  const most = Math.max(0, ...teams.map((id) => load.get(id) ?? 0))
  // At most floor(N/2) games a week.
  return Math.max(most + byes, Math.ceil(games.length / Math.max(1, Math.floor(teams.length / 2))))
}

/**
 * Matchups in weeks without extra scheduling byes where possible: some matchup sets can't be
 * fitted into the minimum (an odd cycle of single meetings, say), so new matchups are drawn a few
 * times before weeks are added (§7: a capacity bound isn't a guarantee).
 */
function weekly(build: () => Pair[], teams: string[], byes: number, rng: Rng): Pair[][] {
  let games: Pair[] = []
  for (let attempt = 0; attempt < MATCHUP_ATTEMPTS; attempt++) {
    games = build()
    const min = minimumWeeks(games, teams, byes)
    const weeks = inWeeks(games, teams, min, rng, min)
    if (weeks) return weeks
  }
  return inWeeks(games, teams, minimumWeeks(games, teams, byes) + 1, rng) ?? fallbackWeeks(games)
}

/** Last resort: one game per week. Never expected; keeps the season playable. */
function fallbackWeeks(games: Pair[]): Pair[][] {
  return games.map((g) => [g])
}

// ---- Yearly step ----

/** This year's alignment (New Year processing): a structure the league no longer fits falls back, with news. */
function alignYear(s: GameState): GameState {
  let structure = optionRule(s, 'DIVISION_STRUCTURE', 'Single League')
  let next = s
  const simpler = simplerStructure(structure, s.franchises.length)
  if (simpler !== structure) {
    next = { ...next, rules: { ...next.rules, enacted: { ...next.rules.enacted, DIVISION_STRUCTURE: simpler } } }
    next = fireEvent(next, 'LEAGUE_STRUCTURE_SIMPLIFIED', { from: structure, to: simpler, teamCount: s.franchises.length })
    structure = simpler
  }
  return { ...next, league: { ...next.league, alignment: realign(next.league.alignment, next.franchises, structure) } }
}

const emptyTotals = () => ({ games: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0, rushAtt: 0, rushYds: 0, passAtt: 0, passYds: 0, rushYdsAllowed: 0, passYdsAllowed: 0, giveaways: 0, takeaways: 0, penalties: 0, penaltyYds: 0 })

export const emptyLeagueTotals = (): SeasonState['league'] => ({
  games: 0, points: 0, touchdowns: 0, plays: 0, rushAtt: 0, rushYds: 0, passAtt: 0, passComp: 0, passYds: 0, firstDowns: 0, fumbles: 0, giveaways: 0,
  penalties: 0, penaltyYds: 0, punts: 0, fga: 0, fgm: 0, drives: 0, elapsedSeconds: 0, liveSeconds: 0, badCalls: 0, injuries: 0, seriousInjuries: 0,
  careerEndingRisk: 0, catastrophic: 0, ties: 0, shutouts: 0, marginTotal: 0, leadChanges: 0, attendance: 0,
})

export const emptyTeamTotals = emptyTotals

/**
 * End of the New Year processing (Schedule Generation §10; review §11): realign, generate the
 * schedule, rebuild the calendar with its week counts, and date every game. Idempotent for the
 * year. If the season needs extra scheduling byes and then doesn't fit at seven-day spacing, the
 * extra byes are dropped first (review §12); the calendar compresses after that, with no minimum.
 */
export function scheduleYear(start: GameState): GameState {
  const year = start.clock.leagueYear
  if (start.season?.year === year) return start
  let s = alignYear(start)
  const rng = createRng(s.rngState)
  const rules = competitionRules(s)
  let sched = generateSchedule(s, rng)
  const shapeFor = (x: YearSchedule) => ({
    ...seasonShape(rules),
    preseasonWeeks: x.preseason.length,
    regularSeasonWeeks: x.regular.length,
    playoffWeeks: playoffWeeks(s),
  })
  let plan = buildYearPlan(year, shapeFor(sched))
  const teams = s.franchises.map((f) => f.id)
  const minimal = minimumWeeks(sched.regular.flat(), teams, rules.byeWeeks)
  if (plan.spacing.season < 7 && sched.regular.length > minimal) {
    const tight = inWeeks(sched.regular.flat(), teams, minimal, rng, minimal)
    if (tight) {
      sched = { ...sched, regular: tight }
      plan = buildYearPlan(year, shapeFor(sched))
    }
  }
  const games: ScheduledGame[] = []
  const add = (phase: ScheduledGame['phase'], week: number, date: string, [homeId, awayId]: Pair) =>
    games.push({ id: `g-${year}-${phase === 'Preseason' ? 'p' : 'r'}${week}-${games.length}`, phase, week, date, homeId, awayId, neutral: false, elimination: false, played: false })
  weeksIn(plan, 'Preseason').forEach((w, i) => sched.preseason[i]?.forEach((p) => add('Preseason', w.week, w.date, p)))
  weeksIn(plan, 'RegularSeason').forEach((w, i) => sched.regular[i]?.forEach((p) => add('RegularSeason', w.week, w.date, p)))

  const season: SeasonState = {
    year, games, box: {}, players: {}, standings: Object.fromEntries(s.franchises.map((f) => [f.id, emptyTotals()])),
    league: emptyLeagueTotals(), lastWeek: null, lastProcessed: null, champion: null, postseason: null, payroll: {}, paidWeeks: 0,
  }
  s = { ...s, yearPlan: plan, season, lastSeason: s.season && s.season.year !== year ? s.season : s.lastSeason, rngState: rng.state() }
  return s
}

/** Safety net for a season phase reached without a schedule (older saves): build it now. */
export const ensureSchedule = (s: GameState): GameState => (s.season?.year === s.clock.leagueYear ? s : scheduleYear(s))

/** The league's competitive order (§12), best first. */
export function standingsOrder(s: GameState, season: SeasonState, ids: string[]): string[] {
  return rankTeams(rankContext(s, season), ids)
}

export { postseasonGames } from './playoffs'
