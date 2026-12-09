import { EMERGENCY, ROSTER_STUB } from '@/data/talent'
import type { GameState } from '@/types/game'
import type { Coach, CoachRatings, CoachRole, Player, Position } from '@/types/people'
import { updateTalentRecord } from '@/engine/talent/background'
import { ageThresholds } from '@/engine/talent/thresholds'
import { createRng, type Rng } from '../../util/rng'
import { isAvailable, today } from '../availability'
import { abilityAtAge, drawPotential, makePlayer } from './people'
import { overallOf } from './ratings'
import { coachRolesFor } from './roles'

// STUB until Free Agency, Player Acquisition and the Coaching/GM hiring designs: every
// franchise, the user's included, fills open roster spots and named jobs with the best
// available person. Emergency players (Talent Pool §19) come only from real shortages.

/** Rotates who picks first each year, so the same franchise doesn't always get the best player. */
const pickOrder = <T>(items: T[], year: number) => {
  const k = items.length ? year % items.length : 0
  return [...items.slice(k), ...items.slice(0, k)]
}

/** A rough look at a player, not his true value: Scouting and the GM replace this. */
const appraise = (p: Player, rng: Rng) => overallOf(p.ratings) + rng.normal(0, ROSTER_STUB.appraisalSd)

/**
 * Emergency players (§19): only when the available free agents at a position can't cover the
 * league's open spots there with a choice, i.e. fewer than the open spots plus one. They're
 * worse than anyone already in the pool, with a rare exception.
 */
function emergencyPlayers(state: GameState, players: Player[], position: Position, needed: number, rng: Rng, newId: () => string): Player[] {
  const at = today(state)
  const free = players.filter((p) => p.position === position && !p.teamId && isAvailable(p, at)).length
  const count = needed > 0 ? Math.max(0, needed + 1 - free) : 0
  if (!count) return []
  const atPosition = players.filter((p) => p.position === position).map((p) => overallOf(p.ratings))
  const weakest = atPosition.length ? Math.min(...atPosition) : state.talent.measures.rookieQuality - 15
  const th = ageThresholds(state, position)
  const m = state.talent.measures
  const out: Player[] = []
  for (let i = 0; i < count; i++) {
    const age = rng.bell(EMERGENCY.age.mean, EMERGENCY.age.sd, EMERGENCY.age.min, EMERGENCY.age.max)
    let ability: number
    let potential: number
    if (rng.next() < EMERGENCY.exceptionalChance) {
      potential = drawPotential({ classSize: m.annualDemand, supply: m.qualitySupply, developmentEnvironment: m.developmentEnvironment }, rng)
      ability = abilityAtAge(potential, age, th, rng)
    } else {
      ability = rng.normal(weakest - EMERGENCY.below, EMERGENCY.sd)
      // Still able to develop normally (§19.4): room to grow if he's young.
      potential = ability + Math.max(0, th.peak - age) * rng.normal(2.5, 1)
    }
    out.push(makePlayer({ id: newId(), year: state.clock.leagueYear, position, teamId: null, age, ability, potential, rng }))
  }
  return out
}

/**
 * Roster decisions (§26.1 step 10, STUB): a franchise releases its weakest available player at
 * a position whenever a free agent there looks clearly better. Released players stay in the
 * pool; one who isn't signed again by the end of the year retires involuntarily.
 */
function upgradeRosters(state: GameState, rng: Rng): Player[] {
  const at = today(state)
  const byId = new Map(state.players.map((p) => [p.id, p]))
  const teams = pickOrder(state.franchises, state.clock.leagueYear)
  for (const position of Object.keys(state.league.universe.roster) as Position[]) {
    const free = [...byId.values()]
      .filter((p) => p.position === position && !p.teamId && isAvailable(p, at))
      .map((p) => ({ p, value: appraise(p, rng) }))
      .sort((a, b) => b.value - a.value)
    const looks = new Map<string, number>()
    const look = (p: Player) => looks.get(p.id) ?? (looks.set(p.id, appraise(p, rng)), looks.get(p.id)!)
    for (let changed = true; changed && free.length; ) {
      changed = false
      for (const t of teams) {
        const best = free[0]
        if (!best) break
        const mine = [...byId.values()].filter((p) => p.teamId === t.id && p.position === position && isAvailable(p, at))
        const weakest = mine.sort((a, b) => look(a) - look(b))[0]
        if (!weakest || best.value < look(weakest) + ROSTER_STUB.upgradeMargin) continue
        free.shift()
        byId.set(weakest.id, { ...weakest, teamId: null })
        byId.set(best.p.id, { ...best.p, teamId: t.id })
        changed = true
      }
    }
  }
  return state.players.map((p) => byId.get(p.id)!)
}

/**
 * Fill every franchise's available roster up to the template, position by position. Roster
 * limits apply to available players (Labor Relations §18.2), so an injured or striking player
 * stays under contract and his spot is filled too. At the Start of League Year franchises also
 * replace weak players (`upgrade`). Stamps every contracted player for the year.
 */
export function fillRosters(state: GameState, opts: { upgrade?: boolean } = {}): GameState {
  const rng = createRng(state.rngState)
  const at = today(state)
  const year = state.clock.leagueYear
  let nextId = state.nextEntityId
  const newId = () => `p-${nextId++}`
  let players = opts.upgrade ? upgradeRosters(state, rng) : [...state.players]
  let emergency = 0

  const teams = pickOrder(state.franchises, year)
  for (const [position, perTeam] of Object.entries(state.league.universe.roster) as [Position, number][]) {
    const open = new Map(teams.map((t) => [
      t.id,
      Math.max(0, perTeam - players.filter((p) => p.teamId === t.id && p.position === position && isAvailable(p, at)).length),
    ]))
    const needed = [...open.values()].reduce((a, b) => a + b, 0)
    if (!needed) continue

    const extra = emergencyPlayers(state, players, position, needed, rng, newId)
    emergency += extra.length
    players = [...players, ...extra]

    const pool = players
      .filter((p) => p.position === position && !p.teamId && isAvailable(p, at))
      .map((p) => ({ p, value: appraise(p, rng) }))
      .sort((a, b) => b.value - a.value)
    const signed = new Map<string, string>()
    // One at a time around the league, so the best free agents are spread out.
    for (let round = 0; pool.length && [...open.values()].some((n) => n > 0); round++) {
      for (const t of teams) {
        if (!(open.get(t.id)! > 0) || !pool.length) continue
        signed.set(pool.shift()!.p.id, t.id)
        open.set(t.id, open.get(t.id)! - 1)
      }
    }
    players = players.map((p) => (signed.has(p.id) ? { ...p, teamId: signed.get(p.id)! } : p))
  }

  players = players.map((p) => (p.teamId && p.lastContractYear !== year ? { ...p, lastContractYear: year } : p))
  const next = { ...state, players, rngState: rng.state(), nextEntityId: nextId }
  return emergency ? updateTalentRecord(next, (r) => ({ emergencyPlayers: r.emergencyPlayers + emergency })) : next
}

const avg = (r: object) => {
  const v = Object.values(r) as number[]
  return v.reduce((a, b) => a + b, 0) / v.length
}

/** What a franchise looks for in each job. A stand-in until the Coaching design and franchise AI. */
const COACH_FIT: Record<CoachRole, (r: CoachRatings) => number> = {
  HC: (r) => avg(r),
  OC: (r) => 0.6 * r.offense + 0.2 * r.tactics + 0.2 * r.development,
  DC: (r) => 0.6 * r.defense + 0.2 * r.tactics + 0.2 * r.development,
}

/** Fill open Head Coach, coordinator and General Manager jobs; stamp everyone employed this year. */
export function hireStaff(state: GameState): GameState {
  const rng = createRng(state.rngState)
  const year = state.clock.leagueYear
  const roles = coachRolesFor(state)
  const coaches: Coach[] = [...state.coaches]
  const gms = [...state.gms]

  for (const t of pickOrder(state.franchises, year)) {
    for (const role of roles) {
      if (coaches.some((c) => c.teamId === t.id && c.role === role)) continue
      let best = -1
      let bestScore = -Infinity
      coaches.forEach((c, i) => {
        if (c.teamId) return
        const score = COACH_FIT[role](c.ratings) + rng.normal(0, 2)
        if (score > bestScore) [best, bestScore] = [i, score]
      })
      if (best >= 0) coaches[best] = { ...coaches[best]!, teamId: t.id, role }
    }
    if (state.league.universe.hasGms && !gms.some((g) => g.teamId === t.id)) {
      let best = -1
      let bestScore = -Infinity
      gms.forEach((g, i) => {
        if (g.teamId) return
        const score = avg(g.ratings) + rng.normal(0, 2)
        if (score > bestScore) [best, bestScore] = [i, score]
      })
      if (best >= 0) gms[best] = { ...gms[best]!, teamId: t.id }
    }
  }

  const stamp = <T extends { teamId: string | null; lastNamedYear: number | null }>(p: T): T =>
    p.teamId && p.lastNamedYear !== year ? { ...p, lastNamedYear: year } : p
  return { ...state, coaches: coaches.map(stamp), gms: gms.map(stamp), rngState: rng.state() }
}
