import {
  ATTENDANCE_WEATHER, CHAMPIONSHIP_CROWD, CONTACT_PRACTICE, IMPORTANCE, PHYSICAL_LOSS_SHARES, PRACTICE_FATIGUE_PER_SESSION,
  PRACTICE_SESSIONS_PER_WEEK, PRACTICE_SEVERITY, SEVERITY_WEIGHT,
} from '@/data/season'
import { DURABILITY_DOUBLING, SEVERITY_DAYS } from '@/data/sim'
import type { GameResult, GameState } from '@/types/game'
import type { Player, PlayerUnavailability, RetiredPerson } from '@/types/people'
import type { GameBox, ScheduledGame, SeasonPart, SeasonState, TeamSeasonTotals } from '@/types/season'
import { addDays, daysBetween } from '../calendar/dates'
import { weeksIn } from '../calendar/plan'
import { fireEvent } from '../events/engine'
import { estimateTickets, gameCrowd } from '../finance/estimators'
import { isAvailable } from '../league/availability'
import { fillRosters } from '../league/universe/acquisition'
import { stampSeasonRosters } from '../acquisition/contracts'
import { inSeasonTrades } from '../acquisition/trades'
import { teamFullName } from '../league/teamNames'
import { trimRosters } from '../labor/strikes'
import { currentSalary } from '../labor/market'
import { optionRule } from '../rules/rules'
import { pruneViews, reassessAfterInjury, viewFor } from '../scouting/perception'
import { ageThresholds } from '../talent/thresholds'
import { createRng, type Rng } from '../util/rng'
import { buildGameInput } from '../sim/adapter'
import { simulateGame } from '../sim/game'
import { injuryRetirementRisk } from '../sim/injury'
import { simBaselines } from '../sim/rules'
import type { GameResult as SimGameResult, InjuryOutcome, Severity, StatLine, Weather } from '../sim/types'
import { judgeEnjoyment, rememberEnjoyment, weekEnjoyment, weekParts } from '../world/enjoyment'
import { weekPopularity } from '../world/popularity'
import { fameGained, pickPlayersOfGame } from './playersOfGame'
import { namePlayersOfMonth } from './playerOfMonth'
import { freezePostseason } from './playoffs'
import { emptyTeamTotals, ensureSchedule, postseasonGames } from './schedule'

/** Comeback stories in the news each Game Week (Jeff, Dec 13: one or two, not every one). */
const COMEBACK_STORIES_PER_WEEK = 2

/** "the third quarter", "the second half", "the first period": where a game stood at a moment. */
function periodName(period: number, periods: number): string {
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']
  if (period > periods) return 'overtime'
  const unit = periods === 4 ? 'quarter' : periods === 2 ? 'half' : 'period'
  return `the ${ORD[period - 1] ?? `${period}th`} ${unit}`
}

// Game Week orchestration (Football Simulation Engine §14). All games in a week are simultaneous:
// conditions, standings and importance are frozen first, every game is simulated from that same
// snapshot, then the results are applied once through the systems that own them. The whole week
// is one pure step, so the store commits it in a single save before any animation, and watching,
// skipping or reopening never reruns a game or duplicates a transaction.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function addLines(a: StatLine, b: StatLine): StatLine {
  const out: StatLine = { ...a }
  for (const [k, v] of Object.entries(b) as [keyof StatLine, number][]) out[k] = k.endsWith('Long') ? Math.max(out[k] ?? -Infinity, v) : Math.round(((out[k] ?? 0) + v) * 100) / 100
  return out
}

const partOf = (phase: ScheduledGame['phase']): SeasonPart => (phase === 'Preseason' ? 'pre' : phase === 'RegularSeason' ? 'regular' : 'post')

// ---- Preparation: elapsed-day recovery and practice (§5, §14) ----

export function severityFrom(rng: Rng, shares: readonly number[]): Severity {
  const u = rng.next()
  const [a, b, c] = shares as [number, number, number, number]
  return u < a ? 'minor' : u < a + b ? 'moderate' : u < a + b + c ? 'serious' : 'major'
}

export function injuryRecord(s: GameState, p: Player, severity: Severity, days: number, start: string, sourceId: string): PlayerUnavailability {
  const b = simBaselines(s.league.foundedYear)
  const risk = injuryRetirementRisk({ age: s.clock.leagueYear - p.birthYear, declineAge: ageThresholds(s, p.position).decline, durability: p.attributes.durability }, severity, b, s.talent.measures.careerAttractiveness)
  return { type: 'INJURY', startDate: start, expirationDate: addDays(start, Math.max(1, days)), sourceId, severity, ...(risk > 0 ? { retirementRisk: Math.round(risk * 1000) / 1000 } : {}) }
}

/**
 * Bring every player up to today: accumulated fatigue recovers by elapsed days (POST_GAME_RECOVERY),
 * in-season practice adds a little workload and its own injuries (PRACTICE_INJURY_RATE per session,
 * scaled by contact restrictions and Durability). The first week only sets the starting date.
 */
export function prepare(s: GameState, rng: Rng): GameState {
  const season = s.season!
  const today = s.clock.date
  const from = season.lastProcessed
  if (!from || from >= today) return { ...s, season: { ...season, lastProcessed: today } }
  const days = daysBetween(from, today)
  const b = simBaselines(s.league.foundedYear)
  const keep = (1 - b.POST_GAME_RECOVERY) ** days
  const contact = CONTACT_PRACTICE[optionRule(s, 'CONTACT_PRACTICE_RESTRICTIONS', 'Unrestricted')] ?? 1
  const sessions = Math.round((PRACTICE_SESSIONS_PER_WEEK * days) / 7)
  let views = s.scouting.views
  const players = s.players.map((p) => {
    let fatigue = p.fatigue * keep
    if (!p.teamId || !isAvailable(p, today)) return fatigue === p.fatigue ? p : { ...p, fatigue }
    fatigue = clamp(fatigue + sessions * PRACTICE_FATIGUE_PER_SESSION * contact * keep, 0, 100)
    const perSession = (b.PRACTICE_INJURY_RATE / 1000) * contact * 2 ** ((60 - p.attributes.durability) / DURABILITY_DOUBLING)
    if (sessions > 0 && rng.next() < 1 - (1 - perSession) ** sessions) {
      const severity = severityFrom(rng, PRACTICE_SEVERITY)
      const [lo, hi] = SEVERITY_DAYS[severity]
      const days2 = Math.round((lo + rng.next() * (hi - lo)) * (severity === 'minor' ? 1 : b.INJURY_RECOVERY_DURATION))
      const start = addDays(from, Math.floor(rng.next() * days))
      if (days2 > 0 && addDays(start, days2) > today) {
        const v = views[p.teamId]?.[p.id]
        if (v) views = { ...views, [p.teamId]: { ...views[p.teamId], [p.id]: reassessAfterInjury(s, p.teamId, p, v, SEVERITY_WEIGHT[severity]) } }
        return { ...p, fatigue, unavailability: [...p.unavailability, injuryRecord(s, p, severity, days2, start, `practice-${start}-${p.id}`)] }
      }
    }
    return { ...p, fatigue }
  })
  return { ...s, players, scouting: { ...s.scouting, views: pruneViews({ ...s, players }, views) }, season: { ...season, lastProcessed: today } }
}

// ---- Player pay by weeks on the roster (Jeff, Dec 11) ----

/** Whether a contracted player earns this week: available, striking (the strike withholds separately) or covered by CONTRACT_GUARANTEES. */
function earnsThisWeek(s: GameState, p: Player, guaranteed: boolean): boolean {
  const active = p.unavailability.filter((u) => u.startDate <= s.clock.date && (u.expirationDate === null || s.clock.date < u.expirationDate))
  return active.every((u) => u.type === 'STRIKE' || (u.type === 'INJURY' && guaranteed))
}

/** Each regular-season Game Week (byes included) pays 1/weeks of a season's salary to those who earn it. */
export function payWeek(s: GameState): GameState {
  const season = s.season
  if (!season || s.clock.phase !== 'RegularSeason' || !s.yearPlan) return s
  const weeks = Math.max(1, weeksIn(s.yearPlan, 'RegularSeason').length)
  const guaranteed = optionRule(s, 'CONTRACT_GUARANTEES', 'Game-by-Game') !== 'Game-by-Game'
  const payroll = { ...season.payroll }
  for (const p of s.players) {
    if (!p.teamId || !earnsThisWeek(s, p, guaranteed)) continue
    payroll[p.teamId] = (payroll[p.teamId] ?? 0) + (currentSalary(s, p) ?? 0) / weeks
  }
  return { ...s, season: { ...season, payroll, paidWeeks: season.paidWeeks + 1 } }
}

// ---- The week's games ----

function weekGames(s: GameState): ScheduledGame[] {
  const { phase, gameWeek, date } = s.clock
  const season = s.season!
  if (phase === 'Playoffs' || phase === 'Championship') {
    const existing = season.games.filter((g) => g.phase === phase && g.week === gameWeek)
    return existing.length ? existing.filter((g) => !g.played) : postseasonGames(s, phase, gameWeek!, date)
  }
  return season.games.filter((g) => g.phase === phase && g.week === gameWeek && !g.played)
}

function importanceOf(s: GameState, g: ScheduledGame): number {
  if (g.phase === 'Preseason') return IMPORTANCE.preseason
  if (g.phase !== 'RegularSeason') return IMPORTANCE.postseason
  const weeks = weeksIn(s.yearPlan!, 'RegularSeason').length
  return IMPORTANCE.regularStart + ((IMPORTANCE.regularEnd - IMPORTANCE.regularStart) * (g.week - 1)) / Math.max(1, weeks - 1)
}

function weatherFactor(w: Weather): number {
  if (w.indoors) return 1
  let f = w.precipitation === 'none' ? 1 : ATTENDANCE_WEATHER[w.precipitation]
  if (w.temperature < ATTENDANCE_WEATHER.coldBelow) f *= ATTENDANCE_WEATHER.cold
  return f
}

/**
 * Attendance before the game (§13: attendance first, atmosphere after): the home team's demand
 * at its price, by how much the game matters and the weather (gameCrowd).
 * Neutral championships draw on both finalists.
 */
function gate(s: GameState, g: ScheduledGame, importance: number, weather: number): { attendance: number; capacity: number; price: number } {
  const est = (id: string) => {
    const fin = s.finances[id]
    return fin ? estimateTickets(s, id, fin, fin.policies.ticketPricing) : null
  }
  if (g.neutral) {
    const a = est(g.homeId)
    const b = est(g.awayId)
    const crowd = Math.max(a?.attendance ?? 0, b?.attendance ?? 0) * CHAMPIONSHIP_CROWD * weather
    return { attendance: Math.round(crowd), capacity: Math.round(crowd * 1.1), price: ((a?.price ?? 0) + (b?.price ?? 0)) / 2 }
  }
  const t = est(g.homeId)
  const capacity = t?.capacity ?? 0
  return { attendance: Math.round(gameCrowd(t?.demand ?? 0, capacity, importance, weather)), capacity, price: t?.price ?? 0 }
}

/**
 * Simulate every game of the current Game Week from one frozen snapshot, then apply the results.
 * `play` is the football itself: the real engine, except on the dev Financial Simulation screen,
 * which also goes without trades during the season to save time.
 */
export function playGameWeek(start: GameState, play: typeof simulateGame = simulateGame): GameState {
  if (start.clock.gameWeek === null || start.clock.phase === 'EndOfLeagueYear') return start
  let s = freezePostseason(ensureSchedule(start))
  if (!s.season) return s
  const rng = createRng(s.rngState)
  s = prepare(s, rng)
  // Returning players over the limit are released; open spots (injury, strike) are filled.
  s = trimRosters(s)
  s = { ...s, rngState: rng.state() }
  s = fillRosters(s)
  // Everyone on a roster once the regular season is under way has a season on his record.
  if (s.clock.phase !== 'Preseason') s = stampSeasonRosters(s)
  s = payWeek(s)
  // In-season trade windows up to the deadline (Player Acquisition §7).
  if (play === simulateGame) s = inSeasonTrades(s)
  const games = weekGames(s)
  if (!games.length) return s
  const rng2 = createRng(s.rngState)
  const frozen = s
  const played = games.map((g) => {
    const seed = Math.floor(rng2.next() * 2 ** 32) >>> 0
    const importance = importanceOf(frozen, g)
    const input = buildGameInput(frozen, {
      homeId: g.homeId, awayId: g.awayId, seed, date: g.date, gameId: g.id, neutralSite: g.neutral, elimination: g.elimination, importance,
    })
    const g0 = gate(frozen, g, importance, weatherFactor(input.weather))
    const attendance = g0.attendance
    const result = play({ ...input, attendance, capacity: g0.capacity || input.capacity })
    return { g, result, attendance, price: g0.price }
  })
  const applied = applyWeek({ ...s, rngState: rng2.state() }, played)
  return applied.clock.phase === 'RegularSeason' ? namePlayersOfMonth(popularityWeek(applied, played)) : applied
}

/** A regular-season Game Week's popularity (Popularity §24.4), from the games just played. */
function popularityWeek(s: GameState, played: { result: SimGameResult; attendance: number }[]): GameState {
  const weeks = weeksIn(s.yearPlan!, 'RegularSeason').length
  const { enjoyment, expectation } = judgeEnjoyment(weekEnjoyment(played), s.world.enjoyment, weeks)
  const { world, teams } = weekPopularity(s, enjoyment, weeks)
  const enjoymentWhy = rememberEnjoyment(s.world.enjoymentWhy, s.clock.leagueYear, enjoyment, weekParts(played), weeks)
  return { ...s, world: { ...world, enjoyment: expectation, enjoymentWhy }, franchises: teams }
}

// ---- Applying results through their owners ----

function addTeam(t: TeamSeasonTotals, mine: SimGameResult['team'][0], theirs: SimGameResult['team'][0], result: 'W' | 'L' | 'T'): TeamSeasonTotals {
  return {
    games: t.games + 1,
    wins: t.wins + (result === 'W' ? 1 : 0),
    losses: t.losses + (result === 'L' ? 1 : 0),
    ties: t.ties + (result === 'T' ? 1 : 0),
    pointsFor: t.pointsFor + mine.points,
    pointsAgainst: t.pointsAgainst + theirs.points,
    rushAtt: t.rushAtt + mine.rushAtt,
    rushYds: t.rushYds + mine.rushYds,
    passAtt: t.passAtt + mine.passAtt,
    passYds: t.passYds + mine.passYds,
    rushYdsAllowed: t.rushYdsAllowed + theirs.rushYds,
    passYdsAllowed: t.passYdsAllowed + theirs.passYds,
    giveaways: t.giveaways + mine.giveaways,
    takeaways: t.takeaways + theirs.giveaways,
    penalties: t.penalties + mine.penalties,
    penaltyYds: t.penaltyYds + mine.penaltyYds,
  }
}

function addLeague(l: SeasonState['league'], r: SimGameResult, attendance: number): SeasonState['league'] {
  const [h, a] = r.team
  const both = (k: keyof typeof h) => (h[k] as number) + (a[k] as number)
  return {
    games: l.games + 1,
    points: l.points + h.points + a.points,
    touchdowns: l.touchdowns + r.plays.filter((p) => p.score?.kind === 'touchdown').length,
    plays: l.plays + both('plays'),
    rushAtt: l.rushAtt + both('rushAtt'),
    rushYds: l.rushYds + both('rushYds'),
    passAtt: l.passAtt + both('passAtt'),
    passComp: l.passComp + both('passComp'),
    passYds: l.passYds + both('passYds'),
    firstDowns: l.firstDowns + both('firstDowns'),
    fumbles: l.fumbles + both('fumbles'),
    giveaways: l.giveaways + both('giveaways'),
    penalties: l.penalties + both('penalties'),
    penaltyYds: l.penaltyYds + both('penaltyYds'),
    punts: l.punts + both('punts'),
    fga: l.fga + both('fga'),
    fgm: l.fgm + both('fgm'),
    drives: l.drives + both('drives'),
    elapsedSeconds: l.elapsedSeconds + r.enjoyment.elapsedSeconds,
    liveSeconds: l.liveSeconds + r.enjoyment.liveSeconds,
    badCalls: l.badCalls + r.enjoyment.badCalls,
    injuries: l.injuries + r.injuries.length,
    seriousInjuries: l.seriousInjuries + r.enjoyment.seriousInjuries,
    careerEndingRisk: l.careerEndingRisk + r.injuries.reduce((t, i) => t + i.retirementRisk, 0),
    catastrophic: l.catastrophic + r.enjoyment.catastrophic,
    ties: l.ties + (r.winner === null ? 1 : 0),
    shutouts: l.shutouts + (h.points === 0 ? 1 : 0) + (a.points === 0 ? 1 : 0),
    marginTotal: l.marginTotal + Math.abs(h.points - a.points),
    leadChanges: l.leadChanges + r.enjoyment.drama.leadChanges,
    attendance: l.attendance + attendance,
  }
}

/** Permanent physical damage and Durability loss (§6), applied at once. */
function damage(p: Player, inj: InjuryOutcome): Player {
  if (!inj.durabilityLoss && !inj.physicalLoss) return p
  const a = { ...p.attributes, durability: clamp(Math.round(p.attributes.durability - inj.durabilityLoss), 1, 100) }
  for (const [k, share] of Object.entries(PHYSICAL_LOSS_SHARES) as [keyof typeof PHYSICAL_LOSS_SHARES, number][]) a[k] = clamp(Math.round(a[k] - inj.physicalLoss * share), 1, 100)
  return { ...p, attributes: a }
}

export function applyWeek(s: GameState, played: { g: ScheduledGame; result: SimGameResult; attendance: number; price: number }[]): GameState {
  const season = s.season!
  const year = season.year
  const byId = new Map(s.players.map((p) => [p.id, p]))
  const standings = { ...season.standings }
  const seasonPlayers = { ...season.players }
  const box: Record<string, GameBox> = { ...season.box }
  let league = season.league
  const results: GameResult[] = [...s.results]
  const retired: RetiredPerson[] = []
  let views = s.scouting.views
  const events: { id: string; ctx: Record<string, unknown> }[] = []
  const comebacks: { deficit: number; mine: boolean; event: { id: string; ctx: Record<string, unknown> } }[] = []
  const decisions = [...s.decisions]
  const name = (id: string) => {
    const f = s.franchises.find((x) => x.id === id)
    return f ? teamFullName(f) : id
  }

  for (const { g, result: r, attendance, price } of played) {
    const part = partOf(g.phase)
    // Players of the game (Jeff, Dec 28): counted on their stat lines, and a little better known for it.
    const best = pickPlayersOfGame(r)
    const lines = { ...r.playerStats }
    best.forEach((b, side) => {
      if (!b) return
      lines[b.overall] = { ...lines[b.overall], pog: 1 }
      if (part === 'pre') return
      for (const [id, gain] of fameGained(b, r.winner !== null && r.winner !== side, (x) => byId.get(x)?.fame ?? 0)) {
        const p = byId.get(id)
        if (p) byId.set(id, { ...p, fame: Math.round((p.fame + gain) * 10) / 10 })
      }
    })
    box[g.id] = { attendance, price, score: r.score, overtime: r.overtimePeriods > 0, teams: r.team, players: lines, best }
    results.push({ id: g.id, leagueYear: year, phase: g.phase, gameWeek: g.week, date: g.date, homeId: g.homeId, awayId: g.awayId, neutral: g.neutral, homeScore: r.score[0], awayScore: r.score[1] })
    if (part === 'regular') {
      const res = (side: 0 | 1) => (r.winner === null ? 'T' : r.winner === side ? 'W' : 'L')
      standings[g.homeId] = addTeam(standings[g.homeId] ?? emptyTeamTotals(), r.team[0], r.team[1], res(0))
      standings[g.awayId] = addTeam(standings[g.awayId] ?? emptyTeamTotals(), r.team[1], r.team[0], res(1))
    }
    if (part !== 'pre') league = addLeague(league, r, attendance)
    // Season lines (traditional stats from non-nullified plays; performance evidence from all).
    const teamOf = new Map(r.condition.map((c) => [c.playerId, c.teamId]))
    for (const [pid, line] of Object.entries(lines)) {
      const prev = seasonPlayers[pid] ?? { teamId: teamOf.get(pid) ?? '', pre: {}, regular: {}, post: {} }
      seasonPlayers[pid] = { ...prev, teamId: teamOf.get(pid) ?? prev.teamId, [part]: addLines(prev[part], line) }
    }
    // Condition: accumulated fatigue persists; recovery comes with elapsed days.
    for (const c of r.condition) {
      const p = byId.get(c.playerId)
      if (p) byId.set(p.id, { ...p, fatigue: c.accumulatedFatigue })
    }
    // Injuries: availability, permanent damage, medical reassessment; catastrophic outcomes once.
    for (const inj of r.injuries) {
      const p = byId.get(inj.playerId)
      if (!p) continue
      if (inj.catastrophic) {
        byId.delete(p.id)
        retired.push({ id: p.id, kind: 'player', firstName: p.firstName, lastName: p.lastName, birthYear: p.birthYear, retiredYear: year, position: p.position, seasons: p.seasons, reason: inj.catastrophic === 'death' ? 'deceased' : 'disability', ...(p.look ? { look: p.look } : {}) })
        events.push({ id: inj.catastrophic === 'death' ? 'CATASTROPHIC_INJURY_DEATH' : 'CATASTROPHIC_INJURY_DISABILITY', ctx: { playerName: `${p.firstName} ${p.lastName}`, teamName: name(inj.teamId), teamId: inj.teamId } })
        decisions.push({ id: `catastrophe-${g.id}-${p.id}`, kind: 'catastrophicInjury', mandatory: false, createdOn: g.date, refs: { playerId: p.id, franchiseId: inj.teamId } })
        continue
      }
      let next = damage(p, inj)
      if (inj.days > 0) {
        const record: PlayerUnavailability = {
          type: 'INJURY', startDate: g.date, expirationDate: addDays(g.date, inj.days), sourceId: `inj-${g.id}-${p.id}`, severity: inj.severity,
          ...(inj.retirementRisk > 0 ? { retirementRisk: inj.retirementRisk } : {}),
        }
        next = { ...next, unavailability: [...next.unavailability, record] }
      }
      byId.set(p.id, next)
      const v = p.teamId ? views[p.teamId]?.[p.id] : undefined
      if (p.teamId && v) views = { ...views, [p.teamId]: { ...views[p.teamId], [p.id]: reassessAfterInjury(s, p.teamId, next, viewFor(s, views[p.teamId]!, p.teamId, next, true), SEVERITY_WEIGHT[inj.severity]) } }
    }
    for (const e of r.events) {
      if (e.kind === 'upset' && e.teamId && part !== 'pre') events.push({ id: 'GAME_UPSET', ctx: { teamId: e.teamId, teamName: name(e.teamId), opponentName: name(e.teamId === g.homeId ? g.awayId : g.homeId), score: `${Math.max(...r.score)}-${Math.min(...r.score)}` } })
      if (e.kind === 'comeback' && e.teamId && part !== 'pre') {
        const d = e.data ?? {}
        const period = d.period ?? 1
        const periods = d.periods ?? 4
        // An early hole isn't much of a comeback story: not from a first quarter.
        if (periods >= 4 && period < 2) continue
        comebacks.push({
          // Deep and late ranks first.
          deficit: (d.deficit ?? 0) * (Math.min(period, periods) / periods),
          mine: g.homeId === s.userFranchiseId || g.awayId === s.userFranchiseId,
          event: {
            id: 'GAME_COMEBACK',
            ctx: {
              teamId: e.teamId, teamName: name(e.teamId), opponentName: name(e.teamId === g.homeId ? g.awayId : g.homeId), score: `${Math.max(...r.score)}-${Math.min(...r.score)}`,
              deficit: d.deficit ?? 0, trailScore: `${d.trailingAgainst ?? 0}-${d.trailingFor ?? 0}`, periodName: periodName(d.period ?? 1, d.periods ?? 4),
            },
          },
        })
      }
    }
  }

  const playedIds = new Set(played.map((x) => x.g.id))
  const newGames = played.filter((x) => !season.games.some((g) => g.id === x.g.id)).map((x) => x.g)
  const games = [...season.games, ...newGames].map((g) => (playedIds.has(g.id) ? { ...g, played: true } : g))
  const { phase, gameWeek } = s.clock
  const championship = played.find((x) => x.g.phase === 'Championship')
  const champion = championship ? (championship.result.winner === 0 ? championship.g.homeId : championship.g.awayId) : season.champion
  let next: GameState = {
    ...s,
    players: s.players.filter((p) => byId.has(p.id)).map((p) => byId.get(p.id)!),
    retired: [...s.retired, ...retired],
    results,
    decisions,
    scouting: { ...s.scouting, views },
    season: { ...season, games, box, players: seasonPlayers, standings, league, champion, lastWeek: { key: `${year}:${phase}:${gameWeek}`, results: played.map((x) => x.result) } },
    // Last season's per-game detail is dropped once the new regular season begins (§15).
    lastSeason: phase === 'RegularSeason' ? null : s.lastSeason,
  }
  // At most COMEBACK_STORIES_PER_WEEK comeback stories a week (Jeff, Dec 13): the owner's game first, then the deepest and latest.
  comebacks.sort((a, b) => Number(b.mine) - Number(a.mine) || b.deficit - a.deficit)
  for (const c of comebacks.slice(0, COMEBACK_STORIES_PER_WEEK)) events.push(c.event)
  for (const e of events) next = fireEvent(next, e.id, e.ctx)
  return next
}
