import { CONSENSUS } from '@/data/staff'
import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { advance } from '../phases/advance'
import { createStaffedGame, hireStaffAsSuggested, playTo, SUPPORTED } from '../testSupport'
import { aiHire, canFill, dismissForUser, eligible, hireFromShortlist, raiseStaffVacancies, releaseStaff, reservedIds, shortlist, shortlistPicks, vacancyReason } from './hiring'
import { replenishUniverse } from '../league/universe/replenish'
import { adjustSalaries, startStaffYear } from './yearSteps'
import { unitSkill } from './effects'
import { coordinatorOf, gmOf, headCoachOf, playCalling, defenseCalling, profileScore, salaryDemand, sideFactor, staffSalary } from './staff'
import { simCoach } from '../sim/adapter'
import { teamFullName } from '../league/teamNames'

const config = (startYear = 1890, cityId = 'canton-oh') => ({
  startYear, cityId, teamLocationName: 'Home', leagueName: 'L', teamCount: startYear === 2026 ? 32 : 6, options: buildOptions('normal', getEra(startYear)),
})
const vacancies = (s: GameState) => s.decisions.filter((d) => d.kind === 'staffVacancy')
const ids = (d: GameState['decisions'][number]) => d.refs.candidateIds as string[]
/** A staffed league once COACHING_COORDINATORS exists: the next year's candidates, then everyone's coordinators hired. */
function coordinatorLeague(): GameState {
  const s = createStaffedGame(config(), 42)
  const later: GameState = {
    ...s,
    events: { ...s.events, completed: { ...s.events.completed, COACHING_COORDINATORS: { firstOccurrenceYear: 1890 } as never } },
    clock: { ...s.clock, leagueYear: 1891 },
    talent: { ...s.talent, history: [] },
  }
  return hireStaffAsSuggested(raiseStaffVacancies(aiHire(raiseStaffVacancies(replenishUniverse(later)))))
}

describe('specialty (§4.5, §5.6)', () => {
  it('is zero-sum: focus is allocated, not added (Jeff, Dec 13)', () => {
    for (const v of [10, 35, 50, 72, 90]) expect(sideFactor(v, 'offense') + sideFactor(v, 'defense')).toBeCloseTo(2)
    expect(sideFactor(80, 'offense')).toBeGreaterThan(1)
    expect(sideFactor(80, null)).toBe(1)
  })
})

describe('hiring (§12-§14)', () => {
  it('a founding start: AI franchises hire, the owner gets stable shortlists in order, GM first', () => {
    const s = createNewGame(config(), 42)
    for (const f of s.franchises.filter((x) => x.id !== s.userFranchiseId)) {
      expect(gmOf(s, f.id)).toBeDefined()
      expect(headCoachOf(s, f.id)).toBeDefined()
    }
    const [gm, hc] = vacancies(s)
    expect(gm!.refs.role).toBe('GM')
    expect(hc!.refs.role).toBe('HC')
    expect(ids(gm!)).toHaveLength(4)
    expect(new Set([...ids(gm!), ...ids(hc!)]).size).toBe(ids(gm!).length + ids(hc!).length)
    // The HC waits for the GM, whose recommendation then joins the list.
    expect(canFill(s, hc!)).toBe(false)
    expect(hc!.refs.suggestedId).toBe('')
    expect(hireFromShortlist(s, hc!.id, ids(hc!)[0]!)).toBe(s)
    expect(advance(s, { kind: 'endOfPhase' }).outcome.stop.reason).toBe('decision')
    const after = hireFromShortlist(s, gm!.id, ids(gm!)[2]!)
    const hc2 = vacancies(after).find((d) => d.refs.role === 'HC')!
    expect(hc2.refs.suggestedId).not.toBe('')
    expect(ids(hc2)).toContain(hc2.refs.suggestedId)
    expect(ids(hc2).slice(0, ids(hc!).length)).toEqual(ids(hc!)) // never rerolled
    expect(ids(hc2).length).toBeLessThanOrEqual(5)
  })

  it('suggests the best the club should pay for, and keeps the best regardless of cost first on the list (Jeff, Dec 14)', () => {
    for (const seed of [3, 7, 11, 42]) {
      const s = createNewGame(config(), seed)
      const [gm] = vacancies(s)
      const after = hireFromShortlist(s, gm!.id, ids(gm!)[0]!)
      const hc = vacancies(after).find((d) => d.refs.role === 'HC')!
      expect(ids(hc)[0]).toBe(shortlist(after, after.userFranchiseId, 'HC')[0])
      expect(ids(hc)).toContain(hc.refs.suggestedId)
    }
  })

  it('shortlists offer different credible strategies, from real candidates, without duplicates', () => {
    const s = createNewGame(config(), 42)
    const list = shortlist(s, s.userFranchiseId, 'HC')
    expect(new Set(list).size).toBe(list.length)
    const pool = eligible(s, s.userFranchiseId, 'HC')
    const best = pool.reduce((a, b) => (profileScore(b, 'HC') > profileScore(a, 'HC') ? b : a))
    expect(list[0]).toBe(best.id)
  })

  it('hires at the firm demand with a hiring-time consensus snapshot; AI teams never take reserved candidates', () => {
    const s = createNewGame(config(), 42)
    const gm = vacancies(s)[0]!
    const pick = ids(gm)[1]!
    const after = hireFromShortlist(s, gm.id, pick)
    const g = gmOf(after, after.userFranchiseId)!
    expect(g.id).toBe(pick)
    expect(g.salary).toBe(salaryDemand(s.gms.find((x) => x.id === pick)!, 'GM'))
    expect(g.consensusAtHire).toEqual(g.consensus)
    expect(g.roleSince).toBe(1890)
    // Reserved shortlist candidates stay put while the AI franchises hire.
    const reserved = reservedIds(s)
    const open = { ...s, gms: s.gms.map((x) => (x.teamId && x.teamId !== s.userFranchiseId ? { ...x, teamId: null } : x)) }
    const hired = aiHire(open)
    for (const id of reserved) expect(hired.gms.find((x) => x.id === id)?.teamId ?? null).toBeNull()
  })

  it('a takeover start: the other clubs keep staffs with careers behind them; the owner hires his own', () => {
    const s = createNewGame(config(2026, 'green-bay-wi'), 7)
    // Jeff, Dec 14: the owner's club always starts without a GM or coaches.
    expect([...s.gms, ...s.coaches].some((p) => p.teamId === s.userFranchiseId)).toBe(false)
    for (const f of s.franchises.filter((x) => x.id !== s.userFranchiseId))
      for (const role of ['HC', 'OC', 'DC'] as const) expect(s.coaches.some((c) => c.teamId === f.id && c.role === role)).toBe(true)
    const staff = [...s.gms, ...s.coaches].filter((p) => p.teamId)
    expect(staff.every((p) => p.salary > 0 && p.roleSince !== null && p.roleSince <= 2026 && p.consensusAtHire)).toBe(true)
    expect(staff.some((p) => p.roleSince! < 2026)).toBe(true)
  }, 60000)
})

describe('an offensive coordinator shortlist (Jeff, Dec 17)', () => {
  const era = getEra(1983)
  const modern = (seed: number) => createNewGame({ startYear: 1983, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, options: buildOptions('normal', era) }, seed)
  const coach = (s: GameState, id: string) => s.coaches.find((c) => c.id === id)!

  it('always has the best pass-first and the best run-first candidate once passing is legal', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = modern(seed)
      const d = vacancies(s).find((x) => x.refs.role === 'OC')!
      const listed = ids(d).map((id) => coach(s, id))
      const others = new Set(vacancies(s).filter((x) => x.refs.role !== 'OC' && x.refs.role !== 'DC').flatMap(ids))
      const pool = eligible(s, s.userFranchiseId, 'OC', others)
      for (const side of ['pass', 'run'] as const) {
        const top = pool.filter((p) => playCalling(p) === side).sort((a, b) => profileScore(b, 'OC') - profileScore(a, 'OC'))[0]!
        expect(listed.map((c) => c.id), `${side}, seed ${seed}`).toContain(top.id)
      }
      expect(listed).toHaveLength(4)
      expect(ids(d)[0]).toBe(shortlist(s, s.userFranchiseId, 'OC', others)[0])
    }
  })

  it('a defensive coordinator list always has the best pass-stopping and the best run-stopping candidate (Jeff, Dec 18)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = modern(seed)
      const d = vacancies(s).find((x) => x.refs.role === 'DC')!
      const listed = ids(d).map((id) => coach(s, id))
      const others = new Set(vacancies(s).filter((x) => x.refs.role !== 'DC').flatMap(ids))
      const pool = eligible(s, s.userFranchiseId, 'DC', others)
      for (const side of ['pass', 'run'] as const) {
        const top = pool.filter((p) => defenseCalling(p) === side).sort((a, b) => profileScore(b, 'DC') - profileScore(a, 'DC'))[0]
        if (top) expect(listed.map((c) => c.id), `${side}, seed ${seed}`).toContain(top.id)
        else expect(listed.some((c) => (side === 'pass' ? c.defenseTendency > 50 : c.defenseTendency < 50)), `${side}, seed ${seed}`).toBe(true)
      }
      expect(listed).toHaveLength(4)
    }
  })

  it('leaves the list as it was before the forward pass, and for other jobs', () => {
    const s = createNewGame(config(), 42)
    expect(shortlistPicks(s, s.userFranchiseId, 'HC').map((x) => x.why)).toEqual(['best', 'alternative', 'value', 'young'])
    expect(shortlistPicks(s, s.userFranchiseId, 'OC').map((x) => x.why)).toEqual(['best', 'alternative', 'value', 'young'])
  })
})

describe('why a job is open (Jeff, Dec 17)', () => {
  const era = getEra(1983)
  const start = () => {
    const s = createStaffedGame({ startYear: 1983, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, options: buildOptions('normal', era) }, 3)
    const oc = s.coaches.find((c) => c.teamId === s.userFranchiseId && c.role === 'OC')!
    const row = { year: 1983, teamId: s.userFranchiseId, role: 'OC' as const, wins: 8, losses: 8, ties: 0, champion: false }
    const held = { ...oc, career: [...oc.career, row] }
    const next: GameState = { ...s, clock: { ...s.clock, leagueYear: 1984 }, coaches: s.coaches.map((c) => (c.id === oc.id ? held : c)) }
    return { s: next, oc: held, name: `${oc.firstName} ${oc.lastName}`, me: s.userFranchiseId }
  }

  it('retired', () => {
    const { s, oc, name, me } = start()
    const gone: GameState = { ...s, coaches: s.coaches.filter((c) => c.id !== oc.id), retired: [...s.retired, { id: oc.id, kind: 'coach', firstName: oc.firstName, lastName: oc.lastName, birthYear: oc.birthYear, retiredYear: 1983, reason: 'voluntary', job: { teamId: me, role: 'OC' } }] }
    const d = raiseStaffVacancies(gone).decisions.find((x) => x.refs.role === 'OC')!
    expect(d.refs.reason).toBe(`Your offensive coordinator, ${name}, retired after the season.`)
  })

  it('hired away, promoted, or let go', () => {
    const { s, oc, name, me } = start()
    const other = s.franchises.find((f) => f.id !== me)!
    const now = (patch: object): GameState => ({ ...s, coaches: s.coaches.map((c) => (c.id === oc.id ? { ...c, ...patch } : c)) })
    expect(vacancyReason(now({ teamId: other.id, role: 'HC' }), me, 'OC')).toBe(`Your offensive coordinator, ${name}, was hired as head coach of the ${teamFullName(other)}.`)
    expect(vacancyReason(now({ role: 'HC' }), me, 'OC')).toBe(`You promoted your offensive coordinator, ${name}, to head coach.`)
    const d = dismissForUser(s, oc.id).decisions.find((x) => x.refs.role === 'OC')!
    expect(d.refs.reason).toBe(`You let go of your offensive coordinator, ${name}.`)
  })

  it('says nothing to a new owner', () => {
    const s = createNewGame({ startYear: 1983, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, leagueType: 'existing', options: buildOptions('normal', era) }, 3)
    for (const d of raiseStaffVacancies(releaseStaff(s, s.userFranchiseId)).decisions) expect(d.refs.reason).toBeUndefined()
  })
})

describe('dismissal (§11.2; Jeff Dec 13)', () => {
  it('pays severance and, in the offseason, opens a new shortlist at once', () => {
    const s = createStaffedGame(config(), 42)
    const hc = headCoachOf(s, s.userFranchiseId)!
    const before = s.finances[s.userFranchiseId]!
    const after = dismissForUser(s, hc.id)
    expect(headCoachOf(after, after.userFranchiseId)).toBeUndefined()
    expect(after.finances[after.userFranchiseId]!.actual.expenses.staff - before.actual.expenses.staff).toBe(staffSalary(s, hc))
    expect(after.coaches.find((c) => c.id === hc.id)!.teamId).toBeNull()
    expect(vacancies(after).map((d) => d.refs.role)).toEqual(['HC'])
  })

  it('mid-season, a coordinator becomes interim head coach until the Start of League Year', () => {
    const s = coordinatorLeague()
    const oc = coordinatorOf(s, s.userFranchiseId, 'OC')!
    const dc = coordinatorOf(s, s.userFranchiseId, 'DC')!
    expect(oc && dc).toBeTruthy()
    const inSeason: GameState = { ...s, clock: { ...s.clock, phase: 'RegularSeason' } }
    const fired = dismissForUser(inSeason, headCoachOf(s, s.userFranchiseId)!.id)
    const interim = headCoachOf(fired, fired.userFranchiseId)!
    expect([oc.id, dc.id]).toContain(interim.id)
    expect(interim.interimFrom).toBe(oc.id === interim.id ? 'OC' : 'DC')
    expect(vacancies(fired)).toHaveLength(0) // filled in the offseason
    const offseason = startStaffYear({ ...fired, clock: { ...fired.clock, leagueYear: 1892, phase: 'StartOfLeagueYear' } })
    const back = offseason.coaches.find((c) => c.id === interim.id)!
    expect(back.interimFrom).toBeUndefined()
    expect(back.role).toBe(interim.interimFrom)
    const hcList = vacancies(offseason).find((d) => d.refs.role === 'HC')!
    expect(hcList).toBeDefined()
  })
})

describe('coaching contributions (§6)', () => {
  it("combine the HC's and coordinators' skills instead of stacking them", () => {
    const s = coordinatorLeague()
    for (const f of s.franchises) {
      const hc = headCoachOf(s, f.id)!
      const oc = coordinatorOf(s, f.id, 'OC')!
      const v = unitSkill(s, f.id, 'motivator', 'offense')
      expect(v).toBeCloseTo(0.6 * hc.ratings.motivator + 0.4 * oc.ratings.motivator)
      expect(v).toBeLessThanOrEqual(Math.max(hc.ratings.motivator, oc.ratings.motivator))
    }
  })

  it('play calling follows the coaches, not the owner (Jeff, Dec 13)', () => {
    const s = createStaffedGame(config(), 42)
    const hc = headCoachOf(s, s.userFranchiseId)!
    const run = { ...s, coaches: s.coaches.map((c) => (c.id === hc.id ? { ...c, passTendency: 10 } : c)) }
    const pass = { ...s, coaches: s.coaches.map((c) => (c.id === hc.id ? { ...c, passTendency: 90 } : c)) }
    expect(simCoach(run, s.userFranchiseId).passTendency).toBe(10)
    expect(simCoach(pass, s.userFranchiseId).passTendency).toBe(90)
  })
})

describe('the years (§7, §9-§11)', () => {
  it('careers, consensus, salaries and turnover over two decades', () => {
    // The owner may have a shortlist waiting at this Start of League Year: he hires as suggested.
    // Turnover is chance: a seed where twenty years pass without any (7, since weekly popularity) proves nothing.
    const s = hireStaffAsSuggested(playTo(createStaffedGame(config(), 8), 1911, SUPPORTED))
    for (const f of s.franchises) {
      expect(gmOf(s, f.id)).toBeDefined()
      expect(headCoachOf(s, f.id)).toBeDefined()
    }
    const veterans = s.coaches.filter((c) => c.teamId && c.seasons >= 8)
    expect(veterans.length).toBeGreaterThan(0)
    for (const c of veterans) {
      expect(c.career.length).toBe(c.seasons)
      // Named seasons narrow the band: even a coach who started as unknown as possible has lost a step a season.
      const widest = Math.max(CONSENSUS.floor, CONSENSUS.initial.atEntryAge - CONSENSUS.perNamedSeason * c.seasons)
      expect(Math.max(...Object.values(c.consensus).map((x) => x.uncertainty))).toBeLessThanOrEqual(widest + 1) // rounding at hiring and each season
      expect(Math.max(...Object.values(c.consensus).map((x) => x.uncertainty))).toBeLessThan(CONSENSUS.initial.atEntryAge)
    }
    // Pay never falls while a man keeps his job.
    const raised = adjustSalaries({ ...s, clock: { ...s.clock, leagueYear: s.clock.leagueYear + 1 } })
    for (const c of s.coaches.filter((x) => x.teamId)) expect(raised.coaches.find((x) => x.id === c.id)!.salary).toBeGreaterThanOrEqual(c.salary)
    // Someone has changed clubs or been let go along the way.
    const moved = [...s.coaches, ...s.gms].some((p) => new Set(p.career.map((c) => c.teamId)).size > 1 || (p.career.length > 0 && !p.teamId))
    expect(moved).toBe(true)
  }, 60000)
})