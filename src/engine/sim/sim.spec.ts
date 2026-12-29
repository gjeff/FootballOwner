import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { ENGINE_VERSION } from '@/data/sim'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { buildGameInput } from './adapter'
import { simulateGame } from './game'
import { runAll, simulateOne, summarize } from './harness'
import type { GameInput, GameResult, SimRules } from './types'
import { createStaffedGame } from '../testSupport'
import { finalCuts } from '../acquisition/cuts'

const league = (seed = 7): GameState =>
  // Regular-season rosters (final cuts made), as games are played with them.
  finalCuts(createStaffedGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, seed), { delegated: true })

const s = league()
const [A, B] = s.franchises.map((f) => f.id) as [string, string]
const game = (seed: number, tweak?: (i: GameInput) => GameInput) => {
  const input = buildGameInput(s, { homeId: A, awayId: B, seed })
  return simulateGame(tweak ? tweak(input) : input)
}

/** Passing, four downs, four periods, unlimited substitution, traditional kickoffs: exercises the other code paths. */
const modern = (i: GameInput): GameInput => ({
  ...i,
  rules: {
    ...i.rules, fieldLength: 100, endZoneDepth: 10, gameMinutes: 60, periods: 4, overtime: 'suddenDeath', overtimeMinutes: 10, downs: 4, firstDownDistance: 10,
    forwardPass: true, passingFreedom: 8, blockingFreedom: 3, hashMarkWidth: 0.15, points: { touchdown: 6, fieldGoal: 3, safety: 2, kickConversion: 1, playConversion: 2 },
    kickConversionDistance: 15, goalpostAtEndLine: true, kickoffLocation: 35, touchbackLocation: 20, kickoffTouchbackLocation: 25, kickoffFormat: 'traditional',
    puntFormat: 'traditional', possessionRecovery: 'both', substitution: 'unlimited', penaltySeverity: 5, clockStoppage: 'traditional', playClock: 40, timeoutsPerHalf: 3,
  } satisfies SimRules,
  baselines: { ...i.baselines, RUSH_AVG_GAIN: 4.35, BETWEEN_PLAY_DURATION: 37, FIELD_GOAL_ACCURACY: 0.99, FIELD_GOAL_DISTANCE_EFFECT: 60, FUMBLE_RATE: 0.015, PUNT_DISTANCE: 46.8, KICKOFF_DISTANCE: 64 },
})

function reconcile(g: GameResult, r: SimRules) {
  // Scores: play-by-play scoring adds up to the final score and to the period scores.
  for (const side of [0, 1] as const) {
    const fromPlays = g.plays.filter((p) => p.score?.team === side).reduce((t, p) => t + p.score!.points, 0)
    expect(fromPlays).toBe(g.score[side])
    expect(g.periodScores[side].reduce((t, x) => t + x, 0)).toBe(g.score[side])
  }
  // Legal state on every play.
  let lastPeriod = 1
  for (const p of g.plays) {
    expect(p.clock).toBeGreaterThanOrEqual(0)
    expect(p.period).toBeGreaterThanOrEqual(lastPeriod)
    lastPeriod = p.period
    expect(p.ballOn).toBeGreaterThanOrEqual(0)
    expect(p.ballOn).toBeLessThanOrEqual(r.fieldLength)
    expect(Number.isInteger(p.yards)).toBe(true)
    if (p.down) expect(p.down).toBeLessThanOrEqual(r.downs)
  }
  // Traditional statistics exclude nullified plays: team rushing yards equal the counted rushing plays.
  for (const side of [0, 1] as const) {
    const counted = g.plays.filter((p) => p.offense === side && (p.type === 'rush' || p.type === 'scrimmageRecovery') && !p.penalty?.nullified)
    expect(g.team[side].rushAtt).toBe(counted.length)
    expect(g.team[side].rushYds).toBe(counted.reduce((t, p) => t + p.yards, 0))
  }
  // Starters: no more than the players on the field per unit.
  for (const side of [0, 1] as const) expect(g.starters[side].length).toBeLessThanOrEqual(r.playersOnField * 2)
}

describe('Football Simulation Engine', () => {
  it('is deterministic: same inputs, seed and engine version give the same game', () => {
    const a = game(11)
    const b = game(11)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(a.engineVersion).toBe(ENGINE_VERSION)
    expect(JSON.stringify(game(12).plays)).not.toBe(JSON.stringify(a.plays))
  })

  it('never changes the saved league', () => {
    const before = JSON.stringify(s)
    game(3)
    runAll(s, { homeId: A, awayId: B, games: 3, seed: 1 })
    expect(JSON.stringify(s)).toBe(before)
  })

  it('replays any harness game alone, identically (watch/skip/reopen never reruns differently)', () => {
    const o = { homeId: A, awayId: B, games: 6, seed: 42, alternateHome: true }
    const all = runAll(s, o)
    const fifth = simulateOne(s, o, 4)
    expect(JSON.stringify(fifth)).toBe(JSON.stringify(all[4]))
    expect(all[1]!.homeId).toBe(B) // alternating home
  })

  it('plays legal 1890 football: no passing, scores reconcile, nullified plays excluded', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = game(seed)
      const r = buildGameInput(s, { homeId: A, awayId: B, seed }).rules
      reconcile(g, r)
      expect(g.plays.some((p) => p.type === 'pass' || p.type === 'sack')).toBe(false)
      expect(g.plays.filter((p) => p.type === 'rugbyKickoff').length).toBeGreaterThan(0)
      expect(g.periodScores[0]).toHaveLength(2)
    }
  })

  it('handles passing, four periods, traditional kickoffs and unlimited substitution', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const g = game(seed, modern)
      reconcile(g, modern(buildGameInput(s, { homeId: A, awayId: B, seed })).rules)
      expect(g.plays.some((p) => p.type === 'pass')).toBe(true)
      expect(g.plays.some((p) => p.type === 'kickoff')).toBe(true)
    }
  })

  it('two platoons: each side keeps to its own players and specialists kick, unless no one is left (Jeff, Dec 28)', () => {
    const positions = ['QB', 'RB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'TE', 'OL', 'OL', 'OL', 'OL', 'OL', 'OL', 'DL', 'DL', 'DL', 'EDGE', 'EDGE', 'EDGE', 'LB', 'LB', 'LB', 'LB', 'DB', 'DB', 'DB', 'DB', 'DB', 'K', 'P'] as const
    const defense: string[] = ['DL', 'EDGE', 'LB', 'DB']
    const squad = (list: readonly (typeof positions)[number][]) => (i: GameInput): GameInput => {
      const m = modern(i)
      // The defenders look far better than anyone, and kick better too: still not their job.
      const team = (x: GameInput['home']) => ({
        ...x,
        players: list.map((position, n) => {
          const star = defense.includes(position)
          return { ...x.players[n % x.players.length]!, id: `${x.id}-${position}-${n}`, position, secondaryPosition: null, perceived: { pass: star ? 95 : 35, run: star ? 95 : 35 }, perceivedKicking: star ? 95 : 35 }
        }),
      })
      return { ...m, home: team(m.home), away: team(m.away) }
    }
    const at = (id: string) => id.split('-').at(-2)!
    for (let seed = 1; seed <= 6; seed++) {
      for (const [id, l] of Object.entries(game(seed, squad(positions)).playerStats)) {
        if (defense.includes(at(id))) expect([l.rushAtt ?? 0, l.targets ?? 0, l.snapsOff ?? 0, l.fga ?? 0, l.punts ?? 0]).toEqual([0, 0, 0, 0, 0])
        else expect(l.snapsDef ?? 0).toBe(0)
        if (l.fga) expect(at(id)).toBe('K')
        if (l.punts) expect(at(id)).toBe('P')
      }
    }
    // Out of linemen, someone still has to line up.
    const short = game(1, squad(positions.filter((p) => p !== 'OL' && p !== 'TE')))
    expect(Object.entries(short.playerStats).some(([id, l]) => defense.includes(at(id)) && (l.snapsOff ?? 0) > 0)).toBe(true)
  })

  it('always produces a winner in elimination games', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = game(seed, (i) => ({ ...i, elimination: true }))
      expect(g.winner).not.toBeNull()
      if (!g.decidedByLot) expect(g.score[0]).not.toBe(g.score[1])
    }
  })

  it('excludes unavailable players (medical availability is absolute)', () => {
    const victim = s.players.find((p) => p.teamId === A)!
    const hurt: GameState = { ...s, players: s.players.map((p) => (p.id === victim.id ? { ...p, unavailability: [{ type: 'INJURY' as const, startDate: '1890-01-01', expirationDate: null }] } : p)) }
    const g = simulateGame(buildGameInput(hurt, { homeId: A, awayId: B, seed: 5 }))
    expect(g.playerStats[victim.id]).toBeUndefined()
    expect(g.condition.some((c) => c.playerId === victim.id)).toBe(false)
  })

  it('reports condition, injuries and enjoyment inputs without writing anything', () => {
    const g = game(21)
    const input = buildGameInput(s, { homeId: A, awayId: B, seed: 21 })
    expect(g.condition.length).toBe(input.home.players.length + input.away.players.length)
    for (const c of g.condition) {
      expect(c.accumulatedFatigue).toBeGreaterThanOrEqual(0)
      expect(c.accumulatedFatigue).toBeLessThanOrEqual(100)
    }
    for (const i of g.injuries) {
      if (i.severity === 'minor') expect(i.days).toBeLessThanOrEqual(6)
      else expect(i.days).toBeGreaterThan(6)
    }
    expect(g.enjoyment.elapsedSeconds).toBeGreaterThan(90 * 60)
    expect(g.enjoyment.liveSeconds).toBeLessThan(g.enjoyment.elapsedSeconds)
    expect(g.plays.filter((p) => p.highlight).length).toBeGreaterThan(0)
  })

  it('lands near the 1890 baselines with roughly equal teams (provisional calibration)', () => {
    // The two most evenly matched clubs (a 60-game trial: 16 games picked pairs that really split
    // about 1:2). Roster and coaching averages couldn't find them reliably
    // (lineups, positional needs and coaching specialty all matter), so a short trial series picks
    // the closest pair; the check itself is a separate, longer series with another seed.
    const ids = s.franchises.map((f) => f.id)
    const pairs = ids.flatMap((x, i) => ids.slice(i + 1).map((y) => [x, y] as const))
    const share = (x: string, y: string) => {
      const sum = summarize(runAll(s, { homeId: x, awayId: y, games: 60, seed: 3, alternateHome: true }), x, y)
      return Math.abs(sum.teams[0].wins / Math.max(1, sum.teams[0].wins + sum.teams[1].wins) - 0.5)
    }
    const [X, Y] = pairs.map((p) => ({ p, d: share(p[0], p[1]) })).sort((a, b) => a.d - b.d)[0]!.p
    const res = runAll(s, { homeId: X, awayId: Y, games: 120, seed: 9, alternateHome: true })
    const sum = summarize(res, X, Y)
    expect(sum.league.ypc).toBeGreaterThan(2)
    expect(sum.league.ypc).toBeLessThan(3)
    expect(sum.league.rushExplosivePct).toBeLessThan(7)
    expect(sum.league.rushAtt).toBeGreaterThan(60)
    expect(sum.league.fumbles).toBeGreaterThan(4)
    expect(sum.league.fumbles).toBeLessThan(10)
    expect(sum.league.lateGamePerf).toBeGreaterThan(0.55)
    expect(sum.league.lateGamePerf).toBeLessThan(0.85)
    // Symmetry: alternating home, neither side runs away with it.
    expect(sum.teams[0].wins / Math.max(1, sum.teams[0].wins + sum.teams[1].wins)).toBeGreaterThan(0.3)
    expect(sum.teams[0].wins / Math.max(1, sum.teams[0].wins + sum.teams[1].wins)).toBeLessThan(0.7)
  })

  it('better blocking gains more rushing yards; improving both sides equally changes little', () => {
    const boost = (ids: Set<string>) => (i: GameInput): GameInput => {
      const up = (t: GameInput['home']) => ({ ...t, players: t.players.map((p) => (ids.has(t.id) ? { ...p, attributes: { ...p.attributes, runBlocking: Math.min(100, p.attributes.runBlocking + 20) } } : p)) })
      return { ...i, home: up(i.home), away: up(i.away) }
    }
    const ypc = (res: GameResult[], team: string) => {
      let att = 0
      let yds = 0
      for (const g of res) {
        const side = g.homeId === team ? 0 : 1
        att += g.team[side].rushAtt
        yds += g.team[side].rushYds
      }
      return yds / att
    }
    const o = { homeId: A, awayId: B, games: 80, seed: 77, alternateHome: true }
    const base = runAll(s, o)
    const oneSide = runAll(s, { ...o, tweak: boost(new Set([A])) })
    const both = runAll(s, { ...o, tweak: boost(new Set([A, B])) })
    expect(ypc(oneSide, A)).toBeGreaterThan(ypc(base, A) + 0.2)
    expect(Math.abs(ypc(both, A) - ypc(base, A))).toBeLessThan(0.25)
  })
})
