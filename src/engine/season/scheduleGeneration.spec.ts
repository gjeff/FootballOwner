import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState, RuleValue } from '@/types/game'
import type { SeasonState, TeamSeasonTotals } from '@/types/season'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { divisionCount, generateAlignment, realign, simplerStructure, structureFits } from '../league/alignment'
import { formatRuleValue, validatePending } from '../rules/validate'
import { getRule, isOptionAvailable } from '../rules/rules'
import { createRng } from '../util/rng'
import { focusedGroupGames, generateSchedule, scheduleYear } from './schedule'
import { consensusChampion } from './close'
import { postseasonGames, qualify, statusMarks } from './playoffs'
import { rankContext, rankTeams } from './standings'
import { emptyTeamTotals } from './schedule'

// Schedule Generation, Standings & Playoffs (Draft 2) with the review decisions of Dec 13.

const game = (year: number, teams: number, city: string, seed = 5) =>
  createNewGame({ startYear: year, cityId: city, teamLocationName: 'Home', leagueName: 'The League', teamCount: teams, options: buildOptions('normal', getEra(year)) }, seed)
const g1890 = game(1890, 6, 'canton-oh')
const g2026 = game(2026, 32, 'oklahoma-city-ok')

function withRules(s: GameState, rules: Record<string, RuleValue>, teams?: number): GameState {
  const franchises = teams ? s.franchises.slice(0, teams) : s.franchises
  const enacted = { ...s.rules.enacted, ...rules }
  const structure = String(enacted.DIVISION_STRUCTURE)
  return { ...s, franchises, rules: { ...s.rules, enacted }, league: { ...s.league, alignment: generateAlignment(franchises, structure) } }
}

/** The hard requirements of §10, and the shares that show the mode. */
function check(s: GameState, byes = 0) {
  const sched = generateSchedule(s, createRng(11))
  const ids = s.franchises.map((f) => f.id)
  const games = new Map(ids.map((id) => [id, 0]))
  const home = new Map(ids.map((id) => [id, 0]))
  for (const week of sched.regular) {
    const seen = new Set<string>()
    for (const [h, a] of week) {
      expect(h).not.toBe(a)
      expect(seen.has(h) || seen.has(a)).toBe(false)
      seen.add(h).add(a)
      games.set(h, games.get(h)! + 1)
      games.set(a, games.get(a)! + 1)
      home.set(h, home.get(h)! + 1)
    }
  }
  for (const id of ids) {
    expect(sched.regular.length - games.get(id)!).toBeGreaterThanOrEqual(byes)
    expect(Math.abs(2 * home.get(id)! - games.get(id)!)).toBeLessThanOrEqual(1)
  }
  const conf = new Map<string, string>()
  const div = new Map<string, string>()
  for (const c of s.league.alignment.conferences) {
    for (const d of c.divisions) {
      for (const id of d.teamIds) {
        conf.set(id, c.id)
        div.set(id, d.id)
      }
    }
  }
  const all = sched.regular.flat()
  return {
    sched,
    games: [...games.values()],
    inDivision: all.filter(([h, a]) => div.get(h) === div.get(a)).length / all.length,
    inConference: all.filter(([h, a]) => conf.get(h) === conf.get(a)).length / all.length,
  }
}

describe('alignment (review §1-§6)', () => {
  it('sizes divisions: about four, at most four a group until a division would pass ten', () => {
    expect(divisionCount(16)).toBe(4)
    expect(divisionCount(14)).toBe(3)
    expect(divisionCount(25)).toBe(4)
    expect(divisionCount(32)).toBe(4)
    expect(divisionCount(50)).toBe(5)
    expect(divisionCount(6)).toBe(1)
  })

  it('knows the smallest leagues each structure fits, and falls back to a simpler one', () => {
    expect(structureFits('Divisions', 8)).toBe(true)
    expect(structureFits('Divisions', 7)).toBe(false)
    expect(structureFits('Conferences', 8)).toBe(true)
    expect(structureFits('Conferences', 7)).toBe(false)
    expect(structureFits('Conferences & Divisions', 16)).toBe(true)
    expect(structureFits('Conferences & Divisions', 15)).toBe(false)
    expect(simplerStructure('Conferences & Divisions', 12)).toBe('Conferences')
    expect(simplerStructure('Conferences & Divisions', 6)).toBe('Single League')
    expect(simplerStructure('Divisions', 7)).toBe('Single League')
    expect(isOptionAvailable(g1890, 'DIVISION_STRUCTURE', 'Divisions')).toBe(false)
  })

  it('keeps existing groups when a team leaves, moving only what rebalancing needs', () => {
    const before = generateAlignment(g2026.franchises, 'Conferences & Divisions')
    const after = realign(before, g2026.franchises.slice(1), 'Conferences & Divisions')
    const where = (a: typeof before) => new Map(a.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teamIds.map((id) => [id, d.id] as const))))
    const was = where(before)
    const now = where(after)
    const moved = [...now].filter(([id, d]) => was.get(id) !== d).length
    expect(now.size).toBe(31)
    expect(moved).toBeLessThanOrEqual(2)
    const sizes = after.conferences.map((c) => c.divisions.flatMap((d) => d.teamIds).length).sort()
    expect(sizes).toEqual([15, 16])
    expect(after.conferences.map((c) => c.name)).toEqual(before.conferences.map((c) => c.name))
  })
})

describe('schedule generation (§4-§10)', () => {
  it('the Focused formula: every rival once, another round when outside games would pass twice inside', () => {
    expect([5, 10, 15, 20].map((g) => focusedGroupGames(g, 3))).toEqual([3, 6, 6, 9])
    expect(focusedGroupGames(2, 3)).toBe(2)
  })

  it('1890: everyone once plus one rematch, three home games each, six weeks', () => {
    const { sched, games } = check(g1890)
    expect(sched.regular).toHaveLength(6)
    expect(games.every((n) => n === 6)).toBe(true)
    const pairs = new Map<string, number>()
    for (const [h, a] of sched.regular.flat()) pairs.set([h, a].sort().join(), (pairs.get([h, a].sort().join()) ?? 0) + 1)
    expect(pairs.size).toBe(15)
  })

  it('2026: Focused with conferences and divisions, one bye each', () => {
    const { sched, games, inDivision, inConference } = check(g2026, 1)
    expect(sched.regular).toHaveLength(18)
    expect(games.every((n) => n === 17)).toBe(true)
    // 4-team divisions, 17 games: 6 in the division, about 70% in the conference.
    expect(inDivision).toBeCloseTo(6 / 17, 5)
    expect(inConference).toBeGreaterThan(0.65)
    expect(inConference).toBeLessThan(0.76)
    expect(sched.preseason).toHaveLength(3)
  })

  it('Exclusive never brings in an outside opponent, even with forced repeats', () => {
    const conf = check(withRules(g2026, { SCHEDULE_BALANCE: 'Group Exclusive' }), 1)
    expect(conf.inConference).toBe(1)
    const div = check(withRules(g2026, { DIVISION_STRUCTURE: 'Divisions', SCHEDULE_BALANCE: 'Group Exclusive', REGULAR_SEASON_GAMES: 16 }), 1)
    expect(div.inDivision).toBe(1)
    expect(div.games.every((n) => n === 16)).toBe(true)
  })

  it('Focused with one kind of group uses the formula, not 70%', () => {
    // 8-team divisions (Divisions only, 32 teams), 15 games: each rival once = 7 of 15.
    const { inDivision } = check(withRules(g2026, { DIVISION_STRUCTURE: 'Divisions', SCHEDULE_BALANCE: 'Group Focused', REGULAR_SEASON_GAMES: 15 }), 1)
    expect(inDivision).toBeGreaterThan(7 / 15 - 0.01)
    expect(inDivision).toBeLessThan(7 / 15 + 0.02)
  })

  it('an odd group with an odd game count: one team plays one fewer (§7)', () => {
    const s = withRules(g2026, { DIVISION_STRUCTURE: 'Single League', SCHEDULE_BALANCE: 'Balanced', REGULAR_SEASON_GAMES: 7, BYE_WEEKS: 0, PRESEASON_GAMES: 0 }, 9)
    const { games } = check(s)
    expect([...games].sort()).toEqual([6, 7, 7, 7, 7, 7, 7, 7, 7])
  })

  it('long seasons and many byes still fit (50 games, 5 byes)', () => {
    const { sched, games } = check(withRules(g2026, { DIVISION_STRUCTURE: 'Single League', SCHEDULE_BALANCE: 'Regional', REGULAR_SEASON_GAMES: 50, BYE_WEEKS: 5 }), 5)
    expect(games.every((n) => n === 50)).toBe(true)
    expect(sched.regular).toHaveLength(55)
  })

  it('Regional favors nearby opponents when the season is short', () => {
    const avg = (mode: string) => {
      const s = withRules(g2026, { DIVISION_STRUCTURE: 'Single League', SCHEDULE_BALANCE: mode, REGULAR_SEASON_GAMES: 10 })
      const city = new Map(s.franchises.map((f) => [f.id, f.cityId]))
      const { sched } = check(s)
      const miles = sched.regular.flat().map(([h, a]) => Math.hypot(...(['lat', 'lon'] as const).map((k) => cityOf(city.get(h)!)[k] - cityOf(city.get(a)!)[k])))
      return miles.reduce((t, m) => t + m, 0) / miles.length
    }
    expect(avg('Regional')).toBeLessThan(avg('Balanced') * 0.8)
  })

  it('builds the year at the end of the New Year: calendar weeks from the schedule, every game dated', () => {
    const s = scheduleYear(g2026)
    expect(s.season!.year).toBe(2026)
    const regular = s.yearPlan!.weeks.filter((w) => w.phase === 'RegularSeason')
    expect(regular).toHaveLength(18)
    for (const g of s.season!.games) expect(g.date).toBe(s.yearPlan!.weeks.find((w) => w.phase === g.phase && w.week === g.week)!.date)
    expect(s.yearPlan!.phases.Playoffs.skipped).toBe(false)
  })
})

describe('labels and validation', () => {
  it('names the group that applies, never "Group"', () => {
    const def = getRule('SCHEDULE_BALANCE')
    expect(formatRuleValue(def, 'Group Exclusive', { DIVISION_STRUCTURE: 'Conferences' })).toBe('Conference Only')
    expect(formatRuleValue(def, 'Group Focused', { DIVISION_STRUCTURE: 'Divisions' })).toBe('Division Focused')
    expect(formatRuleValue(def, 'Regional', { DIVISION_STRUCTURE: 'Divisions' })).toBe('Regional')
  })

  it('rejects an odd playoff field with conferences, and one too small for the division winners', () => {
    const s = { ...g2026, rules: { ...g2026.rules, pending: [{ ruleId: 'PLAYOFF_TEAMS', value: 13 }] } }
    expect(validatePending(s).some((i) => i.ruleId === 'PLAYOFF_TEAMS' && /even/.test(i.message))).toBe(true)
    const t = { ...g2026, rules: { ...g2026.rules, pending: [{ ruleId: 'PLAYOFF_TEAMS', value: 6 }] } }
    expect(validatePending(t).some((i) => /division winner/.test(i.message))).toBe(true)
  })
})

// ---- Standings, championship and playoffs ----

const totals = (w: number, l: number, t: number, pf: number, pa: number): TeamSeasonTotals => ({ ...emptyTeamTotals(), games: w + l + t, wins: w, losses: l, ties: t, pointsFor: pf, pointsAgainst: pa })

function seasonOf(s: GameState, lines: Record<string, TeamSeasonTotals>, results: [string, string, number, number][] = []): SeasonState {
  const games = results.map(([h, a], i) => ({ id: `t${i}`, phase: 'RegularSeason' as const, week: i + 1, date: '1890-09-01', homeId: h, awayId: a, neutral: false, elimination: false, played: true }))
  const box = Object.fromEntries(results.map(([, , hs, as], i) => [`t${i}`, { attendance: 0, price: 0, score: [hs, as] as [number, number], overtime: false, teams: [] as never, players: {} }]))
  return {
    year: s.clock.leagueYear, games, box, players: {}, standings: lines, league: {} as never, lastWeek: null, lastProcessed: null, champion: null, postseason: null, payroll: {}, paidWeeks: 0,
  }
}

describe('standings tiebreakers (§12)', () => {
  const [a, b, c, d] = g1890.franchises.map((f) => f.id) as [string, string, string, string]

  it('winning percentage, then head-to-head when everyone tied has met everyone, then per-game differential', () => {
    // a and b tied on record; b beat a: b first despite a worse differential.
    const season = seasonOf(g1890, { [a]: totals(2, 1, 0, 60, 20), [b]: totals(2, 1, 0, 40, 30), [c]: totals(1, 2, 0, 30, 40), [d]: totals(3, 0, 0, 50, 10) }, [[a, b, 10, 14]])
    expect(rankTeams(rankContext(g1890, season), [a, b, c, d])).toEqual([d, b, a, c])
  })

  it('skips head-to-head when not every tied team has met (three-way tie)', () => {
    const season = seasonOf(g1890, { [a]: totals(2, 1, 0, 60, 20), [b]: totals(2, 1, 0, 40, 30), [c]: totals(2, 1, 0, 50, 30) }, [[a, b, 10, 14]])
    expect(rankTeams(rankContext(g1890, season), [a, b, c])).toEqual([a, c, b])
  })

  it('ends in a draw that is stable for the season', () => {
    const season = seasonOf(g1890, { [a]: totals(1, 1, 0, 20, 20), [b]: totals(1, 1, 0, 20, 20) })
    const once = rankTeams(rankContext(g1890, season), [a, b])
    expect(rankTeams(rankContext(g1890, season), [b, a])).toEqual(once)
  })
})

describe('consensus championship (§13-§14, review §15)', () => {
  const ids = g1890.franchises.map((f) => f.id)
  const base = Object.fromEntries(ids.map((id) => [id, totals(2, 4, 0, 30, 60)]))

  it('the best record wins outright', () => {
    const season = seasonOf(g1890, { ...base, [ids[0]!]: totals(5, 1, 0, 60, 30) })
    expect(consensusChampion(g1890, season)).toEqual({ champion: ids[0], disputed: false })
  })

  it('a tie is settled by a decisive per-game differential, otherwise it goes to a vote', () => {
    // League average about 6-7 points a team a game: the margin is a quarter of it.
    const decisive = seasonOf(g1890, { ...base, [ids[0]!]: totals(5, 1, 0, 90, 30), [ids[1]!]: totals(5, 1, 0, 60, 30) })
    expect(consensusChampion(g1890, decisive)).toEqual({ champion: ids[0], disputed: false })
    const close = seasonOf(g1890, { ...base, [ids[0]!]: totals(5, 1, 0, 62, 30), [ids[1]!]: totals(5, 1, 0, 60, 30) })
    expect(consensusChampion(g1890, close).disputed).toBe(true)
  })
})

describe('playoffs (§15-§16)', () => {
  const s = scheduleYear({ ...g2026, rules: { ...g2026.rules, enacted: { ...g2026.rules.enacted, PLAYOFF_TEAMS: 14 } } })
  const ids = s.franchises.map((f) => f.id)
  // A made-up final standings: better records for lower list positions reversed.
  const lines = Object.fromEntries(ids.map((id, i) => [id, totals(17 - (i % 17), i % 17, 0, 400 - i, 300)]))
  const season = { ...s.season!, standings: lines }

  it('seeds division winners first, then wild cards, seven a conference', () => {
    const post = qualify(s, season)!
    expect(post.brackets).toHaveLength(2)
    for (const b of post.brackets) {
      expect(b.seeds).toHaveLength(7)
      expect(b.divisionWinners).toHaveLength(4)
      expect(b.seeds.slice(0, 4)).toEqual(b.divisionWinners)
    }
  })

  it('gives the top seed a bye, then reseeds: highest left plays lowest left, higher seed hosts', () => {
    const post = qualify(s, season)!
    const playing = { ...s, clock: { ...s.clock, phase: 'Playoffs' as const }, season: { ...season, postseason: post } }
    const round1 = postseasonGames(playing, 'Playoffs', 1, '2027-01-10')
    expect(round1).toHaveLength(6)
    for (const b of post.brackets) {
      const mine = round1.filter((g) => g.bracket === b.id)
      expect(mine.map((g) => [g.homeId, g.awayId])).toEqual([[b.seeds[1], b.seeds[6]], [b.seeds[2], b.seeds[5]], [b.seeds[3], b.seeds[4]]])
    }
    // The 7 seeds win, everyone else at home wins: the 1 seed hosts the 7 next.
    const box = Object.fromEntries(round1.map((g) => [g.id, { attendance: 0, price: 0, score: (post.brackets.some((b) => b.seeds[6] === g.awayId) ? [0, 7] : [7, 0]) as [number, number], overtime: false, teams: [] as never, players: {} }]))
    const after = { ...playing, season: { ...playing.season, games: [...season.games, ...round1.map((g) => ({ ...g, played: true }))], box } }
    const round2 = postseasonGames(after, 'Playoffs', 2, '2027-01-17')
    for (const b of post.brackets) expect(round2.find((g) => g.bracket === b.id && g.homeId === b.seeds[0])!.awayId).toBe(b.seeds[6])
  })

  it('marks the final standings: z top seeds, y division winners, x berths, e the rest', () => {
    const done = { ...season, games: season.games.map((g) => ({ ...g, played: true })) }
    const marks = statusMarks(s, done)
    expect([...marks.values()].filter((m) => m[0] === 'z')).toHaveLength(2)
    expect([...marks.values()].filter((m) => m.includes('x'))).toHaveLength(14)
    expect([...marks.values()].filter((m) => m.includes('y'))).toHaveLength(8)
    expect([...marks.values()].filter((m) => m.includes('e'))).toHaveLength(18)
  })
})

import { getCity } from '@/data/cities'
const cityOf = (id: string) => getCity(id)
