import type { GameplayBaselines } from '@/data/gameplayBaselines'
import { FUMBLE_RETAIN, KICK_SETBACK, PUNT_OUTCOMES } from '@/data/sim'
import { kickGeometry, kickSuccess } from './strategy'
import type { SimRules, Weather } from './types'

// The coach's sense of field position (§4: final-down choice compares conversion probability and
// failure consequences, field goal chance and value, and punt field position). Instead of a fixed
// curve, the value of every state (field position, down, distance) is worked out from the active
// rules and baselines: the neutral gain distribution, fumbles, punts, field goals and the kickoff
// format. Built once per rule environment and cached, so it costs nothing per game.
//
// Values are expected point differential (own minus opponent) from the state onward, with each
// change of possession discounted slightly so the calculation converges. Neutral teams, an
// average kicker and calm weather: the coach applies his own kicker and the day's conditions on
// top when he decides.

export interface ValueEnvironment {
  rules: SimRules
  baselines: GameplayBaselines
  /** Probability mass of a neutral rushing gain by yards, normal and short-yardage (to go <= 2). */
  gains: Map<number, number>
  shortGains: Map<number, number>
  earlyKicks: boolean
}

export interface ValueTable {
  /** Value of having the ball here (first down) for the team in possession. */
  possession(ballOn: number): number
  /** Value of each option at a state; null where the option doesn't exist. */
  options(ballOn: number, down: number, toGo: number): { go: number; punt: number | null; fieldGoal: number | null }
  /** Value right after scoring, before the restart (points excluded). */
  restart: number
}

/** Each change of possession is worth this share (keeps the alternating values bounded). */
const POSSESSION_DISCOUNT = 0.95
const MAX_ITERATIONS = 150
const TOLERANCE = 0.002
const CALM: Weather = { temperature: 60, precipitation: 'none', windMph: 0, humidity: 0.5, indoors: false }

const cache = new Map<string, ValueTable>()

export function valueTable(env: ValueEnvironment): ValueTable {
  const key = JSON.stringify([env.rules, env.baselines, env.earlyKicks, [...env.gains], [...env.shortGains]])
  const hit = cache.get(key)
  if (hit) return hit
  const table = build(env)
  if (cache.size > 50) cache.clear()
  cache.set(key, table)
  return table
}

function build(env: ValueEnvironment): ValueTable {
  const r = env.rules
  const b = env.baselines
  const L = Math.round(r.fieldLength)
  const D = Math.max(1, Math.round(r.downs))
  const d = Math.max(1, Math.round(r.firstDownDistance))
  const maxToGo = Math.min(L, d + 15)
  const n = (L + 1) * (D + 1) * (maxToGo + 1)
  const V = new Float64Array(n)
  const idx = (x: number, dn: number, tg: number) => (x * (D + 1) + dn) * (maxToGo + 1) + tg
  const firstToGo = (x: number) => Math.max(1, Math.min(d, L - x))
  const W = (y: number) => {
    const x = Math.min(L - 1, Math.max(1, Math.round(y)))
    return V[idx(x, 1, firstToGo(x))]!
  }
  const give = (y: number) => -POSSESSION_DISCOUNT * W(y)

  const fumbleLost = b.FUMBLE_RATE * (1 - FUMBLE_RETAIN.rush)
  const avgKick = { power: 50, accuracy: 50 }
  const kickAt = (straight: number) => {
    // Average over the spots the ball can be in across the hash marks.
    const half = (r.fieldWidth / 2) * r.hashMarkWidth
    let t = 0
    for (const f of [0, 0.5, 1]) {
      const g = kickGeometry(straight, half * f, r.goalpostWidthFeet)
      t += kickSuccess(b, g.path, g.width, avgKick, avgKick, CALM)
    }
    return (t / 3) * (1 - b.KICK_BLOCK_RATE)
  }
  // Conversion after a touchdown: kick (or the better of kick and play).
  const convKick = r.points.kickConversion > 0 ? kickAt(r.kickConversionDistance === null ? 15 : r.kickConversionDistance + KICK_SETBACK) * r.points.kickConversion : 0
  const convPlay = r.points.playConversion > 0 ? 0.4 * r.points.playConversion : 0
  const conversion = Math.max(convKick, convPlay)
  // After a score: rugby style, the scored-on team kicks and keeps the ball near midfield;
  // otherwise the scorer kicks off; no kickoff = touchback spot.
  const restartSpot = () => {
    if (r.kickoffFormat === 'rugby') return r.kickoffLocation + 2
    if (r.kickoffFormat === 'none') return r.kickoffTouchbackLocation
    const landing = r.kickoffLocation + b.KICKOFF_DISTANCE
    return landing >= L ? r.kickoffTouchbackLocation : Math.max(1, L - landing + b.KICKOFF_RETURN_EFFICIENCY)
  }
  const restart = () => give(restartSpot())
  const touchdown = () => r.points.touchdown + conversion + restart()
  // Safety: the conceding team free-kicks from its touchback spot.
  const safety = () => -r.points.safety - POSSESSION_DISCOUNT * W(L - Math.min(L - 1, r.touchbackLocation + b.PUNT_DISTANCE - b.PUNT_RETURN_EFFICIENCY))

  const gainList = [...env.gains.entries()]
  const shortList = [...env.shortGains.entries()]

  const goValue = (x: number, dn: number, tg: number) => {
    const list = tg <= 2 ? shortList : gainList
    let v = 0
    for (const [g, p] of list) {
      const y = x + g
      let out: number
      if (y >= L) out = touchdown()
      else if (y <= 0) out = safety()
      else if (g >= tg) out = V[idx(y, 1, firstToGo(y))]!
      else if (dn < D) out = V[idx(y, dn + 1, Math.min(maxToGo, tg - g))]!
      else out = give(L - y)
      v += p * out
    }
    return (1 - fumbleLost) * v + fumbleLost * give(L - x)
  }

  const puntValue = (x: number) => {
    if (r.puntFormat === 'prohibited') return null
    const landing = x + b.PUNT_DISTANCE
    const onside = r.puntFormat === 'onside' ? PUNT_OUTCOMES.onsideRecovery : 0
    const received = landing >= L ? give(r.touchbackLocation) : give(Math.max(1, L - landing + b.PUNT_RETURN_EFFICIENCY * 0.6))
    const kept = landing >= L ? received : V[idx(Math.min(L - 1, Math.round(landing)), 1, firstToGo(Math.min(L - 1, Math.round(landing))))]!
    const blocked = give(L - Math.max(1, x - 8))
    return b.PUNT_BLOCK_RATE * blocked + (1 - b.PUNT_BLOCK_RATE) * ((1 - onside) * received + onside * kept)
  }

  const fgValue = (x: number) => {
    const straight = L - x + KICK_SETBACK + (r.goalpostAtEndLine ? r.endZoneDepth : 0)
    if (straight > b.FIELD_GOAL_DISTANCE_EFFECT * 2.4) return null
    const p = kickAt(straight)
    const pts = r.points.fieldGoal + (r.fieldGoalBonusDistance !== null && straight >= r.fieldGoalBonusDistance ? 1 : 0)
    return p * (pts + restart()) + (1 - p) * give(Math.max(r.touchbackLocation, L - x + KICK_SETBACK))
  }

  const best = (x: number, dn: number, tg: number) => {
    let v = goValue(x, dn, tg)
    if (dn >= D || env.earlyKicks) {
      const p = puntValue(x)
      const f = fgValue(x)
      if (p !== null && p > v) v = p
      if (f !== null && f > v) v = f
    }
    return v
  }

  for (let it = 0; it < MAX_ITERATIONS; it++) {
    let delta = 0
    // Sweep from the goal line back so values propagate quickly (Gauss-Seidel).
    for (let x = L - 1; x >= 1; x--) {
      for (let dn = D; dn >= 1; dn--) {
        for (let tg = 1; tg <= maxToGo; tg++) {
          if (tg > L - x) continue
          const i = idx(x, dn, tg)
          const v = best(x, dn, tg)
          delta = Math.max(delta, Math.abs(v - V[i]!))
          V[i] = v
        }
      }
    }
    if (delta < TOLERANCE) break
  }

  const clampState = (ballOn: number, down: number, toGo: number) => {
    const x = Math.min(L - 1, Math.max(1, Math.round(ballOn)))
    return { x, dn: Math.min(D, Math.max(1, down)), tg: Math.min(maxToGo, Math.max(1, Math.round(toGo)), Math.max(1, L - x)) }
  }
  return {
    possession: (ballOn) => W(ballOn),
    options: (ballOn, down, toGo) => {
      const { x, dn, tg } = clampState(ballOn, down, toGo)
      return { go: goValue(x, dn, tg), punt: puntValue(x), fieldGoal: fgValue(x) }
    },
    restart: restart(),
  }
}
