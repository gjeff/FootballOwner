import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { createFoundedGame, hireStaffAsSuggested, playTo, SUPPORTED } from '../../testSupport'
import { buildOptions } from '../difficulty'
import { stampSeasonRosters } from '../../acquisition/contracts'
import { replenishUniverse } from './replenish'
import { closePeopleYear } from './lifecycle'
import { fillRosters } from './acquisition'
import { aiHire } from '../../staff/hiring'
import { footballCapability } from './ratings'
import { classAbility } from '@/engine/talent/background'
import { staffDeclineAge } from '@/engine/talent/thresholds'
import type { GameState } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'

const config: NewGameConfig = {
  startYear: 1890,
  cityId: 'canton-oh',
  teamLocationName: 'Canton',
  leagueName: 'The League',
  teamCount: 6,
  options: buildOptions('normal', getEra(1890)),
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)
const rostered = (s: GameState) => s.players.filter((p) => p.teamId)

/** Play whole League Years. */
const playYears = (s: GameState, years: number) => playTo(s, s.clock.leagueYear + years, SUPPORTED)

describe('universe', () => {
  it('founds a full league with a buffer', () => {
    const s = createFoundedGame(config, 42)
    for (const team of s.franchises) {
      // At least the regular-season roster; up to the expanded offseason target (Player Acquisition §8).
      const n = s.players.filter((p) => p.teamId === team.id).length
      expect(n).toBeGreaterThanOrEqual(16)
      expect(n).toBeLessThanOrEqual(20)
      // AI franchises hire at once; the owner's jobs wait for his shortlists (GM & Coaching §12).
      const staffed = team.id === s.userFranchiseId ? 0 : 1
      expect(s.coaches.filter((c) => c.teamId === team.id && c.role === 'HC')).toHaveLength(staffed)
      expect(s.gms.filter((g) => g.teamId === team.id)).toHaveLength(staffed)
    }
    expect(s.decisions.filter((d) => d.kind === 'staffVacancy').map((d) => d.refs.role)).toEqual(['GM', 'HC'])
    // 6 teams x 16 slots + buffer (25% per position, rounded up)
    expect(s.players).toHaveLength(121)
    // Some of the buffer is still unsigned after the expanded offseason rosters are built.
    expect(s.players.filter((p) => p.teamId === null).length).toBeGreaterThan(0)
    // 6 jobs each + 50% buffer + a shortlist's margin of 5
    expect(s.coaches).toHaveLength(14)
    expect(s.gms).toHaveLength(14)
    // Everyone rostered signed a contract in the founding Free Agency (Player Acquisition §9).
    expect(rostered(s).every((p) => p.contract?.startYear === 1890)).toBe(true)
  })

  it('starts 1890 football well below the modern standard (Talent Pool §9.5)', () => {
    const avg = mean(rostered(createFoundedGame(config, 42)).map((p) => footballCapability(p)))
    expect(avg).toBeGreaterThan(28)
    expect(avg).toBeLessThan(42)
  })

  it('adds no rookie class in the founding year, and only one a year after', () => {
    const s = createFoundedGame(config, 42)
    expect(replenishUniverse(s).players).toHaveLength(s.players.length)
    const later = playYears(s, 1)
    expect(replenishUniverse(later).players).toHaveLength(later.players.length)
  })

  it('produces the same people from the same seed', () => {
    const a = createFoundedGame(config, 42)
    const b = createFoundedGame(config, 42)
    expect(a.players).toEqual(b.players)
    expect(a.coaches).toEqual(b.coaches)
  })
})

describe('talent dilution (§10)', () => {
  it('a bigger class from the same supply is weaker on average', () => {
    expect(classAbility(100, 50_000, 60)).toBeLessThan(classAbility(25, 50_000, 60))
  })
  it('better development lifts the whole class', () => {
    expect(classAbility(25, 50_000, 80)).toBeGreaterThan(classAbility(25, 50_000, 60))
  })
})

describe('end of year', () => {
  it('removes unsigned candidates without a record, and retires unemployed professionals', () => {
    const s = createFoundedGame(config, 42)
    // Never signed. (A founding player released by the Start of League Year upgrade has a contract this year.)
    const [candidate, veteran] = s.players.filter((p) => !p.teamId && p.lastContractYear === null)
    const players = s.players.map((p) => (p.id === veteran!.id ? { ...p, seasons: 3, lastContractYear: 1889 } : p))
    const after = closePeopleYear({ ...s, players })
    expect(after.players.some((p) => p.id === candidate!.id)).toBe(false)
    expect(after.retired.some((r) => r.id === candidate!.id)).toBe(false)
    expect(after.retired.find((r) => r.id === veteran!.id)?.reason).toBe('involuntary')
  })

  it('keeps a contracted player who never played, and counts his season', () => {
    const s = createFoundedGame(config, 42)
    const p = rostered(s)[0]!
    const hurt = { ...p, birthYear: 1868, unavailability: [{ type: 'INJURY' as const, startDate: '1890-01-01', expirationDate: null }] }
    // Rosters are stamped with the season once it is under way, injured players included.
    const after = closePeopleYear(stampSeasonRosters({ ...s, players: s.players.map((x) => (x.id === p.id ? hurt : x)) }))
    const kept = after.players.find((x) => x.id === p.id) ?? after.retired.find((x) => x.id === p.id)
    expect(kept?.seasons).toBe(1)
  })

  it('retires old players far more often than young ones', () => {
    const s = createFoundedGame(config, 42)
    const aged = (age: number) => s.players.map((p) => ({ ...p, birthYear: 1890 - age, lastContractYear: 1890 }))
    const young = closePeopleYear({ ...s, players: aged(22) }).retired.filter((r) => r.kind === 'player').length
    const old = closePeopleYear({ ...s, players: aged(36) }).retired.filter((r) => r.kind === 'player').length
    expect(young).toBeLessThan(5)
    expect(old).toBeGreaterThan(40)
  })

  it('develops young players with no ceiling, faster with good character', () => {
    const s = createFoundedGame(config, 42)
    const young = (character: number) => s.players.map((p) => ({ ...p, birthYear: 1890 - 19, character, lastContractYear: 1890 }))
    const gain = (character: number) => {
      const before = young(character)
      const after = closePeopleYear({ ...s, players: before }).players
      return mean(after.map((p) => footballCapability(p))) - mean(before.filter((p) => after.some((a) => a.id === p.id)).map((p) => footballCapability(p)))
    }
    expect(gain(50)).toBeGreaterThan(1.5)
    expect(gain(95)).toBeGreaterThan(gain(5))
    expect(s.players.every((p) => !('potential' in p))).toBe(true)
  })

  it('players carry every attribute, a descriptive body and capability on the ability scale', () => {
    const s = createFoundedGame(config, 42)
    for (const p of s.players) {
      expect(Object.keys(p.attributes)).toHaveLength(20)
      expect(p.heightInches).toBeGreaterThan(60)
      expect(p.weightPounds).toBeGreaterThan(120)
    }
    const line = s.players.filter((p) => p.position === 'OL')
    const backs = s.players.filter((p) => p.position === 'RB')
    expect(mean(line.map((p) => p.attributes.runBlocking))).toBeGreaterThan(mean(backs.map((p) => p.attributes.runBlocking)))
    expect(mean(backs.map((p) => p.attributes.ballCarrying))).toBeGreaterThan(mean(line.map((p) => p.attributes.ballCarrying)))
    // One-platoon: linemen still have real defensive skills.
    expect(mean(line.map((p) => p.attributes.runDefense))).toBeGreaterThan(mean(backs.map((p) => p.attributes.runDefense)))
  })
})

describe('positions (Simulation Engine §2)', () => {
  it('builds 1890 rosters from QB, RB, ends and linemen, each with a two-way secondary position', async () => {
    const { rosterRows } = await import('@/engine/scouting/rosterView')
    const s = createFoundedGame(config, 42)
    const team = s.players.filter((p) => p.teamId === s.userFranchiseId)
    const count = (pos: string) => team.filter((p) => p.position === pos).length
    // At least the 1890 template (QB 2, backs 5, line 6, ends 3); the GM may add depth up to the offseason target.
    const counts = [count('QB'), count('RB'), count('OL'), count('TE')]
    ;[2, 5, 6, 3].forEach((min, i) => expect(counts[i]).toBeGreaterThanOrEqual(min))
    expect(team.length).toBeLessThanOrEqual(Math.ceil(16 * 1.25))
    const other: Record<string, string[]> = { QB: ['DB'], RB: ['LB', 'DB'], OL: ['DL'], TE: ['EDGE'] }
    for (const p of team) expect(other[p.position]).toContain(p.secondaryPosition)
    // One-platoon football shows the period's names.
    const labels = new Set(rosterRows(s, s.userFranchiseId).map((r) => r.positionLabel))
    expect([...labels].sort()).toEqual(['Back', 'End', 'Line', 'QB'])
  })
})

describe('emergency players (§19)', () => {
  it('only when the free agents at a position cannot cover the open spots with a choice', () => {
    const s = createFoundedGame(config, 42)
    // Every quarterback, signed or not, is hurt: 12 open spots and no one available.
    const injury = { type: 'INJURY' as const, startDate: '1890-01-01', expirationDate: null }
    const players = s.players.map((p) => (p.position === 'QB' ? { ...p, unavailability: [injury] } : p))
    const qbs = players.filter((p) => p.position === 'QB')
    const after = fillRosters({ ...s, players })
    const added = after.players.filter((p) => p.position === 'QB').length - qbs.length
    expect(added).toBe(12 + 1)
    const weakest = Math.min(...qbs.map((p) => footballCapability(p)))
    const fresh = after.players.filter((p) => p.position === 'QB' && !qbs.some((q) => q.id === p.id))
    expect(mean(fresh.map((p) => footballCapability(p)))).toBeLessThan(weakest)
    expect(after.talent.history.at(-1)?.emergencyPlayers).toBe(13)
  })

  it('never when the roster is full', () => {
    const s = createFoundedGame(config, 42)
    expect(fillRosters(s).players).toHaveLength(s.players.length)
  })
})

describe('staff', () => {
  it('fades earlier in 1890 than in 1990', () => {
    expect(staffDeclineAge(1890)).toBe(55)
    expect(staffDeclineAge(1990)).toBe(65)
  })

  it('hires coordinators once the innovation exists', () => {
    const s = createFoundedGame(config, 42)
    const withCoordinators = { ...s, events: { ...s.events, completed: { ...s.events.completed, COACHING_COORDINATORS: { firstOccurrenceYear: 1890 } as never } } }
    const pool = replenishUniverse({ ...withCoordinators, clock: { ...s.clock, leagueYear: 1891 }, talent: { ...s.talent, history: [] } })
    const hired = aiHire(pool, { includeUser: true })
    for (const t of s.franchises) {
      for (const role of ['HC', 'OC', 'DC']) expect(hired.coaches.filter((c) => c.teamId === t.id && c.role === role)).toHaveLength(1)
    }
  })

  it('automatically retires idle older candidates but keeps idle young ones', () => {
    const s = createFoundedGame(config, 42)
    const [a, b] = s.coaches.filter((c) => !c.teamId)
    const coaches = s.coaches.map((c) =>
      c.id === a!.id ? { ...c, birthYear: 1890 - 55, entryYear: 1880, lastNamedYear: 1885 }
      : c.id === b!.id ? { ...c, birthYear: 1890 - 30, entryYear: 1880, lastNamedYear: null }
      : c)
    const after = closePeopleYear({ ...s, coaches })
    expect(after.retired.find((r) => r.id === a!.id)?.reason).toBe('involuntary')
    expect(after.coaches.some((c) => c.id === b!.id) || after.retired.find((r) => r.id === b!.id)?.reason === 'voluntary').toBe(true)
  })
})

describe('over decades', () => {
  it('keeps every roster and staff full, with a believable career', () => {
    // The year opens with the owner's own vacancies waiting for him: he takes the suggestions.
    const s = hireStaffAsSuggested(playYears(createFoundedGame(config, 7), 30))
    for (const t of s.franchises) {
      expect(s.players.filter((p) => p.teamId === t.id).length).toBeGreaterThanOrEqual(16)
      expect(s.coaches.filter((c) => c.teamId === t.id && c.role === 'HC')).toHaveLength(1)
      expect(s.gms.filter((g) => g.teamId === t.id)).toHaveLength(1)
    }
    const h = s.talent.history
    expect(h).toHaveLength(31)
    const recent = h.slice(-10)
    expect(mean(recent.map((r) => r.averageRetirementAge))).toBeGreaterThan(25)
    expect(mean(recent.map((r) => r.averageRetirementAge))).toBeLessThan(35)
    expect(s.talent.measures.careerLength).toBeGreaterThan(2)
    expect(s.talent.measures.careerLength).toBeLessThan(8)
    // The pool doesn't balloon: unsigned players leave every year.
    expect(s.players.length).toBeLessThan(160)
  }, 60_000)
})
