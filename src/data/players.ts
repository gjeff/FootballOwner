import type { Anchor } from '../engine/util/interpolate'
import type { PlayerAttributes, Position } from '../types/people'

// PROVISIONAL player attribute model (Detail - Player Attributes & Perceptions §2-§3, interim
// release Dec 2026). Every number is a placeholder: attribute distributions, position weights
// and capability weights are open in the design. Actual values are hidden from the owner.

export const UNIVERSAL_ATTRIBUTES = ['strength', 'speed', 'agility', 'stamina', 'intelligence', 'discipline', 'durability'] as const
export const TECHNICAL_ATTRIBUTES = [
  'throwingPower', 'passingAccuracy', 'ballCarrying', 'catching', 'routeRunning',
  'runBlocking', 'passBlocking', 'runDefense', 'passRush', 'passCoverage', 'tackling',
  'kickingPower', 'kickingAccuracy',
] as const
/** Character is the eighth universal attribute; it's stored on the player (`Player.character`). */
export const ATTRIBUTE_KEYS = [...UNIVERSAL_ATTRIBUTES, ...TECHNICAL_ATTRIBUTES] as const

/** Body and mind change on different schedules: physical attributes peak and fade first. */
export const PHYSICAL: readonly (keyof PlayerAttributes)[] = ['strength', 'speed', 'agility', 'stamina']

/**
 * Capability roles on each side of the ball. A player's offensive role comes from whichever of
 * his positions is offensive, his defensive role from the defensive one (one-platoon football:
 * the secondary position is his other-side assignment). A one-way player still has a fallback
 * role on the other side, where his untrained skills are low.
 */
export type Role = 'passer' | 'back' | 'end' | 'line' | 'kicker'
export type DefenseRole = 'back' | 'end' | 'line'
export const OFFENSE_ROLE_OF: Partial<Record<Position, Role>> = { QB: 'passer', RB: 'back', WR: 'end', TE: 'end', OL: 'line', K: 'kicker', P: 'kicker' }
export const DEFENSE_ROLE_OF: Partial<Record<Position, DefenseRole>> = { DL: 'line', EDGE: 'end', LB: 'back', DB: 'back' }
/** Fallbacks for a position with no counterpart on the other side. */
const OFFENSE_FALLBACK: Record<DefenseRole, Role> = { line: 'line', end: 'end', back: 'back' }
const DEFENSE_FALLBACK: Record<Role, DefenseRole> = { passer: 'back', back: 'back', end: 'end', line: 'line', kicker: 'back' }

type Positioned = { position: Position; secondaryPosition?: Position | null }
export function offenseRole(p: Positioned): Role {
  const own = OFFENSE_ROLE_OF[p.position] ?? (p.secondaryPosition ? OFFENSE_ROLE_OF[p.secondaryPosition] : undefined)
  return own ?? OFFENSE_FALLBACK[DEFENSE_ROLE_OF[p.position] ?? 'back']
}
export function defenseRole(p: Positioned): DefenseRole {
  const own = DEFENSE_ROLE_OF[p.position] ?? (p.secondaryPosition ? DEFENSE_ROLE_OF[p.secondaryPosition] : undefined)
  return own ?? DEFENSE_FALLBACK[OFFENSE_ROLE_OF[p.position] ?? 'back']
}

/**
 * Automatic opposite-side assignment (Gameplay Baselines §9; Jeff, Dec 11): sets a new player's
 * stored secondary position. Linemen play DL, ends EDGE, backs LB or DB, quarterbacks DB.
 * PROVISIONAL shares for backs. Specialization as substitution rules relax comes later.
 */
export const OPPOSITE_SIDE: Partial<Record<Position, readonly (readonly [Position, number])[]>> = {
  QB: [['DB', 1]],
  RB: [['LB', 0.45], ['DB', 0.55]],
  WR: [['DB', 1]],
  TE: [['EDGE', 1]],
  OL: [['DL', 1]],
  DL: [['OL', 1]],
  EDGE: [['TE', 1]],
  LB: [['RB', 1]],
  DB: [['RB', 0.5], ['WR', 0.5]],
}

type Weights = Partial<Record<keyof PlayerAttributes, number>>

/**
 * Capability weights (§3): Pass and Run on offense (contribution to passing and rushing) and
 * on defense (stopping them), by the player's role on that side. Each set sums to 1.
 */
export const CAPABILITY_WEIGHTS: {
  offenseRun: Record<Role, Weights>
  offensePass: Record<Role, Weights>
  defenseRun: Record<DefenseRole, Weights>
  defensePass: Record<DefenseRole, Weights>
} = {
  offenseRun: {
    passer: { ballCarrying: 0.3, speed: 0.15, agility: 0.15, intelligence: 0.25, discipline: 0.15 },
    back: { ballCarrying: 0.3, speed: 0.2, agility: 0.2, strength: 0.1, intelligence: 0.1, discipline: 0.1 },
    end: { runBlocking: 0.4, strength: 0.2, agility: 0.15, intelligence: 0.15, discipline: 0.1 },
    line: { runBlocking: 0.45, strength: 0.25, agility: 0.1, intelligence: 0.1, discipline: 0.1 },
    kicker: { kickingPower: 0.5, kickingAccuracy: 0.5 },
  },
  offensePass: {
    passer: { throwingPower: 0.3, passingAccuracy: 0.35, intelligence: 0.2, discipline: 0.15 },
    back: { catching: 0.3, routeRunning: 0.2, speed: 0.2, agility: 0.15, passBlocking: 0.15 },
    end: { catching: 0.35, routeRunning: 0.25, speed: 0.25, agility: 0.15 },
    line: { passBlocking: 0.5, strength: 0.2, agility: 0.1, intelligence: 0.1, discipline: 0.1 },
    kicker: { kickingPower: 0.5, kickingAccuracy: 0.5 },
  },
  defenseRun: {
    back: { tackling: 0.35, runDefense: 0.25, speed: 0.15, strength: 0.1, intelligence: 0.15 },
    end: { runDefense: 0.35, tackling: 0.3, strength: 0.15, speed: 0.1, intelligence: 0.1 },
    line: { runDefense: 0.4, tackling: 0.2, strength: 0.25, intelligence: 0.15 },
  },
  defensePass: {
    back: { passCoverage: 0.4, speed: 0.25, agility: 0.2, intelligence: 0.15 },
    end: { passRush: 0.35, passCoverage: 0.15, speed: 0.25, agility: 0.25 },
    line: { passRush: 0.4, strength: 0.2, speed: 0.2, agility: 0.2 },
  },
}

/**
 * Football capability (one number on the Talent Pool ABILITY scale): what rookie quality,
 * dilution and the market pay reference read. Offense and defense count equally while football
 * is one-platoon (two-way factor 1 / 1).
 */
export const CAPABILITY_MIX = { offenseRun: 0.3, offensePass: 0.2, defenseRun: 0.3, defensePass: 0.2 }

/**
 * Position strengths and weaknesses, applied around the player's ability so they shape him
 * without changing how good he is. Each position lists its own side's skills; a two-way player
 * gets both lists (shared keys averaged), so his relevant skills are the union (§2).
 */
export const POSITION_BIAS: Record<Position, Weights> = {
  QB: { throwingPower: 12, passingAccuracy: 12, intelligence: 10, discipline: 4, ballCarrying: 2, runBlocking: -8, passBlocking: -6, strength: -4, kickingPower: 2, kickingAccuracy: 2 },
  RB: { speed: 10, agility: 10, ballCarrying: 12, catching: 4, routeRunning: 2, runBlocking: -2, throwingPower: -4, kickingPower: 3, kickingAccuracy: 2 },
  WR: { speed: 12, agility: 8, catching: 12, routeRunning: 10, ballCarrying: 2, strength: -6, runBlocking: -6, passBlocking: -8, throwingPower: -6 },
  TE: { catching: 8, routeRunning: 6, runBlocking: 6, strength: 4, speed: 2, throwingPower: -6, passingAccuracy: -6, ballCarrying: -4 },
  OL: { strength: 12, runBlocking: 12, passBlocking: 10, intelligence: 2, speed: -9, agility: -5, catching: -10, routeRunning: -10, throwingPower: -8, passingAccuracy: -8, ballCarrying: -8, kickingPower: -6, kickingAccuracy: -8 },
  DL: { strength: 12, runDefense: 12, passRush: 8, tackling: 6, speed: -8, agility: -5, passCoverage: -8, catching: -8 },
  EDGE: { speed: 6, agility: 6, passRush: 10, runDefense: 6, tackling: 6, strength: 4, passCoverage: -2 },
  LB: { tackling: 10, runDefense: 8, strength: 4, intelligence: 4, passCoverage: 2, passRush: 2, catching: 2 },
  DB: { speed: 8, agility: 8, passCoverage: 12, catching: 4, tackling: 2, strength: -6, runDefense: -2 },
  K: { kickingPower: 25, kickingAccuracy: 25, strength: -8, tackling: -12, runBlocking: -12, passBlocking: -12, runDefense: -12, passRush: -12, ballCarrying: -10, catching: -8 },
  P: { kickingPower: 25, kickingAccuracy: 20, strength: -8, tackling: -12, runBlocking: -12, passBlocking: -12, runDefense: -12, passRush: -12, ballCarrying: -10, catching: -6 },
}

/** Bias for a player's position pair: the union of both lists, shared keys averaged. */
export function biasFor(position: Position, secondary: Position | null): Weights {
  const a = POSITION_BIAS[position]
  if (!secondary) return a
  const b = POSITION_BIAS[secondary]
  const out: Weights = {}
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof PlayerAttributes>) {
    const x = a[k]
    const y = b[k]
    out[k] = x !== undefined && y !== undefined ? (x + y) / 2 : (x ?? y)
  }
  return out
}

/** Spread of individual attributes around the player's ability. */
export const ATTRIBUTE_SD = 9

/**
 * Durability (§7): long-term physical resilience, separate from football capability. Initial
 * value abstracts pre-professional injuries; small maturation gains while young, gradual
 * decline later. Injuries (the principal driver) arrive with the game simulation.
 */
export const DURABILITY = {
  initial: { mean: 62, sd: 12 },
  /** Per-year gain until this age. */
  maturesUntil: 24,
  maturation: 0.8,
  /** Per-year loss past the Decline Age, plus this much more each further year. */
  decline: 1,
  declinePerYear: 0.4,
}

/**
 * Interim development (Jeff, Dec 9: no ceiling; by age, current ability, Character and
 * coaching). Before the peak a player gains about `gainPerYear` points; less as he gets very
 * good (`room`), more with good Character and coaching. Skills and football intelligence keep
 * growing a little past the physical peak and fade slowest.
 */
export const DEVELOPMENT_INTERIM = {
  /** Matches the gap used to place new players behind their peak (ENTRY_GAP_PER_YEAR). */
  gainPerYear: 2.5,
  /**
   * Room to grow = (roomCeiling - capability) / (roomCeiling - 50), within these limits. Above 100
   * so a gifted player still improves on his way to the top (Jeff, Dec 28; was 100).
   */
  roomCeiling: 125,
  room: [0.2, 1.5] as [number, number],
  /** Character 0 → low, 100 → high multiplier (Jeff, Dec 28: matters more; was 0.85-1.15). */
  character: [0.7, 1.3] as [number, number],
  /** Skills grow this many years past the physical peak. */
  skillYearsAfterPeak: 2,
  /** Relative decline per attribute group (physical first, know-how lasts). */
  declineWeight: { physical: 1.3, technical: 0.6, mental: 0.3 },
}

/**
 * PLACEHOLDER body sizes (descriptive only, never used in calculations, §2). Mean height
 * (inches) and weight (pounds) by group and year; see "Data To Look Up".
 */
export const BODY: Record<Role, { height: Anchor[]; weight: Anchor[] }> = {
  passer: { height: [[1890, 68.5], [1950, 72], [2000, 75]], weight: [[1890, 165], [1950, 190], [2000, 225]] },
  back: { height: [[1890, 68], [1950, 71], [2000, 71.5]], weight: [[1890, 165], [1950, 195], [2000, 215]] },
  end: { height: [[1890, 70], [1950, 73], [2000, 75.5]], weight: [[1890, 172], [1950, 205], [2000, 245]] },
  line: { height: [[1890, 70], [1950, 73.5], [2000, 76]], weight: [[1890, 185], [1950, 235], [2000, 310]] },
  kicker: { height: [[1890, 68], [1950, 71], [2000, 73]], weight: [[1890, 160], [1950, 185], [2000, 205]] },
}
/** Spread, and pounds per point of strength away from his ability. */
export const BODY_SPREAD = { heightSd: 2, weightSd: 0.07, weightPerStrength: 0.6 }
