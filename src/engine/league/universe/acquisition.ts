import { EMERGENCY, ROSTER_STUB } from '@/data/talent'
import type { OrganizationView } from '@/types/scouting'
import type { GameState } from '@/types/game'
import type { Coach, CoachRatings, CoachRole, Player, Position } from '@/types/people'
import { updateTalentRecord } from '@/engine/talent/background'
import { ageThresholds } from '@/engine/talent/thresholds'
import { createRng, type Rng } from '../../util/rng'
import { isAvailable, today } from '../availability'
import { abilityAtAge, drawProspect, makePlayer } from './people'
import { footballCapability } from './ratings'
import { pruneViews, viewFor } from '../../scouting/perception'
import { appraisal } from '../../scouting/yearSteps'
import { coachRolesFor } from './roles'

// STUB until Free Agency, Player Acquisition and the Coaching/GM hiring designs: every
// franchise, the user's included, fills open roster spots and named jobs with the person it
// thinks best: players by its own imperfect Organizational Value (Player Attributes §9), never
// by true ability. Emergency players (Talent Pool §19) come only from real shortages.

/** Rotates who picks first each year, so the same franchise doesn't always get the best player. */
const pickOrder = <T>(items: T[], year: number) => {
  const k = items.length ? year % items.length : 0
  return [...items.slice(k), ...items.slice(0, k)]
}

/** Each franchise's views, copied as they're added to while signing. */
type Views = Record<string, Record<string, OrganizationView>>
const viewsCopy = (state: GameState): Views => Object.fromEntries(state.franchises.map((f) => [f.id, { ...state.scouting.views[f.id] }]))
/** The franchise's Organizational Value for a player, creating its preliminary report if it has none. */
function appraise(state: GameState, views: Views, teamId: string, p: Player): number {
  const mine = views[teamId]!
  mine[p.id] = viewFor(state, mine, teamId, p, p.teamId === teamId)
  return appraisal(state, mine, teamId, p)
}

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
  const atPosition = players.filter((p) => p.position === position).map((p) => footballCapability(p))
  const weakest = atPosition.length ? Math.min(...atPosition) : state.talent.measures.rookieQuality - 15
  const th = ageThresholds(state, position)
  const m = state.talent.measures
  const out: Player[] = []
  for (let i = 0; i < count; i++) {
    const age = rng.bell(EMERGENCY.age.mean, EMERGENCY.age.sd, EMERGENCY.age.min, EMERGENCY.age.max)
    let ability: number
    let prospect: number
    if (rng.next() < EMERGENCY.exceptionalChance) {
      prospect = drawProspect({ classSize: m.annualDemand, supply: m.qualitySupply, developmentEnvironment: m.developmentEnvironment }, rng)
      ability = abilityAtAge(prospect, age, th, rng)
    } else {
      // Develops normally afterwards (§19.4): young ones still grow.
      ability = rng.normal(weakest - EMERGENCY.below, EMERGENCY.sd)
      prospect = ability
    }
    out.push(makePlayer({ id: newId(), year: state.clock.leagueYear, position, teamId: null, age, ability, prospect, rng }))
  }
  return out
}

/**
 * Roster decisions (§26.1 step 10, STUB): a franchise releases its weakest available player at
 * a position whenever a free agent there looks clearly better. Released players stay in the
 * pool; one who isn't signed again by the end of the year retires involuntarily.
 */
function upgradeRosters(state: GameState, views: Views): Player[] {
  const at = today(state)
  const byId = new Map(state.players.map((p) => [p.id, p]))
  const teams = pickOrder(state.franchises, state.clock.leagueYear)
  for (const position of Object.keys(state.league.universe.roster) as Position[]) {
    for (let changed = true, guard = 0; changed && guard < 50; guard++) {
      changed = false
      for (const t of teams) {
        const free = [...byId.values()].filter((p) => p.position === position && !p.teamId && isAvailable(p, at))
        if (!free.length) break
        const value = (p: Player) => appraise(state, views, t.id, p)
        const best = free.reduce((a, b) => (value(b) > value(a) ? b : a))
        const mine = [...byId.values()].filter((p) => p.teamId === t.id && p.position === position && isAvailable(p, at))
        const weakest = mine.length ? mine.reduce((a, b) => (value(b) < value(a) ? b : a)) : null
        if (!weakest || value(best) < value(weakest) + ROSTER_STUB.upgradeMargin) continue
        byId.set(weakest.id, { ...weakest, teamId: null })
        byId.set(best.id, { ...best, teamId: t.id })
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
  const views = viewsCopy(state)
  let players = opts.upgrade ? upgradeRosters(state, views) : [...state.players]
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

    const pool = players.filter((p) => p.position === position && !p.teamId && isAvailable(p, at))
    const signed = new Map<string, string>()
    // One at a time around the league, each franchise taking the player it values most.
    for (let round = 0; pool.length && [...open.values()].some((n) => n > 0); round++) {
      for (const t of teams) {
        if (!(open.get(t.id)! > 0) || !pool.length) continue
        const value = (p: Player) => appraise(state, views, t.id, p)
        const i = pool.reduce((bi, p, k) => (value(p) > value(pool[bi]!) ? k : bi), 0)
        signed.set(pool.splice(i, 1)[0]!.id, t.id)
        open.set(t.id, open.get(t.id)! - 1)
      }
    }
    players = players.map((p) => (signed.has(p.id) ? { ...p, teamId: signed.get(p.id)! } : p))
  }

  players = players.map((p) => (p.teamId && p.lastContractYear !== year ? { ...p, lastContractYear: year } : p))
  // Newly signed players get their coach's and GM's own views.
  for (const p of players) if (p.teamId && views[p.teamId]) views[p.teamId]![p.id] = viewFor(state, views[p.teamId]!, p.teamId, p, true)
  // Looks cached while choosing are dropped again where they regenerate exactly (pruneViews).
  const next = { ...state, players, rngState: rng.state(), nextEntityId: nextId, scouting: { ...state.scouting, views: pruneViews({ ...state, players }, views) } }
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
