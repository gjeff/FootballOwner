import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import type { Player } from '@/types/people'
import { buildOptions } from '../league/difficulty'
import { fillRosters } from '../league/universe/acquisition'
import { trimRosters } from '../labor/strikes'
import { finishYear, SUPPORTED, createStaffedGame } from '../testSupport'
import { actualPassRun, organizationalValue, passWeight, preliminaryScout, reassessAfterInjury, reportedSkills, seasonEvidence, viewFor } from './perception'
import { closeScoutingYear, startScoutingYear } from './yearSteps'

const start = (seed = 42) =>
  createStaffedGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    seed,
  )
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
const withBudget = (s: GameState, budget: number): GameState => ({
  ...s,
  franchises: s.franchises.map((f) => ({ ...f, settings: { ...f.settings, scoutingBudget: budget } })),
})

describe('perceptions (Player Attributes & Perceptions §4-§7)', () => {
  it('every franchise has at least a preliminary, uncertain report on every available player', () => {
    const s = start()
    for (const f of s.franchises) {
      const views = s.scouting.views[f.id]!
      for (const p of s.players.filter((p) => !p.teamId || p.teamId === f.id)) {
        // Bare first looks at unsigned players aren't saved; they regenerate on demand.
        const v = viewFor(s, views, f.id, p)
        expect(v.scout).toBeDefined()
        expect(v.scout!.certainty).toBeGreaterThan(0)
      }
      for (const p of s.players.filter((p) => p.teamId === f.id)) expect(views[p.id]!.gm && views[p.id]!.coach).toBeTruthy()
    }
  })

  it('an unsigned player\'s first look is the same every time it is looked at during the year (Jeff, Dec 12)', () => {
    const s = start()
    const f = s.userFranchiseId
    // What startScoutingYear made before pruning, recreated from the year's frozen inputs.
    const unsigned = s.players.filter((p) => !p.teamId)
    const saved = s.scouting.views[f]!
    const bare = unsigned.filter((p) => !saved[p.id])
    expect(bare.length).toBeGreaterThan(0)
    const look = (st: GameState, p: Player) => viewFor(st, st.scouting.views[f]!, f, p)
    const first = bare.map((p) => look(s, p))
    // Again, and after the owner changes the scouting budget and facilities and a scouting technology arrives.
    expect(bare.map((p) => look(s, p))).toEqual(first)
    const changed: GameState = {
      ...withBudget(s, 100),
      finances: { ...s.finances, [f]: { ...s.finances[f]!, policies: { ...s.finances[f]!.policies, stadiumFacilities: 100 } } },
      events: { ...s.events, completed: { ...s.events.completed, SCOUT_STANDARD: { occurrenceCount: 1, firstOccurrenceYear: 1890, lastOccurrenceYear: 1890 } } },
      clock: { ...s.clock, date: '1890-09-15' },
    }
    expect(bare.map((p) => look(changed, p))).toEqual(first)
    // A new year freezes new inputs.
    const nextYear = startScoutingYear({ ...changed, clock: { ...changed.clock, leagueYear: 1891, date: '1891-03-01' } })
    expect(bare.map((p) => look(nextYear, p))).not.toEqual(first)
  })

  it('keeps only what can\'t be regenerated', () => {
    const s = start()
    for (const f of s.franchises) {
      for (const [id, v] of Object.entries(s.scouting.views[f.id]!)) {
        const p = s.players.find((x) => x.id === id)!
        if (p.teamId === null) expect((v.scout?.level ?? 0) > 0 || !!v.gm || !!v.coach).toBe(true)
      }
    }
  })

  it('hidden development does not leak: perceptions move only with evidence', () => {
    const s = start()
    const p = s.players.find((x) => x.teamId === s.userFranchiseId)!
    const before = s.scouting.views[s.userFranchiseId]![p.id]!
    const better: Player = { ...p, attributes: Object.fromEntries(Object.entries(p.attributes).map(([k, v]) => [k, Math.min(100, v + 20)])) as unknown as Player['attributes'] }
    const s2 = { ...s, players: s.players.map((x) => (x.id === p.id ? better : x)) }
    expect(startScoutingYear(s2).scouting.views[s.userFranchiseId]![p.id]!.coach).toEqual(before.coach)
    const after = closeScoutingYear(s2).scouting.views[s.userFranchiseId]![p.id]!
    const unchanged = closeScoutingYear(s).scouting.views[s.userFranchiseId]![p.id]!
    expect(after.coach!.run).toBeGreaterThan(unchanged.coach!.run)
    expect(after.coach!.certainty).toBeGreaterThan(before.coach!.certainty)
  })

  it('better scouting buys more capacity and more accurate reports', () => {
    const errorAt = (budget: number) => {
      const s = startScoutingYear(withBudget(start(), budget))
      const errs: number[] = []
      for (const f of s.franchises) for (const p of s.players.filter((x) => !x.teamId)) errs.push(Math.abs(viewFor(s, s.scouting.views[f.id]!, f.id, p).scout!.run - actualPassRun(p).run))
      return { error: mean(errs), capacity: s.scouting.capacity[s.franchises[0]!.id]!.total }
    }
    const low = errorAt(0)
    const high = errorAt(100)
    expect(high.capacity).toBeGreaterThan(low.capacity)
    expect(low.capacity).toBeGreaterThan(0)
    expect(high.error).toBeLessThan(low.error)
  })

  it('GM and coach errors are correlated with the scouting report (groupthink)', () => {
    const s = start()
    const diffs: number[] = []
    const errs: number[] = []
    for (const f of s.franchises)
      for (const p of s.players.filter((x) => x.teamId === f.id)) {
        const v = s.scouting.views[f.id]![p.id]!
        diffs.push(Math.abs(v.gm!.run - v.scout!.run))
        errs.push(Math.abs(v.scout!.run - actualPassRun(p).run))
      }
    expect(mean(diffs)).toBeLessThan(mean(errs))
  })

  it('opinions firm up over seasons on the franchise’s own players', () => {
    let s = start()
    const first = s
    // Every franchise's own players.
    const teamOf = new Map(s.players.filter((p) => p.teamId).map((p) => [p.id, p.teamId!]))
    const view = (s: GameState, id: string) => s.scouting.views[teamOf.get(id)!]![id]?.coach
    // The same players, seen by the same coaching staff throughout (a new head coach would start over).
    const coachOf = (s: GameState, team: string) => s.coaches.find((c) => c.teamId === team && c.role === 'HC')?.id
    const ids = [...teamOf.keys()]
    const kept = (s: GameState) => ids.filter((id) => s.players.find((p) => p.id === id)?.teamId === teamOf.get(id) && coachOf(s, teamOf.get(id)!) === coachOf(first, teamOf.get(id)!) && view(s, id))
    const err = (s: GameState, use: string[]) => mean(use.map((id) => Math.abs(view(s, id)!.run - actualPassRun(s.players.find((p) => p.id === id)!).run)))
    for (let i = 0; i < 3; i++) s = finishYear(s, SUPPORTED)
    const use = kept(s)
    expect(use.length).toBeGreaterThan(3)
    expect(err(s, use)).toBeLessThan(err(first, use))
    // A season's evidence always adds certainty, and injuries no longer take it all away again (Jeff, Dec 31).
    expect(mean(use.map((id) => view(s, id)!.certainty))).toBeGreaterThan(mean(use.map((id) => view(first, id)!.certainty)) + 10)
    for (const id of use.slice(0, 10)) {
      const p = first.players.find((x) => x.id === id)!
      const before = first.scouting.views[p.teamId!]![id]!
      expect(seasonEvidence(first, p.teamId!, p, before).coach!.certainty).toBeGreaterThanOrEqual(before.coach!.certainty)
    }
  })

  it('an injury lowers football certainty without rerolling the opinion', () => {
    const s = start()
    const p = s.players.find((x) => x.teamId === s.userFranchiseId)!
    const v = s.scouting.views[s.userFranchiseId]![p.id]!
    const after = reassessAfterInjury(s, s.userFranchiseId, p, v, 0.8)
    expect(after.coach!.run).toBe(v.coach!.run)
    expect(after.coach!.certainty).toBeLessThan(v.coach!.certainty)
  })
})

describe('learning from play (Jeff, Dec 31)', () => {
  const full = (year: number, teamId: string) => ({ year, teamId, regular: { perfOpp: 700 }, post: {} })
  const s = start()
  const me = s.userFranchiseId
  const other = s.franchises.find((f) => f.id !== me)!.id
  const p = s.players.find((x) => x.teamId === other && x.position === 'QB') ?? s.players.find((x) => x.teamId === other)!
  const rookie: Player = { ...p, seasons: 0 }
  const veteran: Player = { ...p, seasons: 8 }
  const played: GameState = { ...s, stats: { ...s.stats, players: { ...s.stats.players, [p.id]: Array.from({ length: 8 }, (_, i) => full(s.clock.leagueYear - 8 + i, other)) } } }

  it('a coach gets surer of a starter every year, and surer than of a man who only practices', () => {
    let starter = viewFor(s, {}, other, rookie, true)
    let bench = starter
    const seen = [starter.coach!.certainty]
    for (let i = 0; i < 8; i++) {
      starter = seasonEvidence(s, other, p, starter, full(s.clock.leagueYear, other))
      bench = seasonEvidence(s, other, p, bench)
      seen.push(starter.coach!.certainty)
    }
    expect(seen[1]!).toBeGreaterThan(seen[0]!)
    expect(seen[3]!).toBeGreaterThan(seen[1]!)
    expect(seen[8]!).toBeGreaterThan(65)
    expect(seen[8]!).toBeLessThan(90)
    expect(bench.coach!.certainty).toBeLessThan(seen[8]!)
    expect(starter.scout!.certainty).toBeLessThan(starter.coach!.certainty)
  })

  it('a long-time starter elsewhere is known to every club, a rookie is not', () => {
    const known = preliminaryScout(played, me, veteran).certainty
    expect(known).toBeGreaterThan(preliminaryScout(s, me, rookie).certainty + 25)
    expect(known).toBeGreaterThan(50)
  })

  it('a new coach has seen the veterans play', () => {
    const staff = (g: GameState, x: Player) => viewFor(g, {}, other, x, true).coach!.certainty
    expect(staff(played, veteran)).toBeGreaterThan(staff(s, rookie) + 15)
  })

  it('knocks and strains leave what is known alone', () => {
    const v = viewFor(played, {}, other, veteran, true)
    expect(reassessAfterInjury(played, other, veteran, v, 0.2).coach!.certainty).toBe(v.coach!.certainty)
    expect(reassessAfterInjury(played, other, veteran, v, 1).coach!.certainty).toBeLessThan(v.coach!.certainty)
  })
})

describe('organizational value and roster decisions', () => {
  it('passing counts for nothing while it is illegal; backups are worth less but not nothing', () => {
    const s = start()
    expect(passWeight(s, s.userFranchiseId)).toBe(0)
    const p = s.players.find((x) => x.teamId === s.userFranchiseId && x.position === 'RB')!
    const v = s.scouting.views[s.userFranchiseId]![p.id]!
    const starter = organizationalValue(s, s.userFranchiseId, p, v, 'gm', 0)
    const deep = organizationalValue(s, s.userFranchiseId, p, v, 'gm', 5)
    expect(deep).toBeLessThan(starter)
    expect(deep).toBeGreaterThan(0)
  })

  it('franchises sign the players they think are best, right or wrong', () => {
    const s = start()
    const team = s.userFranchiseId
    const mine = s.players.filter((p) => p.teamId === team && p.position === 'QB')
    const free = s.players.filter((p) => !p.teamId && p.position === 'QB')
    const weakest = free.reduce((a, b) => (actualPassRun(b).run < actualPassRun(a).run ? b : a))
    // Release a QB, and make the owner's GM badly overrate the weakest free agent.
    const views = { ...s.scouting.views[team]! }
    const v = viewFor(s, views, team, weakest, true)
    views[weakest.id] = { ...v, gm: { ...v.gm!, run: 99, pass: 99 } }
    const s2: GameState = {
      ...s,
      players: s.players.map((p) => (p.id === mine[0]!.id ? { ...p, teamId: null } : p)),
      scouting: { ...s.scouting, views: { ...s.scouting.views, [team]: views } },
    }
    expect(fillRosters(s2).players.find((p) => p.id === weakest.id)!.teamId).toBe(team)
  })

  it('trimming keeps the players the GM values most', () => {
    const s = start()
    const team = s.userFranchiseId
    const extra = s.players.find((p) => !p.teamId && p.position === 'RB')!
    const views = { ...s.scouting.views[team]! }
    const v = viewFor(s, views, team, extra, true)
    views[extra.id] = { ...v, gm: { ...v.gm!, run: 1, pass: 1 } }
    const s2: GameState = {
      ...s,
      players: s.players.map((p) => (p.id === extra.id ? { ...p, teamId: team } : p)),
      scouting: { ...s.scouting, views: { ...s.scouting.views, [team]: views } },
    }
    expect(trimRosters(s2).players.find((p) => p.id === extra.id)!.teamId).toBeNull()
  })

  it('preliminary reports are reproducible for the same franchise and player', () => {
    const s = start()
    const p = s.players[0]!
    expect(preliminaryScout(s, s.userFranchiseId, p)).toEqual(preliminaryScout(s, s.userFranchiseId, p))
  })
})

describe('roster view (§8)', () => {
  it('shows perceptions only; switching evaluator keeps the shared medical view and Fame', async () => {
    const { rosterRows } = await import('./rosterView')
    const s = start()
    const coach = rosterRows(s, s.userFranchiseId, 'coach')
    const scout = rosterRows(s, s.userFranchiseId, 'scout')
    expect(coach.length).toBeGreaterThanOrEqual(16) // the regular roster; a hands-off GM may carry a spare into the preseason
    // Depth chart: the 1890 starting eleven, by the evaluator's own values.
    expect(coach.filter((r) => r.starter)).toHaveLength(11)
    for (const r of coach) {
      const other = scout.find((x) => x.id === r.id)!
      expect(other.bars.durability).toBe(r.bars.durability)
      expect(other.bars.fame).toBe(r.bars.fame)
      expect(r.others.map((o) => o.evaluator).sort()).toEqual(['gm', 'scout'])
      expect(r.report.length).toBeGreaterThan(10)
    }
  })

  it('reports speak only of skills his job uses (Jeff, Dec 28)', () => {
    const s = start()
    const teamId = s.userFranchiseId
    const base = s.players.find((p) => p.teamId === teamId)!
    const look = s.scouting.views[teamId]![base.id]!.coach!
    const about = (position: Player['position'], secondaryPosition: Player['position'] | null, cached: Pick<typeof look, 'strengths' | 'weakness'>) => {
      const r = reportedSkills(s, teamId, 'coach', { ...base, position, secondaryPosition }, { ...look, ...cached })
      return [...r.strengths, r.weakness!]
    }
    // Older saves keep reports on the wrong skills; those are read again.
    const bad = { strengths: ['passRush', 'runDefense'], weakness: 'passBlocking' } as const
    const wrong = { strengths: [...bad.strengths], weakness: bad.weakness }
    const defense = ['tackling', 'runDefense', 'passCoverage', 'speed', 'agility', 'strength', 'intelligence']
    for (const k of about('DB', null, wrong)) expect(defense).toContain(k)
    for (const k of about('QB', null, wrong)) expect(['throwingPower', 'passingAccuracy', 'ballCarrying', 'speed', 'agility', 'intelligence', 'discipline']).toContain(k)
    for (const k of about('WR', null, wrong)) expect(['catching', 'routeRunning', 'speed', 'agility', 'intelligence', 'discipline']).toContain(k)
    expect(about('K', null, wrong).sort()).toEqual(['kickingAccuracy', 'kickingPower'])
    // The same every time, and a sound report is left alone.
    expect(about('DB', null, wrong)).toEqual(about('DB', null, wrong))
    expect(about('OL', null, { strengths: ['strength', 'runBlocking'], weakness: 'passBlocking' })).toEqual(['strength', 'runBlocking', 'passBlocking'])
    // A two-way man is judged at both.
    expect(about('RB', 'LB', { strengths: ['tackling', 'speed'], weakness: 'passBlocking' })).toEqual(['tackling', 'speed', 'passBlocking'])
  })
})
