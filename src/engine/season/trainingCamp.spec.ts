import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { today } from '../league/availability'
import { nextPhase, SUPPORTED } from '../testSupport'
import { createNewGame } from '../league/newGame'
import { footballCapability } from '../league/universe/ratings'
import { formerPerson } from '../players/card'
import { developPlayer } from '../league/universe/development'
import { ageThresholds } from '../talent/thresholds'
import { createRng } from '../util/rng'
import type { GameState } from '@/types/game'
import type { Player } from '@/types/people'
import { defaultCampPlan, editCampPlan, isYoung, leagueDifficulty, ownerCampDefaults, ownerCampPlan, runTrainingCamp, sideWork } from './trainingCamp'

// A 2026 league in July, with rosters and two platoons.
const july = (() => {
  let made: GameState | null = null
  const play = (s: GameState) => {
    while (s.clock.phase !== 'TrainingCamp') s = nextPhase(s, SUPPORTED)
    return s
  }
  return () => (made ??= play(createNewGame({ startYear: 2026, cityId: 'chicago-il', teamLocationName: 'Chicago', leagueName: 'The League', teamCount: 8, options: buildOptions('normal', getEra(2026)) }, 7)))
})()
const mine = (s: GameState) => s.players.filter((p) => p.teamId === s.userFranchiseId)
/** Average gain of a group over several camps with different draws. */
function gain(s: GameState, group: (p: Player) => boolean) {
  let total = 0
  let n = 0
  for (let i = 0; i < 6; i++) {
    const after = new Map(runTrainingCamp({ ...s, rngState: s.rngState + i * 7919 }).players.map((p) => [p.id, p]))
    for (const p of mine(s).filter(group)) {
      total += footballCapability(after.get(p.id)!) - footballCapability(p)
      n++
    }
  }
  return total / n
}
const OFF = ['QB', 'RB', 'WR', 'TE', 'OL']
const DEF = ['DL', 'EDGE', 'LB', 'DB']

describe('Training Camp (Jeff, Dec 30)', () => {
  it('stops the owner there, with the other clubs\' plans drawn', () => {
    const s = july()
    expect(s.clock.phase).toBe('TrainingCamp')
    expect(Object.keys(s.trainingCamp!.plans)).toHaveLength(s.franchises.length - 1)
    for (const p of Object.values(s.trainingCamp!.plans)) expect(p.focus.starters + p.focus.backups + p.focus.young).toBe(100)
    expect(ownerCampPlan(s)).toEqual(ownerCampDefaults(s))
    expect(ownerCampDefaults(s).difficulty).toBe(leagueDifficulty(s))
  })

  it('takes its defaults from Team Settings: win-now clubs work the starters, the others the young', () => {
    const t = july().franchises[0]!.settings
    const now = defaultCampPlan({ ...t, winNowVsFuture: 0, allocation: { offense: 60, defense: 30, specialTeams: 10 } })
    const future = defaultCampPlan({ ...t, winNowVsFuture: 100 })
    expect(now.offense).toBe(67)
    expect(now.focus.starters).toBeGreaterThan(future.focus.starters)
    expect(future.focus.young).toBeGreaterThan(now.focus.young)
  })

  it('changes this camp only, sharing out 100', () => {
    const s = july()
    const edited = editCampPlan(editCampPlan(s, { group: 'young', value: 70 }), { offense: 80 })
    const plan = ownerCampPlan(edited)
    expect(plan.focus.young).toBe(70)
    expect(plan.focus.starters + plan.focus.backups).toBe(30)
    expect(plan.offense).toBe(80)
    expect(edited.franchises).toBe(s.franchises)
    expect(ownerCampPlan(editCampPlan(edited, 'reset'))).toEqual(ownerCampDefaults(s))
  })

  it('gives the favored side more, and the other side never nothing', () => {
    const s = july()
    const all = sideWork({ ...ownerCampPlan(s), offense: 100 }, s.franchises[0]!.settings)
    expect(all.offense).toBeGreaterThan(all.defense)
    expect(all.defense).toBeGreaterThan(0.3)
    const offense = editCampPlan(s, { offense: 100 })
    const defense = editCampPlan(s, { offense: 0 })
    expect(gain(offense, (p) => OFF.includes(p.position))).toBeGreaterThan(gain(defense, (p) => OFF.includes(p.position)))
    expect(gain(defense, (p) => DEF.includes(p.position))).toBeGreaterThan(gain(offense, (p) => DEF.includes(p.position)))
    expect(gain(offense, (p) => DEF.includes(p.position))).toBeGreaterThan(0)
  })

  it('gives the favored group more', () => {
    const s = july()
    expect(gain(editCampPlan(s, { group: 'young', value: 90 }), isYoung)).toBeGreaterThan(gain(editCampPlan(s, { group: 'young', value: 0 }), isYoung))
  })

  it('teaches more and hurts more when it is harder', () => {
    const s = july()
    const easy = editCampPlan(s, { difficulty: 0 })
    const hard = editCampPlan(s, { difficulty: 100 })
    expect(gain(hard, () => true)).toBeGreaterThan(gain(easy, () => true))
    const hurt = (x: GameState) => [0, 1, 2, 3].reduce((t, i) => t + runTrainingCamp({ ...x, rngState: x.rngState + i * 101 }).trainingCamp!.report!.hurt, 0)
    expect(hurt(hard)).toBeGreaterThan(hurt(easy))
  })

  it('writes the review once, with injuries that start in camp', () => {
    const s = runTrainingCamp(editCampPlan(july(), { difficulty: 100 }))
    const r = s.trainingCamp!.report!
    expect(r.own.length).toBeGreaterThan(0)
    expect(r.league.length).toBeGreaterThan(0)
    expect(r.own.every((n) => n.teamId === s.userFranchiseId)).toBe(true)
    expect(r.league.some((n) => n.teamId === s.userFranchiseId)).toBe(false)
    for (const p of s.players) for (const u of p.unavailability.filter((x) => x.sourceId?.startsWith('camp-'))) expect(u.startDate >= today(s)).toBe(true)
    expect(runTrainingCamp(s)).toBe(s)
  })

  it('is part of the year\'s development, not on top of it', () => {
    const s = july()
    const p = mine(s).find((x) => isYoung(x) && x.seasons === 0) ?? mine(s).find(isYoung)!
    const th = ageThresholds(s, p.position)
    const avg = (camp: boolean) => {
      let t = 0
      for (let i = 1; i <= 400; i++) t += footballCapability(developPlayer(p, th.peak - 2, th, 1, createRng(i), camp)) - footballCapability(p)
      return t / 400
    }
    expect(avg(true)).toBeLessThan(avg(false))
    expect(avg(true)).toBeGreaterThan(avg(false) * 0.5)
  })
})

describe('people who have left the game (Jeff, Dec 30)', () => {
  it('still have a card, from their retirement record', () => {
    const s = july()
    const p = mine(s)[0]!
    const gone: GameState = {
      ...s, players: s.players.filter((x) => x.id !== p.id),
      retired: [...s.retired, { id: p.id, kind: 'player', firstName: p.firstName, lastName: p.lastName, birthYear: 1995, retiredYear: 2025, position: p.position, seasons: 6, reason: 'injury' }],
    }
    expect(formerPerson(gone, p.id)).toMatchObject({ name: `${p.firstName} ${p.lastName}`, age: 30, seasons: 6, left: 'Retired after the 2025 season because of an injury.' })
    expect(formerPerson(gone, 'nobody')).toBeNull()
  })
})
