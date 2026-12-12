import { KICK_CURVE_WIDTH, KICK_POWER_YARDS_PER_POINT, WEATHER_EFFECTS } from '@/data/sim'
import type { GameplayBaselines } from '@/data/gameplayBaselines'
import type { SimRules, Weather } from './types'

// Coach decision support (§4): kick probabilities and early-down kick
// eligibility. The same formulas serve the coach (with perceived inputs) and execution (with
// actual inputs); only the inputs differ.

const logistic = (z: number) => 1 / (1 + Math.exp(-z))

/**
 * Unblocked field goal / kick conversion success (§9): accuracy, power, distance curve, goalpost
 * geometry and weather; no hard maximum distance. `distance` is the kick's path length (yards),
 * `widthFeet` the goalposts' effective width seen from the kick angle.
 */
export function kickSuccess(
  b: GameplayBaselines,
  distance: number,
  widthFeet: number,
  kick: { power: number; accuracy: number },
  ref: { power: number; accuracy: number },
  weather: Weather,
): number {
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
  return a * logistic((c - distance) / w)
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
