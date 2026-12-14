import type { GameState } from '@/types/game'
import { lookRng } from '../scouting/perception'
import { averageTeams, buildGameInput, type MatchupOptions } from './adapter'
import { simulateGame } from './game'
import type { GameInput, GameResult, SimTeam } from './types'

// Developer test harness (§16): the same engine on an isolated copy of a saved league. Every
// game is independent (condition and rosters reset) and has its own seed derived from the
// harness seed and its run index, so a run reproduces exactly and any one game can be replayed
// alone with a detailed trace. Never writes to the live save.

/**
 * Who plays (Jeff, Dec 12): the chosen pair; a random pair of the league's teams each game
 * (league-wide averages); or two hypothetical medium teams (`averageTeams`) under the league's
 * rules, with the home city, weather and crowd of a random franchise each game.
 */
export type HarnessTeams = 'pair' | 'random' | 'average'

export interface HarnessOptions {
  homeId: string
  awayId: string
  teams?: HarnessTeams
  games: number
  seed: number
  /** Swap home and away every other game (symmetry and home-advantage checks). */
  alternateHome?: boolean
  /** Controlled comparisons: adjust the built input before simulating (e.g. prohibit passing). */
  tweak?: (input: GameInput) => GameInput
}

/** Seed of game `index` in a run. */
export const gameSeed = (seed: number, index: number) => (lookRng('harness', seed, index).next() * 2 ** 32) >>> 0

export function matchupFor(o: HarnessOptions, index: number, s?: GameState): MatchupOptions {
  let homeId = o.homeId
  let awayId = o.awayId
  if (o.teams && o.teams !== 'pair' && s && s.franchises.length > 1) {
    // Two different franchises, drawn from the game's own stream so a run reproduces.
    const rng = lookRng('harness-pair', o.seed, index)
    const ids = s.franchises.map((f) => f.id)
    const h = Math.floor(rng.next() * ids.length)
    const a = (h + 1 + Math.floor(rng.next() * (ids.length - 1))) % ids.length
    homeId = ids[h]!
    awayId = ids[a]!
  } else if (o.alternateHome && index % 2 === 1) {
    homeId = o.awayId
    awayId = o.homeId
  }
  return {
    homeId,
    awayId,
    seed: gameSeed(o.seed, index),
    gameId: `test-${o.seed}-${index}`,
  }
}

export function simulateOne(s: GameState, o: HarnessOptions, index: number, detailed = false): GameResult {
  let input = buildGameInput(s, { ...matchupFor(o, index, s), detailed, freshCondition: true })
  if (o.teams === 'average') {
    // Average teams in place of the drawn pair; the away side keeps the trip's fatigue.
    const [home, away] = averageFor(s, input.date)
    const travel = input.away.players[0]?.fatigue ?? 0
    input = { ...input, home, away: { ...away, players: away.players.map((p) => ({ ...p, fatigue: travel })) }, ownerTeamId: null }
  }
  return simulateGame(o.tweak ? o.tweak(input) : input)
}

/** Run games in slices so a screen can stay responsive; returns each slice's results. */
export function* runSeries(s: GameState, o: HarnessOptions, sliceSize = 25): Generator<GameResult[], void, void> {
  for (let start = 0; start < o.games; start += sliceSize) {
    const out: GameResult[] = []
    for (let i = start; i < Math.min(o.games, start + sliceSize); i++) out.push(simulateOne(s, o, i))
    yield out
  }
}

export function runAll(s: GameState, o: HarnessOptions): GameResult[] {
  const all: GameResult[] = []
  for (const slice of runSeries(s, o)) all.push(...slice)
  return all
}

const averageMemo = new WeakMap<GameState, { date: string; teams: [SimTeam, SimTeam] }>()
function averageFor(s: GameState, date: string): [SimTeam, SimTeam] {
  const hit = averageMemo.get(s)
  if (hit && hit.date === date) return hit.teams
  const teams = averageTeams(s, date)
  averageMemo.set(s, { date, teams })
  return teams
}

// ---- Summary ----

export interface Distribution {
  label: string
  /** Bucket labels and shares (0-1). */
  buckets: { label: string; share: number }[]
}

export interface TeamSummary {
  teamId: string
  wins: number
  losses: number
  ties: number
  points: number
  /** Per team-game averages. */
  avg: Record<string, number>
}

export interface HarnessSummary {
  games: number
  homeWins: number
  awayWins: number
  ties: number
  teams: [TeamSummary, TeamSummary]
  /** Per team-game averages across both teams. */
  league: Record<string, number>
  distributions: Distribution[]
  /** Every injury in the run, in non-overlapping categories (they add up to the total), plus the career-ending subset. */
  injuries: { label: string; count: number; perGame: number; subset?: boolean }[]
}

const METRICS = [
  'points', 'plays', 'rushAtt', 'rushYds', 'ypc', 'rushExplosivePct', 'rushNegativePct', 'firstDowns', 'passAtt', 'passComp', 'passYds',
  'fumbles', 'fumblesLost', 'penalties', 'penaltyYds', 'punts', 'fga', 'fgm', 'convKickAtt', 'convKickMade', 'drives', 'touchdowns',
  'injuries', 'seriousInjuries', 'elapsedMin', 'liveMin', 'lateGamePerf', 'leadChanges',
] as const

function teamGameMetrics(g: GameResult, side: 0 | 1): Record<string, number> {
  const t = g.team[side]
  const rushes = g.plays.filter((p) => p.offense === side && p.type === 'rush' && !p.penalty?.nullified)
  const ids = new Set(side === 0 ? Object.keys(g.playerStats).filter((id) => g.condition.find((c) => c.playerId === id)?.teamId === g.homeId) : Object.keys(g.playerStats).filter((id) => g.condition.find((c) => c.playerId === id)?.teamId === g.awayId))
  let lost = 0
  let convAtt = 0
  let convMade = 0
  for (const id of ids) {
    const st = g.playerStats[id]!
    lost += st.fumblesLost ?? 0
    convAtt += st.convKickAtt ?? 0
    convMade += st.convKickMade ?? 0
  }
  const teamId = side === 0 ? g.homeId : g.awayId
  return {
    points: t.points,
    plays: t.plays,
    rushAtt: t.rushAtt,
    rushYds: t.rushYds,
    ypc: t.rushAtt ? t.rushYds / t.rushAtt : 0,
    rushExplosivePct: rushes.length ? (100 * rushes.filter((p) => p.yards >= 10).length) / rushes.length : 0,
    rushNegativePct: rushes.length ? (100 * rushes.filter((p) => p.yards < 0).length) / rushes.length : 0,
    firstDowns: t.firstDowns,
    passAtt: t.passAtt,
    passComp: t.passComp,
    passYds: t.passYds,
    fumbles: t.fumbles,
    fumblesLost: lost,
    penalties: t.penalties,
    penaltyYds: t.penaltyYds,
    punts: t.punts,
    fga: t.fga,
    fgm: t.fgm,
    convKickAtt: convAtt,
    convKickMade: convMade,
    drives: t.drives,
    touchdowns: g.plays.filter((p) => p.score?.kind === 'touchdown' && p.score.team === side).length,
    injuries: g.injuries.filter((i) => i.teamId === teamId).length,
    seriousInjuries: g.injuries.filter((i) => i.teamId === teamId && !i.catastrophic && (i.severity === 'serious' || i.severity === 'major')).length,
    elapsedMin: g.enjoyment.elapsedSeconds / 60,
    liveMin: g.enjoyment.liveSeconds / 60,
    lateGamePerf: g.diagnostics.lateGamePerformance,
    leadChanges: g.enjoyment.drama.leadChanges,
  }
}

function bucketize<T>(label: string, values: T[], edges: [string, (v: T) => boolean][]): Distribution {
  const n = Math.max(1, values.length)
  return { label, buckets: edges.map(([l, f]) => ({ label: l, share: values.filter(f).length / n })) }
}

/** Columns by team (a fixed pair), or by side ('Home', 'Away') when the teams change from game to game. */
export function summarize(results: GameResult[], homeId: string, awayId: string, bySide = false): HarnessSummary {
  if (bySide) [homeId, awayId] = ['Home', 'Away']
  const teams: [TeamSummary, TeamSummary] = [homeId, awayId].map((teamId) => ({ teamId, wins: 0, losses: 0, ties: 0, points: 0, avg: {} as Record<string, number> })) as [TeamSummary, TeamSummary]
  const sums: [Record<string, number>, Record<string, number>] = [{}, {}]
  const league: Record<string, number> = {}
  let homeWins = 0
  let awayWins = 0
  let ties = 0
  const points: number[] = []
  const margins: number[] = []
  const rush: number[] = []
  for (const g of results) {
    if (g.winner === 0) homeWins++
    else if (g.winner === 1) awayWins++
    else ties++
    for (const side of [0, 1] as const) {
      const teamId = side === 0 ? g.homeId : g.awayId
      const which = bySide ? side : teamId === homeId ? 0 : 1
      const m = teamGameMetrics(g, side)
      for (const k of METRICS) {
        sums[which][k] = (sums[which][k] ?? 0) + m[k]!
        league[k] = (league[k] ?? 0) + m[k]!
      }
      const won = g.winner === side
      const lostGame = g.winner !== null && g.winner !== side
      teams[which].wins += won ? 1 : 0
      teams[which].losses += lostGame ? 1 : 0
      teams[which].ties += g.winner === null ? 1 : 0
      teams[which].points += g.score[side]
      points.push(g.score[side])
    }
    margins.push(Math.abs(g.score[0] - g.score[1]))
    for (const p of g.plays) if (p.type === 'rush' && !p.penalty?.nullified) rush.push(p.yards)
  }
  const n = Math.max(1, results.length)
  for (const which of [0, 1] as const) for (const k of METRICS) teams[which].avg[k] = (sums[which][k] ?? 0) / n
  for (const k of METRICS) league[k] = (league[k] ?? 0) / (2 * n)
  const distributions = [
    bucketize('Rushing gain (yards)', rush, [['loss', (v) => v < 0], ['0-1', (v) => v >= 0 && v <= 1], ['2-4', (v) => v >= 2 && v <= 4], ['5-9', (v) => v >= 5 && v <= 9], ['10-19', (v) => v >= 10 && v <= 19], ['20+', (v) => v >= 20]]),
    bucketize('Team points', points, [['0', (v) => v === 0], ['1-5', (v) => v >= 1 && v <= 5], ['6-11', (v) => v >= 6 && v <= 11], ['12-19', (v) => v >= 12 && v <= 19], ['20-29', (v) => v >= 20 && v <= 29], ['30+', (v) => v >= 30]]),
    bucketize('Victory margin', margins, [
      ['tie', (v) => v === 0], ['1-3', (v) => v >= 1 && v <= 3], ['4-7', (v) => v >= 4 && v <= 7], ['8-13', (v) => v >= 8 && v <= 13],
      ['14-20', (v) => v >= 14 && v <= 20], ['21-27', (v) => v >= 21 && v <= 27], ['28-34', (v) => v >= 28 && v <= 34], ['35+', (v) => v >= 35],
    ]),
    // Overlapping shares of all games (not a breakdown): 1966 had 28.6% at 20+, 3.0% shutouts and no 40–0 games.
    bucketize('Lopsided games (overlapping)', results.map((g) => g.score), [
      ['20+', ([a, b]) => Math.abs(a - b) >= 20], ['30+', ([a, b]) => Math.abs(a - b) >= 30], ['shutout', ([a, b]) => a === 0 || b === 0],
      ['40+ to 0', ([a, b]) => Math.min(a, b) === 0 && Math.max(a, b) >= 40],
    ]),
  ]
  const all = results.flatMap((g) => g.injuries)
  const routine = all.filter((i) => !i.catastrophic)
  const row = (label: string, count: number, subset = false) => ({ label, count, perGame: count / n, subset })
  const injuries = [
    row('Minor', routine.filter((i) => i.severity === 'minor').length),
    row('Moderate', routine.filter((i) => i.severity === 'moderate').length),
    row('Serious', routine.filter((i) => i.severity === 'serious').length),
    row('Major', routine.filter((i) => i.severity === 'major').length),
    row('Career-ending: forced retirement (of the above)', routine.filter((i) => i.careerEnding).length, true),
    row('Catastrophic: permanent disability', all.filter((i) => i.catastrophic === 'disability').length),
    row('Catastrophic: death', all.filter((i) => i.catastrophic === 'death').length),
    row('Total', all.length),
  ]
  return { games: results.length, homeWins, awayWins, ties, teams, league, distributions, injuries }
}

/** One CSV row per game (summary); detailed traces come from replaying a game. */
export function toCsv(results: GameResult[]): string {
  const head = ['game', 'seed', 'home', 'away', 'homePts', 'awayPts', 'ot', 'plays', 'homeRushYds', 'awayRushYds', 'homeFumbles', 'awayFumbles', 'injuries', 'elapsedMin', 'leadChanges']
  const rows = results.map((g, i) => [
    i, g.seed, g.homeId, g.awayId, g.score[0], g.score[1], g.overtimePeriods, g.plays.length, g.team[0].rushYds, g.team[1].rushYds,
    g.team[0].fumbles, g.team[1].fumbles, g.injuries.length, Math.round(g.enjoyment.elapsedSeconds / 60), g.enjoyment.drama.leadChanges,
  ].join(','))
  return [head.join(','), ...rows].join('\n')
}

export const METRIC_LABELS: Record<(typeof METRICS)[number], string> = {
  points: 'Points', plays: 'Scrimmage plays', rushAtt: 'Rushes', rushYds: 'Rushing yards', ypc: 'Yards per rush', rushExplosivePct: 'Rushes 10+ yds %',
  rushNegativePct: 'Rushes for loss %', firstDowns: 'First downs', passAtt: 'Pass attempts', passComp: 'Completions', passYds: 'Net passing yards',
  fumbles: 'Fumbles', fumblesLost: 'Fumbles lost', penalties: 'Penalties', penaltyYds: 'Penalty yards', punts: 'Punts', fga: 'FG attempts', fgm: 'FG made',
  convKickAtt: 'Conversion kicks', convKickMade: 'Conversions made', drives: 'Drives', touchdowns: 'Touchdowns', injuries: 'Injuries', seriousInjuries: 'Serious+ injuries',
  elapsedMin: 'Elapsed minutes', liveMin: 'Live-action minutes', lateGamePerf: 'Late-game performance', leadChanges: 'Lead changes',
}
export const SUMMARY_METRICS = METRICS
