import { CONSENSUS, PROFILES, READ_BIAS_SD, SALARY, SPECIALTY } from '@/data/staff'
import type { GameState } from '@/types/game'
import {
  COACH_ATTRIBUTES,
  DEFENSIVE_POSITIONS,
  GM_ATTRIBUTES,
  OFFENSIVE_POSITIONS,
  type Coach,
  type CoachAttribute,
  type CoachRole,
  type ConsensusValue,
  type Gm,
  type Position,
  type StaffRole,
} from '@/types/people'
import { eraOverhead, nominal, wageFactor } from '../finance/economy'
import { createRng, type Rng } from '../util/rng'

// Shared helpers for named employees (General Management & Coaching): who holds which job, the
// zero-sum specialty, Industry Consensus, profile scores and salaries. Everything an owner or AI
// franchise decides from goes through Consensus, never the hidden ratings (§3).

export type Side = 'offense' | 'defense'
export type Employee = Coach | Gm

export const isGm = (p: Employee): p is Gm => 'scoutingOperations' in p.ratings
export const roleOf = (p: Employee): StaffRole | null => (isGm(p) ? (p.teamId ? 'GM' : null) : p.role)
export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`

export const ROLE_TITLES: Record<StaffRole, string> = {
  GM: 'General Manager',
  HC: 'Head Coach',
  OC: 'Offensive Coordinator',
  DC: 'Defensive Coordinator',
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// ---- Who holds which job ----

export const headCoachOf = (s: GameState, teamId: string) => s.coaches.find((c) => c.teamId === teamId && c.role === 'HC')
export const coordinatorOf = (s: GameState, teamId: string, role: 'OC' | 'DC') => s.coaches.find((c) => c.teamId === teamId && c.role === role)
export const gmOf = (s: GameState, teamId: string) => s.gms.find((g) => g.teamId === teamId)
export const holderOf = (s: GameState, teamId: string, role: StaffRole): Employee | undefined =>
  role === 'GM' ? gmOf(s, teamId) : s.coaches.find((c) => c.teamId === teamId && c.role === role)
export const findEmployee = (s: GameState, id: string): Employee | undefined => s.coaches.find((c) => c.id === id) ?? s.gms.find((g) => g.id === id)

/** The side a player's coaching comes from: his primary position. Kickers belong to neither. */
export function sideOfPosition(position: Position): Side | null {
  if (OFFENSIVE_POSITIONS.includes(position)) return 'offense'
  if (DEFENSIVE_POSITIONS.includes(position)) return 'defense'
  return null
}

/** Zero-sum specialty tilt on one side (Jeff, Dec 13): a balanced 50 is 1 on both sides. */
export function sideFactor(specialty: number, side: Side | null): number {
  if (!side) return 1
  const tilt = (SPECIALTY.k * (specialty - 50)) / 50
  return side === 'offense' ? 1 + tilt : 1 - tilt
}

export const clampSpecialty = (v: number) => clamp(v, SPECIALTY.min, SPECIALTY.max)

// ---- Industry Consensus (§3, §7) ----

/** Starting uncertainty: younger and unproven means less is known (Jeff, Dec 13). */
export function initialUncertainty(age: number, namedSeasons: number): number {
  const I = CONSENSUS.initial
  const byAge = Math.max(I.min, I.atEntryAge - I.perYearOlder * Math.max(0, age - I.entryAge))
  return Math.max(CONSENSUS.floor, byAge - CONSENSUS.perNamedSeason * namedSeasons)
}

/** A consensus formed from limited evidence: the truth plus an error scaled to the uncertainty. */
export function formConsensus<K extends string>(ratings: Record<K, number>, uncertainty: number, rng: Rng): Record<K, ConsensusValue> {
  const out = {} as Record<K, ConsensusValue>
  for (const k of Object.keys(ratings) as K[]) {
    out[k] = { value: Math.round(clamp(ratings[k] + rng.normal(0, uncertainty * CONSENSUS.errorShare), 1, 100)), uncertainty: Math.round(uncertainty) }
  }
  return out
}

/** The band shown for one consensus value: low and high ends, inside the scale. */
export const band = (c: ConsensusValue) => ({ low: Math.max(1, c.value - c.uncertainty), high: Math.min(100, c.value + c.uncertainty) })

/** Deterministic randomness keyed by ids, so a persistent bias needs no storage. */
export function keyedRng(...parts: (string | number)[]): Rng {
  let h = 2166136261
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return createRng(h >>> 0)
}

/**
 * How a recommender (or an AI front office) reads a consensus value: his own persistent personal
 * bias per attribute (§13.1, Jeff Dec 13). No hiring ability, no access to actual ratings.
 */
export const readBias = (readerId: string, attribute: string) => keyedRng(readerId, 'read', attribute).normal(0, READ_BIAS_SD)

// ---- Profiles (§13) ----

export type ProfileKind = 'best' | 'alternative'

function profileWeights(role: StaffRole, kind: ProfileKind): Record<string, number> {
  if (role === 'GM') return PROFILES.GM[kind]
  return role === 'HC' ? PROFILES.HC[kind] : PROFILES.coordinator[kind]
}

/** The side a coordinator's job is on. */
export const roleSide = (role: StaffRole): Side | null => (role === 'OC' ? 'offense' : role === 'DC' ? 'defense' : null)

/**
 * Weighted consensus ability for a role. A coordinator's side-specific skills count with his
 * specialty on that side; an HC's and a GM's don't depend on it. `reader` adds a personal reading.
 */
export function profileScore(p: Employee, role: StaffRole, kind: ProfileKind = 'best', reader?: string): number {
  const weights = profileWeights(role, kind)
  const side = roleSide(role)
  let total = 0
  for (const [k, w] of Object.entries(weights)) {
    if (!w) continue
    const c = (p.consensus as Record<string, ConsensusValue>)[k]
    if (!c) continue
    const sided = side && k !== 'motivator' && k !== 'disciplinarian' ? sideFactor(p.specialty, side) : 1
    total += w * (c.value * sided + (reader ? readBias(reader, k) : 0))
  }
  return total
}

/** How a coach likes to call plays: past these points he is known as pass-first or run-first. */
const PLAY_CALLING = { run: 38, pass: 62 }
export const playCalling = (p: Employee): 'pass' | 'run' | null =>
  isGm(p) ? null : p.passTendency >= PLAY_CALLING.pass ? 'pass' : p.passTendency <= PLAY_CALLING.run ? 'run' : null

/** A defensive coordinator's lean, on the same thresholds: stopping the pass or the run first. */
export const defenseCalling = (p: Employee): 'pass' | 'run' | null =>
  isGm(p) ? null : p.defenseTendency >= PLAY_CALLING.pass ? 'pass' : p.defenseTendency <= PLAY_CALLING.run ? 'run' : null

// ---- Salary (§11) ----

/** Firm annual demand, real: league economics (via the year's pay), role and Consensus, never hidden ability. */
export function salaryDemand(p: Employee, role: StaffRole): number {
  const score = profileScore(p, role)
  return Math.round(SALARY.base[role] * 2 ** ((score - 50) / SALARY.pointsPerDoubling))
}

/** Real salary units to this year's dollars: wages and era overhead, like the rest of staff pay. */
export const salaryDollars = (s: GameState, real: number) => Math.round(nominal(s, s.clock.leagueYear, real, wageFactor(s)) * eraOverhead(s.clock.leagueYear))

/** What he is paid this year, in the year's dollars. */
export const staffSalary = (s: GameState, p: Employee) => salaryDollars(s, p.salary)

/** Consecutive League Years in his current franchise and role (counting this one). */
export const tenureYears = (s: GameState, p: Employee) => (p.roleSince === null ? 0 : s.clock.leagueYear - p.roleSince + 1)

/** The coaching roles every franchise fills now. */
export const COACH_ROLE_ORDER: CoachRole[] = ['HC', 'OC', 'DC']
export const ATTRIBUTES_OF = (p: Employee) => (isGm(p) ? GM_ATTRIBUTES : COACH_ATTRIBUTES) as readonly string[]
export type { CoachAttribute }