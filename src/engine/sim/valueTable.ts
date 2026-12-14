import type { GameplayBaselines } from '@/data/gameplayBaselines'
import { FUMBLE_RETAIN, KICK_SETBACK, PUNT_OUTCOMES } from '@/data/sim'
import { basePassShare, isLongYardage, kickChances, kickGeometry, type NeutralPass } from './strategy'
import { missedFieldGoalSpot } from './rules'
import type { SimRules, Weather } from './types'

// The coach's sense of field position (§4: final-down choice compares conversion probability and
// failure consequences, field goal chance and value, and punt field position). Instead of a fixed
// curve, the value of every state (field position, down, distance) is worked out from the active
// rules and baselines: the neutral rushing and passing outcomes, fumbles, interceptions, punts,
// field goals and the kickoff format. Plays mix runs and passes in the neutral split
// (basePassShare); on the last down the coach picks whichever of the two is worth more. Built once per rule environment and cached, so it costs nothing per game.
//
// Values are expected point differential (own minus opponent) from the state onward, with each
// change of possession discounted slightly so the calculation converges. Neutral teams, an
// average kicker and calm weather: the coach applies his own kicker and the day's conditions on
// top when he decides.

/** A failed last-down try: probability and the average value left afterwards. */
export interface Failure {
  p: number
  value: number
}

export interface ValueEnvironment {
  rules: SimRules
  baselines: GameplayBaselines
  /** Probability mass of a neutral rushing gain by yards, normal and short-yardage (to go <= 2). */
  gains: Map<number, number>
  shortGains: Map<number, number>
  /** Neutral pass outcomes (normal and long yardage); null while the forward pass is illegal. */
  pass: { normal: NeutralPass; long: NeutralPass } | null
  earlyKicks: boolean
}

export interface ValueTable {
  /** Value of having the ball here (first down) for the team in possession. */
  possession(ballOn: number): number
  /** Value of each option at a state; null where the option doesn't exist. */
  options(ballOn: number, down: number, toGo: number): { go: number; run: number; pass: number | null; punt: number | null; fieldGoal: number | null; runFail: Failure; passFail: Failure | null }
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
  const key = JSON.stringify([env.rules, env.baselines, env.earlyKicks, [...env.gains], [...env.shortGains], env.pass && [env.pass.normal.interception, [...env.pass.normal.gains], [...env.pass.long.gains]]])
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
  const kickParts = (straight: number) => {
    // Average over the spots the ball can be in across the hash marks.
    const half = (r.fieldWidth / 2) * r.hashMarkWidth
    let p = 0
    let short = 0
    let carry = 0
    for (const f of [0, 0.5, 1]) {
      const g = kickGeometry(straight, half * f, r.goalpostWidthFeet)
      const k = kickChances(b, g.path, g.width, avgKick, avgKick, CALM)
      p += (k.aim * k.carry) / 3
      short += (1 - k.carry) / 3
      carry += k.shortCarry / 3
    }
    const unblocked = 1 - b.KICK_BLOCK_RATE
    return { p: p * unblocked, short: short * unblocked, shortCarry: carry }
  }
  const kickAt = (straight: number) => kickParts(straight).p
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

  // Value after a play that gains g yards and keeps the ball (no turnover).
  const after = (x: number, dn: number, tg: number, g: number) => {
    const y = x + g
    if (y >= L) return touchdown()
    if (y <= 0) return safety()
    if (g >= tg) return V[idx(y, 1, firstToGo(y))]!
    if (dn < D) return V[idx(y, dn + 1, Math.min(maxToGo, tg - g))]!
    return give(L - y)
  }
  const runValue = (x: number, dn: number, tg: number) => {
    let v = 0
    for (const [g, p] of tg <= 2 ? shortList : gainList) v += p * after(x, dn, tg, g)
    return (1 - fumbleLost) * v + fumbleLost * give(L - x)
  }
  const catchLost = b.FUMBLE_RATE * (1 - FUMBLE_RETAIN.catch)
  const passValue = (x: number, dn: number, tg: number) => {
    if (!env.pass) return null
    const np = isLongYardage(r, dn, tg) ? env.pass.long : env.pass.normal
    let v = 0
    for (const [g, p] of np.gains) v += p * (g > 0 ? (1 - catchLost) * after(x, dn, tg, g) + catchLost * give(L - Math.min(L - 1, x + g)) : after(x, dn, tg, g))
    return v + np.interception * give(L - Math.min(L - 1, Math.max(1, x + np.interceptionSpot)))
  }
  // Failed tries on the last down (no first down or score, or a turnover): how likely, and what's
  // left afterwards on average. Loss-averse coaches weigh this part more (game.ts decide()).
  const failure = (x: number, tg: number, outcomes: [number, number][], lost: number, lostValue: number): Failure => {
    let p = lost
    let v = lost * lostValue
    for (const [g, q] of outcomes) {
      const y = x + g
      if (g >= tg || y >= L) continue
      p += q
      v += q * after(x, D, tg, g)
    }
    return { p, value: p > 0 ? v / p : 0 }
  }
  const runFail = (x: number, tg: number) =>
    failure(x, tg, (tg <= 2 ? shortList : gainList).map(([g, p]) => [g, p * (1 - fumbleLost)]), fumbleLost, give(L - x))
  const passFail = (x: number, tg: number): Failure | null => {
    if (!env.pass) return null
    const np = isLongYardage(r, D, tg) ? env.pass.long : env.pass.normal
    return failure(x, tg, [...np.gains].map(([g, p]) => [g, g > 0 ? p * (1 - catchLost) : p]), np.interception, give(L - Math.min(L - 1, Math.max(1, x + np.interceptionSpot))))
  }
  // Early downs follow the neutral run/pass split; on the last down the better play is chosen.
  const goValue = (x: number, dn: number, tg: number) => {
    const run = runValue(x, dn, tg)
    const pass = passValue(x, dn, tg)
    if (pass === null) return run
    if (dn >= D) return Math.max(run, pass)
    const s = basePassShare(r, dn, tg)
    return (1 - s) * run + s * pass
  }

  const puntValue = (x: number) => {
    if (r.puntFormat === 'prohibited') return null
    // Mirrors the punter (game.ts puntPlay): a punt that would carry inside the 10 is aimed to land near the 8.
    const landing = x + b.PUNT_DISTANCE > L - 10 ? Math.max(x + 10, L - 8) : x + b.PUNT_DISTANCE
    const onside = r.puntFormat === 'onside' ? PUNT_OUTCOMES.onsideRecovery : 0
    const received = landing >= L ? give(r.touchbackLocation) : give(Math.max(1, L - landing + b.PUNT_RETURN_EFFICIENCY * 0.6))
    const kept = landing >= L ? received : V[idx(Math.min(L - 1, Math.round(landing)), 1, firstToGo(Math.min(L - 1, Math.round(landing))))]!
    const blocked = give(L - Math.max(1, x - 8))
    return b.PUNT_BLOCK_RATE * blocked + (1 - b.PUNT_BLOCK_RATE) * ((1 - onside) * received + onside * kept)
  }

  const fgValue = (x: number) => {
    const straight = L - x + KICK_SETBACK + (r.goalpostAtEndLine ? r.endZoneDepth : 0)
    if (straight > b.FIELD_GOAL_DISTANCE_EFFECT * 2.4) return null
    const { p, short, shortCarry } = kickParts(straight)
    const pts = r.points.fieldGoal + (r.fieldGoalBonusDistance !== null && straight >= r.fieldGoalBonusDistance ? 1 : 0)
    const shortSpot = missedFieldGoalSpot(r, L - x, { carry: shortCarry, returnYards: b.PUNT_RETURN_EFFICIENCY * 0.6 })
    return p * (pts + restart()) + short * give(shortSpot) + (1 - p - short) * give(missedFieldGoalSpot(r, L - x))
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
      return { go: goValue(x, dn, tg), run: runValue(x, dn, tg), pass: passValue(x, dn, tg), punt: puntValue(x), fieldGoal: fgValue(x), runFail: runFail(x, tg), passFail: passFail(x, tg) }
    },
    restart: restart(),
  }
}
