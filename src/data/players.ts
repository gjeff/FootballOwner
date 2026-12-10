import type { Anchor } from '../engine/util/interpolate'
import type { PlayerAttributes, Position } from '../types/people'

// PROVISIONAL player attribute model (Detail - Player Attributes & Perceptions §2-§3, interim
// release Dec 2026). Every number is a placeholder: attribute distributions, position weights
// and capability weights are open in the design. Actual values are hidden from the owner.

export const UNIVERSAL_ATTRIBUTES = ['strength', 'speed', 'agility', 'stamina', 'intelligence', 'discipline', 'durability'] as const
export const TECHNICAL_ATTRIBUTES = [
  'throwingPower', 'passingAccuracy', 'ballCarrying', 'catching', 'routeRunning',
  'runBlocking', 'passBlocking', 'runDefense', 'passRush', 'passCoverage', 'tackling',
] as const
/** Character is the eighth universal attribute; it's stored on the player (`Player.character`). */
export const ATTRIBUTE_KEYS = [...UNIVERSAL_ATTRIBUTES, ...TECHNICAL_ATTRIBUTES] as const

/** Body and mind change on different schedules: physical attributes peak and fade first. */
export const PHYSICAL: readonly (keyof PlayerAttributes)[] = ['strength', 'speed', 'agility', 'stamina']

/** 1890 position groups on each side of the ball (one-platoon football: everyone plays both ways). */
export type Role = 'passer' | 'back' | 'end' | 'line'
export const OFFENSE_ROLE: Record<Position, Role> = { QB: 'passer', HB: 'back', FB: 'back', E: 'end', C: 'line', G: 'line', T: 'line' }
export const DEFENSE_ROLE: Record<Position, 'back' | 'end' | 'line'> = { QB: 'back', HB: 'back', FB: 'back', E: 'end', C: 'line', G: 'line', T: 'line' }

type Weights = Partial<Record<keyof PlayerAttributes, number>>

/**
 * Capability weights (§3): Pass and Run on offense (contribution to passing and rushing) and
 * on defense (stopping them), by the player's role on that side. Each set sums to 1.
 */
export const CAPABILITY_WEIGHTS: {
  offenseRun: Record<Role, Weights>
  offensePass: Record<Role, Weights>
  defenseRun: Record<'back' | 'end' | 'line', Weights>
  defensePass: Record<'back' | 'end' | 'line', Weights>
} = {
  offenseRun: {
    passer: { ballCarrying: 0.3, speed: 0.15, agility: 0.15, intelligence: 0.25, discipline: 0.15 },
    back: { ballCarrying: 0.3, speed: 0.2, agility: 0.2, strength: 0.1, intelligence: 0.1, discipline: 0.1 },
    end: { runBlocking: 0.4, strength: 0.2, agility: 0.15, intelligence: 0.15, discipline: 0.1 },
    line: { runBlocking: 0.45, strength: 0.25, agility: 0.1, intelligence: 0.1, discipline: 0.1 },
  },
  offensePass: {
    passer: { throwingPower: 0.3, passingAccuracy: 0.35, intelligence: 0.2, discipline: 0.15 },
    back: { catching: 0.3, routeRunning: 0.2, speed: 0.2, agility: 0.15, passBlocking: 0.15 },
    end: { catching: 0.35, routeRunning: 0.25, speed: 0.25, agility: 0.15 },
    line: { passBlocking: 0.5, strength: 0.2, agility: 0.1, intelligence: 0.1, discipline: 0.1 },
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

/** Position strengths and weaknesses, applied around the player's ability so they shape him without changing how good he is. */
export const POSITION_BIAS: Record<Position, Weights> = {
  QB: { throwingPower: 12, passingAccuracy: 12, intelligence: 10, discipline: 4, ballCarrying: 2, runBlocking: -8, passRush: -8, passBlocking: -6, strength: -4 },
  HB: { speed: 10, agility: 10, ballCarrying: 12, catching: 4, routeRunning: 2, passCoverage: 4, tackling: 2, runBlocking: -8, passRush: -8, strength: -4, throwingPower: -4 },
  FB: { strength: 6, ballCarrying: 8, runBlocking: 4, tackling: 6, runDefense: 4, speed: -2, passingAccuracy: -6, routeRunning: -4 },
  E: { speed: 4, agility: 4, catching: 8, routeRunning: 6, passRush: 6, tackling: 4, runDefense: 2, throwingPower: -6, passingAccuracy: -6, ballCarrying: -4 },
  C: { strength: 8, runBlocking: 10, passBlocking: 10, intelligence: 6, runDefense: 6, speed: -8, agility: -4, catching: -8, routeRunning: -10, throwingPower: -8, passingAccuracy: -8, ballCarrying: -8 },
  G: { strength: 12, runBlocking: 12, passBlocking: 8, runDefense: 8, passRush: 4, speed: -10, agility: -6, catching: -10, routeRunning: -10, throwingPower: -8, passingAccuracy: -8, ballCarrying: -8, passCoverage: -6 },
  T: { strength: 10, runBlocking: 10, passBlocking: 10, runDefense: 8, passRush: 6, speed: -8, agility: -4, catching: -8, routeRunning: -10, throwingPower: -8, passingAccuracy: -8, ballCarrying: -8, passCoverage: -6 },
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
  /** Room to grow = (roomCeiling - capability) / (roomCeiling - 50), within these limits. */
  roomCeiling: 100,
  room: [0.2, 1.5] as [number, number],
  /** Character 0 → low, 100 → high multiplier. */
  character: [0.85, 1.15] as [number, number],
  /** Skills grow this many years past the physical peak. */
  skillYearsAfterPeak: 2,
  /** Relative decline per attribute group (physical first, know-how lasts). */
  declineWeight: { physical: 1.3, technical: 0.6, mental: 0.3 },
}

/**
 * PLACEHOLDER body sizes (descriptive only, never used in calculations, §2). Mean height
 * (inches) and weight (pounds) by group and year; see "Data To Look Up".
 */
export const BODY: Record<'passer' | 'back' | 'end' | 'line', { height: Anchor[]; weight: Anchor[] }> = {
  passer: { height: [[1890, 68.5], [1950, 72], [2000, 75]], weight: [[1890, 165], [1950, 190], [2000, 225]] },
  back: { height: [[1890, 68], [1950, 71], [2000, 71.5]], weight: [[1890, 165], [1950, 195], [2000, 215]] },
  end: { height: [[1890, 70], [1950, 73], [2000, 75.5]], weight: [[1890, 172], [1950, 205], [2000, 245]] },
  line: { height: [[1890, 70], [1950, 73.5], [2000, 76]], weight: [[1890, 185], [1950, 235], [2000, 310]] },
}
/** Spread, and pounds per point of strength away from his ability. */
export const BODY_SPREAD = { heightSd: 2, weightSd: 0.07, weightPerStrength: 0.6 }
