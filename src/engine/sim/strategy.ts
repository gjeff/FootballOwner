import { CONVERSION_CHOICE, KICK_CURVE_WIDTH, KICK_POWER_YARDS_PER_POINT, LONG_YARDAGE_SHARE, PASS_DEPTH_MIX, PASS_SHARE, PASS_DEPTHS, RETURN_OPPORTUNITY, TURNOVER_RETURN_MEAN, WEATHER_EFFECTS } from '@/data/sim'
import { createRng } from '../util/rng'
import type { GameplayBaselines } from '@/data/gameplayBaselines'
import type { SimRules, Weather } from './types'

// Coach decision support (§4): kick probabilities and early-down kick
// eligibility. The same formulas serve the coach (with perceived inputs) and execution (with
// actual inputs); only the inputs differ.

export const logistic = (z: number) => 1 / (1 + Math.exp(-z))
const logit = (p: number) => Math.log(p / (1 - p))

/**
 * Matchup links that keep the league average at the baseline (§7, §8): an evenly matched play
 * happens at the baseline rate, and the spread of matchups moves individual plays up or down
 * without raising the average. Completion uses a logistic link; rare events (interceptions,
 * sacks) a lognormal multiplier corrected by its own mean, given the matchup's random spread.
 */
export function matchupLogistic(p: number, shift: number, shiftSd: number): number {
  return logistic(logit(Math.min(0.97, Math.max(0.01, p))) + logisticOffset(p, shiftSd) + shift)
}

// Gauss-Hermite nodes and weights (7 points) for averages over a normal spread.
const GH = [
  [-2.651961356835233, 0.0009717812450995], [-1.673551628767471, 0.0545155828191270], [-0.816287882858965, 0.4256072526101278],
  [0, 0.8102646175568073], [0.816287882858965, 0.4256072526101278], [1.673551628767471, 0.0545155828191270], [2.651961356835233, 0.0009717812450995],
] as const
const offsetMemo = new Map<string, number>()

/** Logit offset that makes the average over a normal matchup spread equal p (memoized). */
function logisticOffset(p: number, sd: number): number {
  const pc = Math.min(0.97, Math.max(0.01, p))
  const key = `${pc.toFixed(3)}:${sd.toFixed(2)}`
  const hit = offsetMemo.get(key)
  if (hit !== undefined) return hit
  const base = logit(pc)
  let c = 0
  for (let i = 0; i < 30; i++) {
    let mean = 0
    let slope = 0
    for (const [x, w] of GH) {
      const q = logistic(base + c + Math.SQRT2 * sd * x)
      mean += (w / Math.sqrt(Math.PI)) * q
      slope += (w / Math.sqrt(Math.PI)) * q * (1 - q)
    }
    const step = (mean - pc) / Math.max(1e-6, slope)
    c -= step
    if (Math.abs(step) < 1e-6) break
  }
  if (offsetMemo.size > 2000) offsetMemo.clear()
  offsetMemo.set(key, c)
  return c
}
export const matchupMultiplier = (shift: number, shiftSd: number) => Math.exp(shift - (shiftSd * shiftSd) / 2)

/**
 * Unblocked field goal / kick conversion success (§9): accuracy, power, distance curve, goalpost
 * geometry and weather; no hard maximum distance. `distance` is the kick's path length (yards),
 * `widthFeet` the goalposts' effective width seen from the kick angle.
 */
/**
 * The run/pass split before team and game-state adjustments (§4): the base share rises with
 * passing freedom, more passes on long yardage, fewer on short. The play call adds the team's
 * passing priority, adaptation and the scoreboard; the coach's value table uses this neutral split.
 */
export function basePassShare(r: SimRules, down: number, toGo: number): number {
  if (!r.forwardPass) return 0
  let share = PASS_SHARE.base + PASS_SHARE.perFreedom * (r.passingFreedom - 1)
  if (isLongYardage(r, down, toGo)) share += PASS_SHARE.longYardage
  if (toGo <= 2) share += PASS_SHARE.shortYardage
  return Math.min(0.9, Math.max(0.02, share))
}

/**
 * Long yardage: a later down with most of a first down still to gain, or more than a full first
 * down to go (after a penalty or a loss). A fresh first-and-10 is not long yardage.
 */
export const isLongYardage = (r: SimRules, down: number, toGo: number) =>
  toGo > r.firstDownDistance || (down > 1 && toGo >= LONG_YARDAGE_SHARE * r.firstDownDistance)

export const passDepthMix = (longYardage: boolean) => (longYardage ? PASS_DEPTH_MIX.long : PASS_DEPTH_MIX.normal)

/** A neutral pass, as the coach's value table sees it: yards gained when the offense keeps the ball, and interceptions. */
export interface NeutralPass {
  /** Probability by yards of plays where the offense keeps the ball: sacks (losses), incompletions (0), completions. */
  gains: Map<number, number>
  interception: number
  /** Where an intercepted ball ends up, in yards past the line of scrimmage after the return. */
  interceptionSpot: number
}

const passMemo = new Map<string, NeutralPass>()

/**
 * Neutral pass outcomes from the baselines (evenly matched units, calm weather), by sampling the
 * same depth mix and rates the pass play uses. Memoized per baseline set.
 */
export function neutralPass(b: GameplayBaselines, longYardage: boolean): NeutralPass {
  const key = JSON.stringify([b.PASS_COMPLETION_RATE, b.PASS_INTERCEPTION_RATE, b.PASS_SACK_RATE, b.PASS_SACK_LOSS, b.PASS_DEPTH_TENDENCY, b.PASS_YAC, b.PASS_YAC_VARIABILITY, longYardage, PASS_DEPTH_MIX, PASS_DEPTHS])
  const hit = passMemo.get(key)
  if (hit) return hit
  const mix = passDepthMix(longYardage)
  const rng = createRng(0x9a55)
  const counts = new Map<number, number>()
  const n = 8000
  let ints = 0
  let intAir = 0
  for (let i = 0; i < n; i++) {
    const u0 = rng.next()
    const depth = u0 < mix.short ? PASS_DEPTHS.short : u0 < mix.short + mix.medium ? PASS_DEPTHS.medium : PASS_DEPTHS.deep
    const add = (y: number) => counts.set(y, (counts.get(y) ?? 0) + 1)
    if (rng.next() < Math.min(0.5, b.PASS_SACK_RATE * depth.sack)) {
      add(-Math.max(1, Math.round(b.PASS_SACK_LOSS)))
      continue
    }
    let pComp = b.PASS_COMPLETION_RATE * depth.completion
    let pInt = b.PASS_INTERCEPTION_RATE * depth.interception
    const sum = pComp + pInt
    if (sum > 0.95) { pComp *= 0.95 / sum; pInt *= 0.95 / sum }
    const air = Math.max(1, Math.round(b.PASS_DEPTH_TENDENCY * depth.air))
    const u = rng.next()
    if (u < pComp) add(air + Math.round(-Math.log(1 - rng.next()) * b.PASS_YAC * b.PASS_YAC_VARIABILITY))
    else if (u < pComp + pInt) { ints++; intAir += air }
    else add(0)
  }
  const result: NeutralPass = {
    gains: new Map([...counts].map(([y, c]) => [y, c / n])),
    interception: ints / n,
    interceptionSpot: ints ? intAir / ints - RETURN_OPPORTUNITY.interception * TURNOVER_RETURN_MEAN.interception : 0,
  }
  if (passMemo.size > 50) passMemo.clear()
  passMemo.set(key, result)
  return result
}

export function kickSuccess(
  b: GameplayBaselines,
  distance: number,
  widthFeet: number,
  kick: { power: number; accuracy: number },
  ref: { power: number; accuracy: number },
  weather: Weather,
): number {
  const k = kickChances(b, distance, widthFeet, kick, ref, weather)
  return k.aim * k.carry
}

/**
 * A kick's two parts: `carry` = it has the distance, `aim` = it's on line (success = aim × carry).
 * `shortCarry` = how far a kick that falls short travels, for placing a short miss.
 */
export function kickChances(
  b: GameplayBaselines,
  distance: number,
  widthFeet: number,
  kick: { power: number; accuracy: number },
  ref: { power: number; accuracy: number },
  weather: Weather,
): { aim: number; carry: number; shortCarry: number } {
  const wet = !weather.indoors && weather.precipitation !== 'none'
  const wind = weather.indoors ? 0 : weather.windMph
  const d50 = Math.max(5, b.FIELD_GOAL_DISTANCE_EFFECT + (kick.power - ref.power) * KICK_POWER_YARDS_PER_POINT - wind * WEATHER_EFFECTS.kickWindYardsPerMph)
  const w = KICK_CURVE_WIDTH(d50)
  // c puts an average-accuracy kicker at 50% from d50.
  const x = Math.min(0.99, 0.5 / b.FIELD_GOAL_ACCURACY)
  const c = d50 + w * Math.log(x / (1 - x))
  // Short-distance accuracy: misses scale with the individual, the posts' width and wet weather.
  const miss = (1 - b.FIELD_GOAL_ACCURACY) * 2 ** ((ref.accuracy - kick.accuracy) / 20) * (18.5 / Math.max(1, widthFeet))
  const a = Math.max(0.02, (1 - Math.min(0.98, miss)) * (wet ? WEATHER_EFFECTS.kickWet : 1))
  return { aim: a, carry: logistic((c - distance) / w), shortCarry: Math.max(0, Math.min(distance, c) - w) }
}

/** Kick path and effective post width from a lateral offset (yards) and straight distance. */
export function kickGeometry(straight: number, lateral: number, widthFeet: number) {
  const path = Math.hypot(straight, lateral)
  return { path, width: widthFeet * (straight / Math.max(1, path)) }
}

/**
 * Early-down punt and field goal eligibility (§4), once per game: early football may punt or
 * kick before the last down (onside punt recovery makes the punt an offensive weapon, and short
 * series with poor gains make field position worth more than the down). Modern rules: false.
 */
export function earlyKickEligibility(r: SimRules, b: GameplayBaselines): boolean {
  if (r.puntFormat === 'onside') return true
  return (b.RUSH_AVG_GAIN * r.downs) / Math.max(1, r.firstDownDistance) < 1.3
}

/** Chance of each change in the score (own minus theirs) over the drives still to come, each side having `drives` of them. */
function scoringToCome(r: SimRules, drives: number): Map<number, number> {
  const C = CONVERSION_CHOICE
  const td = r.points.touchdown + r.points.kickConversion
  let dist = new Map([[0, 1]])
  const play = (sign: 1 | -1, share: number) => {
    const next = new Map<number, number>()
    const add = (d: number, p: number) => next.set(d, (next.get(d) ?? 0) + p)
    for (const [d, p] of dist) {
      add(d + sign * td, p * share * C.touchdown)
      add(d + sign * r.points.fieldGoal, p * share * C.fieldGoal)
      add(d, p * (1 - share * (C.touchdown + C.fieldGoal)))
    }
    dist = next
  }
  for (let left = drives; left > 0; left--) {
    // The team that just scored kicks off, so the other side has the ball first.
    play(-1, Math.min(1, left))
    play(1, Math.min(1, left))
  }
  return dist
}

/**
 * Whether to play for the conversion instead of kicking it: the coach's chance of winning after
 * each, given his lead (after the touchdown) and the time left. Early in a game that is nearly the
 * points each is worth; late it depends on the margin (down two, up one, up five).
 */
export function playForConversion(r: SimRules, lead: number, secondsLeft: number, kick: number, play: number): boolean {
  if (r.points.playConversion <= 0) return false
  const C = CONVERSION_CHOICE
  const dist = scoringToCome(r, Math.max(0, secondsLeft) / C.driveSeconds / 2)
  const wins = (margin: number) => {
    let p = 0
    for (const [d, q] of dist) p += margin + d > 0 ? q : margin + d === 0 ? q / 2 : 0
    return p
  }
  const now = wins(lead)
  const gain = (chance: number, points: number) => chance * (wins(lead + points) - now)
  return gain(play, r.points.playConversion) - gain(kick, r.points.kickConversion) > C.caution
}
