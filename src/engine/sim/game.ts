import {
  ACCUMULATED_PER_SNAP, ADAPTATION, CATASTROPHIC_DEATH_SHARE, CATASTROPHIC_PER_PLAYER_SNAP, CATASTROPHIC_SAFETY, COACHING_INFLUENCE, CROWD,
  DECISION_NOISE, DEFENSIVE_EMPHASIS, DEFENSIVE_LEAN, DISCIPLINARIAN_RANGE, DISCIPLINE_HALVING, DURABILITY_DOUBLING, ENGINE_VERSION,
  EXECUTION_SD, FATIGUE_FAST_SECONDS, FATIGUE_FAST_SHARE, FATIGUE_PER_PLAY, FATIGUE_SLOW_SECONDS, FUMBLE_CONTEXT,
  FUMBLE_FATIGUE, FUMBLE_RETAIN, HEAT, INJURY_EXPOSURE_NORMALIZER, PENALTY_FATIGUE, IMPAIRMENT, INFRACTION_SHARES, INJURY_DAMAGE, INJURY_ROLE_FACTOR, INJURY_STOPPAGE_SECONDS,
  KICKOFF_OUT_OF_BOUNDS, KICKOFF_SD, KICK_FATIGUE_SENSITIVITY, KICK_SETBACK, MINOR_LEAVES, MOTIVATOR, OTHER_DUTY_FACTOR,
  OUT_OF_BOUNDS, PASS_DEPTHS, PASS_MATCHUP_BETA, PENALTY_TABLE, PERIOD_BREAK_SECONDS, PLAY_DURATION_BY_TYPE,
  PLAY_SECONDS_PER_YARD, PRE_SNAP_SHARE, PUNT_OUTCOMES, PUNT_SD, RETURN_INJURY_FACTOR, RETURN_OPPORTUNITY,
  REPLAY_ERROR_REVIEW_SHARE, RETURN_SD_SHARE, RETURN_SPREAD, RUGBY_KICKOFF, RUNNER_BUCKET_SHIFT, RUN_BLOCK_RANK_DECAY, RUSH_BUCKETS, RUSH_SHAPES, RUSH_TAIL_MEAN,
  SCORE_STOPPAGE_SECONDS, SCRIMMAGE_RECOVERY_DISTANCE, SECURITY_HALVING, SEVERITY_DAYS, SHORT_YARDAGE_SHAPE,
  STAGE_SCALE, STAMINA_LOAD_PER_POINT, SUPPORT_BLOCK_SHARE, TACTICIAN_EFFECT, TEMPO, TIMEOUT_SECONDS,
  TURNOVER_RETURN_MEAN, TURF, WEATHER_EFFECTS, WORKLOAD,
  YAC_HALVING,
  PASS_MATCHUP_SD,
  LAST_DOWN_LOSS_AVERSION,
  SNAP_MARGIN,
  PLAY_CLOCK_START,
  COACH_PASS_EFFECT,
  CONVERSION_DEFENSE,
} from '@/data/sim'
import { defenseRole, offenseRole } from '@/data/players'
import type { GameplayBaselines } from '@/data/gameplayBaselines'
import { NEUTRAL_ADJUSTMENTS, type RuleAdjustments } from '@/data/rules/effects'
import type { Position } from '@/types/people'
import { createRng, type Rng } from '../util/rng'
import { combinedFatigue, fatigueFactor, fatigueInjuryFactor, stageCapabilities, type Stage } from './capability'
import { basePassShare, earlyKickEligibility, isLongYardage, kickChances, kickGeometry, kickSuccess, matchupLogistic, matchupMultiplier, neutralPass, passDepthMix, playForConversion } from './strategy'
import { valueTable, type ValueTable } from './valueTable'
import { selectHighlights } from './highlights'
import { injuryRetirementRisk } from './injury'
import { winProbability } from './winProbability'
import { missedFieldGoalSpot } from './rules'
import { COACHING_EFFECTS } from '@/data/staff'

/** Final-down decision noise for a head coach's game management: wider for a weak tactician, narrower for a strong one. */
const decisionNoiseFactor = (skill: number) => COACHING_EFFECTS.decisionNoise[0] + (COACHING_EFFECTS.decisionNoise[1] - COACHING_EFFECTS.decisionNoise[0]) * Math.min(1, Math.max(0, skill / 100))
import type {
  CandidateEvent, DriveRecord, DriveResult, GameInput, GameResult, InjuryOutcome, LeagueReference, PlayRecord, PlayType,
  Severity, SimPlayer, SimRules, StatKey, StatLine, TeamTotals,
} from './types'

// Football Simulation Engine (Detail - Football Simulation Engine). One game, play by play,
// from immutable inputs and a seed. Generates actual plays and derives every statistic from
// them; presentation never changes outcomes. No physical movement, named formations or
// collision simulation. All numbers come from data/sim.ts and the baselines snapshot.

type Side = 0 | 1
type Role = keyof typeof WORKLOAD
type Call = 'run' | 'pass' | 'punt' | 'fieldGoal' | 'kneel'

interface Live {
  p: SimPlayer
  t: Side
  cap: ReturnType<typeof stageCapabilities>
  fast: number
  slow: number
  imp: number
  /** bench, on the field, or gone for the game (injury, ejection). */
  state: 'bench' | 'field' | 'out'
  /** Period he last left the field (limited re-entry); and whether he has ever left (no re-entry). */
  leftPeriod: number | null
  removed: boolean
  started: boolean
  snaps: number
  /** Slots while on the field. */
  offSlot: Position | null
  defSlot: Position | null
  /** How well his position suits each slot, filled in as asked (Game.suit). */
  suits: Partial<Record<Position, { fit: number; call: number }>>
  injured: boolean
}

interface Team {
  input: SimTeam2
  idx: Side
  players: Live[]
  /** One-platoon: offense and defense are the same array. */
  offense: Live[]
  defense: Live[]
  timeouts: number
  score: number
  periodPoints: number[]
  motivator: number
  returner: Live | null
  adapt: { run: [number, number]; pass: [number, number]; passShift: number }
  penalties: number
  penaltyYds: number
  penaltyFirstDowns: number
  giveaways: number
  possessionSeconds: number
  drives: number
  scoringOpportunities: number
}
type SimTeam2 = GameInput['home']

interface Pending { lp: Live; key: StatKey; v: number }

interface RushOutcome { yards: number; carrier: Live; fumble: FumbleOutcome | null; outOfBounds: boolean; tackler: Live | null; contrib: number }
interface FumbleOutcome { spot: number; lost: boolean; recoverer: Live | null; forcer: Live | null; returnYards: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// ---- Neutral rushing calibration: equal matchups produce the baseline mean (§3) ----

const neutralMemo = new Map<string, number>()
function neutralRawMean(sigmaB: number, sigmaR: number): number {
  const key = `${sigmaB.toFixed(2)}:${sigmaR.toFixed(2)}`
  const hit = neutralMemo.get(key)
  if (hit !== undefined) return hit
  const rng = createRng(0x5eed)
  let total = 0
  const n = 4000
  for (let i = 0; i < n; i++) total += rawRush(rng, Math.tanh(rng.normal(0, sigmaB)), Math.tanh(rng.normal(0, sigmaR)), 99, 1)
  const mean = total / n
  neutralMemo.set(key, mean)
  return mean
}

/** Neutral rushing gain distribution in whole yards (for the coach's value table), memoized like the calibration. */
const pmfMemo = new Map<string, Map<number, number>>()
function neutralGains(sigmaB: number, sigmaR: number, scale: number, b: GameplayBaselines, short: boolean): Map<number, number> {
  const key = `${sigmaB.toFixed(2)}:${sigmaR.toFixed(2)}:${scale.toFixed(4)}:${b.RUSH_AVG_GAIN}:${b.RUSH_GAIN_VARIABILITY}:${b.RUSH_SHORT_YARDAGE_EFFICIENCY}:${short}`
  const hit = pmfMemo.get(key)
  if (hit) return hit
  const rng = createRng(0x9a1e)
  const counts = new Map<number, number>()
  const n = 6000
  const avg = b.RUSH_AVG_GAIN
  for (let i = 0; i < n; i++) {
    const raw = rawRush(rng, Math.tanh(rng.normal(0, sigmaB)), Math.tanh(rng.normal(0, sigmaR)), short ? 1 : 99, b.RUSH_SHORT_YARDAGE_EFFICIENCY)
    const y = Math.round(avg + (raw * scale - avg) * b.RUSH_GAIN_VARIABILITY)
    counts.set(y, (counts.get(y) ?? 0) + 1)
  }
  const pmf = new Map([...counts].map(([y, c]) => [y, c / n]))
  if (pmfMemo.size > 200) pmfMemo.clear()
  pmfMemo.set(key, pmf)
  return pmf
}

/** One raw rushing gain on the illustrative bucket scale (before scaling to the baseline). */
function rawRush(rng: Rng, b: number, r: number, toGo: number, shortEff: number): number {
  const A = RUSH_SHAPES.average
  const T = b >= 0 ? RUSH_SHAPES.excellent : RUSH_SHAPES.poor
  const k = Math.abs(b)
  const shape = A.map((a, i) => a + k * (T[i]! - a))
  if (toGo <= 2) for (let i = 0; i < shape.length; i++) shape[i]! *= SHORT_YARDAGE_SHAPE[i]! ** shortEff
  let total = shape.reduce((t, x) => t + x, 0)
  let u = rng.next() * total
  let i = 0
  for (; i < shape.length - 1; i++) {
    u -= shape[i]!
    if (u < 0) break
  }
  total = rng.next()
  if (r > 0 && total < r * RUNNER_BUCKET_SHIFT) i = Math.min(shape.length - 1, i + 1)
  else if (r < 0 && total < -r * RUNNER_BUCKET_SHIFT) i = Math.max(0, i - 1)
  const [lo, hi] = RUSH_BUCKETS[i]!
  if (i === RUSH_BUCKETS.length - 1) return lo - Math.log(1 - rng.next()) * RUSH_TAIL_MEAN
  return lo + rng.next() * (hi - lo + 1) - 0.5
}

/** Role used for workload and injury exposure from a slot position. */
function roleOf(slot: Position | null): Role {
  if (!slot) return 'OL'
  if (slot === 'K' || slot === 'P') return 'K'
  return slot
}

const OFFENSE_SLOT_ORDER: Position[] = ['QB', 'OL', 'TE', 'WR', 'RB']

function offensiveSlots(n: number, passing: boolean): Position[] {
  const qb = n >= 2 ? 1 : 0
  const ol = Math.max(1, Math.round((n * 5) / 11))
  let te = passing ? 1 : 2
  let wr = passing ? 2 : 0
  let rb = n - qb - ol - te - wr
  while (rb < 0 && wr > 0) { wr--; rb++ }
  while (rb < 0 && te > 0) { te--; rb++ }
  const out: Position[] = []
  const counts: Record<string, number> = { QB: qb, OL: ol, TE: te, WR: wr, RB: Math.max(0, rb) }
  for (const pos of OFFENSE_SLOT_ORDER) for (let i = 0; i < counts[pos]!; i++) out.push(pos)
  return out.slice(0, n)
}

function defensiveSlots(n: number, passing: boolean): Position[] {
  const share = passing ? { DL: 2, EDGE: 2, LB: 3 } : { DL: 4, EDGE: 2, LB: 3 }
  const dl = Math.round((n * share.DL) / 11)
  const edge = Math.round((n * share.EDGE) / 11)
  const lb = Math.round((n * share.LB) / 11)
  const db = Math.max(0, n - dl - edge - lb)
  return [...Array(dl).fill('DL'), ...Array(edge).fill('EDGE'), ...Array(lb).fill('LB'), ...Array(db).fill('DB')].slice(0, n) as Position[]
}

/** One-platoon defensive slot from a player's other-side assignment (stored secondary position). */
function defensiveSlotOf(p: SimPlayer): Position {
  for (const pos of [p.position, p.secondaryPosition]) if (pos === 'DL' || pos === 'EDGE' || pos === 'LB' || pos === 'DB') return pos
  const r = defenseRole(p)
  return r === 'line' ? 'DL' : r === 'end' ? 'EDGE' : p.position === 'QB' ? 'DB' : 'LB'
}

function sameGroup(p: SimPlayer, slot: Position): boolean {
  const offensive = ['QB', 'RB', 'WR', 'TE', 'OL'].includes(slot)
  if (offensive) {
    const fake = { position: slot, secondaryPosition: null }
    return offenseRole(p) === offenseRole(fake)
  }
  return defenseRole(p) === defenseRole({ position: slot, secondaryPosition: null })
}

const OFFENSE_SIDE: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL']
const DEFENSE_SIDE: Position[] = ['DL', 'EDGE', 'LB', 'DB']

/**
 * Who a coach turns to for a slot under two platoons (Jeff, Dec 28: defensive players never play
 * offense, or the other way round), lowest first. The coach's view of a player is of his own
 * job, so it can't say how he'd do across the line: a cornerback isn't a halfback because he is
 * a better cornerback than the halfback is a halfback. The other side is for when no one is left.
 */
function callOrder(p: SimPlayer, slot: Position): number {
  const side = OFFENSE_SIDE.includes(slot) ? OFFENSE_SIDE : DEFENSE_SIDE
  if (side.includes(p.position)) return sameGroup({ ...p, secondaryPosition: null }, slot) ? 0 : 2
  // A veteran of two-way football who really played there.
  return p.secondaryPosition && side.includes(p.secondaryPosition) && sameGroup({ ...p, position: p.secondaryPosition, secondaryPosition: null }, slot) ? 1 : 3
}

function emptyTotals(periods: number): TeamTotals {
  return {
    points: 0, periodPoints: Array(periods).fill(0), plays: 0, firstDowns: 0, rushAtt: 0, rushYds: 0, passAtt: 0, passComp: 0, passYds: 0,
    sacksTaken: 0, rushYdsAllowed: 0, passYdsAllowed: 0, fumbles: 0, giveaways: 0, takeaways: 0, penalties: 0, penaltyYds: 0,
    punts: 0, fga: 0, fgm: 0, possessionSeconds: 0, drives: 0, scoringOpportunities: 0,
  }
}

class Game {
  readonly r: SimRules
  readonly b: GameplayBaselines
  readonly adj: RuleAdjustments
  readonly ref: LeagueReference
  readonly rng: Rng
  readonly L: number
  readonly teams: [Team, Team]
  readonly stats = new Map<string, StatLine>()
  readonly plays: PlayRecord[] = []
  readonly drives: DriveRecord[] = []
  readonly injuries: InjuryOutcome[] = []
  readonly events: CandidateEvent[] = []
  readonly earlyKicks: boolean
  readonly passWeights: [number, number]
  readonly rushScale: number
  readonly table: ValueTable
  sigma = { b: 0, r: 0 }
  /** Structural offsets between stage scales, averaged over both teams, so equal teams meet at neutral (§3). */
  readonly center: { run: number; runner: number; pass: number; sack: number; yac: number }
  readonly heat: number
  readonly specialistsExist: [boolean, boolean]

  period = 1
  periodSeconds: number
  clock: number
  poss: Side = 0
  ballOn = 0
  /** How far the last field goal that fell short travelled (placing it under the Touchback rule). */
  lastShortCarry = 0
  down = 1
  target = 0
  clockRunning = false
  elapsed = 0
  live = 0
  interruption = 0
  restart: { kind: 'kickoff' | 'freeKick'; team: Side } | null = null
  conversion: { team: Side; lateral: number } | null = null
  openingKicker: Side
  hurry = false
  drive: { team: Side; period: number; startClock: number; startBallOn: number; plays: number; firstPlay: number; deltas: Record<string, StatLine> } | null = null
  pending: Pending[] = []
  ot = { periods: 0, sudden: false, equal: false, possessions: [0, 0] as [number, number], fixed: false }
  over = false
  decidedByLot = false
  calledPenalties = 0
  badCalls = 0
  physicality = 0
  explosive = 0
  pregameWp: number
  strength: [number, number]
  lastWp: number
  leadChanges = 0
  lateLeadChanges = 0
  uncertainty = 0
  decisive = 0
  maxDeficit: [number, number] = [0, 0]
  /** Score [home, away] and period when each side's deficit was deepest (for comeback stories). */
  maxDeficitAt: [{ score: [number, number]; period: number } | null, { score: [number, number]; period: number } | null] = [null, null]
  playCounts: Record<string, number> = {}

  /** A wet-weather multiplier on this game's surface: turf takes part of the effect away (no muddy field). */
  onSurface(multiplier: number): number {
    return this.input.surface === 'turf' ? 1 + (multiplier - 1) * (1 - TURF.wetShareRemoved) : multiplier
  }

  constructor(readonly input: GameInput) {
    this.r = input.rules
    this.b = input.baselines
    this.adj = input.adjustments ?? NEUTRAL_ADJUSTMENTS
    this.ref = input.reference
    this.L = this.r.fieldLength
    this.rng = createRng(input.seed)
    this.periodSeconds = (this.r.gameMinutes * 60) / this.r.periods
    this.clock = this.periodSeconds
    this.earlyKicks = input.earlyKicks ?? earlyKickEligibility(this.r, this.b)
    this.teams = [this.makeTeam(input.home, 0), this.makeTeam(input.away, 1)]
    this.passWeights = [0, 1].map((i) => (this.r.forwardPass ? this.teams[i as Side].input.coach.passTendency / 100 : 0)) as [number, number]
    this.specialistsExist = [0, 1].map((i) => this.teams[i as Side].players.some((l) => l.p.position === 'K' || l.p.position === 'P')) as [boolean, boolean]
    const w = input.weather
    this.heat = w.indoors ? 1 : 1 + Math.max(0, w.temperature - HEAT.above) * HEAT.perDegree * (0.5 + w.humidity)
    for (const t of this.teams) this.pickUnits(t, true)
    for (const t of this.teams) for (const l of [...t.offense, ...t.defense]) l.started = true
    for (const t of this.teams) t.returner = this.chooseReturner(t)
    this.center = this.centers()
    this.rushScale = this.calibrateRush()
    this.table = valueTable({
      rules: this.r, baselines: this.b, earlyKicks: this.earlyKicks,
      gains: neutralGains(this.sigma.b, this.sigma.r, this.rushScale, this.b, false),
      shortGains: neutralGains(this.sigma.b, this.sigma.r, this.rushScale, this.b, true),
      pass: this.r.forwardPass ? { normal: neutralPass(this.b, false), long: neutralPass(this.b, true) } : null,
    })
    this.strength = [this.teamStrength(this.teams[0]), this.teamStrength(this.teams[1])]
    this.pregameWp = winProbability(this.r, { margin: 0, fractionLeft: 1, strengthEdge: this.strength[0] - this.strength[1], possessionValue: 0 })
    this.lastWp = this.pregameWp
    // Coin toss. Rugby style: the kicking team keeps the ball, so the winner kicks; otherwise he receives.
    const winner: Side = this.rng.next() < 0.5 ? 0 : 1
    this.openingKicker = this.r.kickoffFormat === 'rugby' ? winner : ((1 - winner) as Side)
    this.restart = { kind: 'kickoff', team: this.openingKicker }
  }

  // ------------------------------------------------------------------ setup

  makeTeam(input: SimTeam2, idx: Side): Team {
    return {
      input, idx,
      players: input.players.map((p) => ({
        p, t: idx, cap: stageCapabilities(p.attributes), fast: 0, slow: 0, imp: p.impairment, state: 'bench', leftPeriod: null,
        removed: false, started: false, snaps: 0, offSlot: null, defSlot: null, suits: {}, injured: false,
      })),
      offense: [], defense: [], timeouts: this.r.timeoutsPerHalf, score: 0, periodPoints: Array(this.r.periods).fill(0), motivator: 0,
      returner: null, adapt: { run: [0, 0], pass: [0, 0], passShift: 0 }, penalties: 0, penaltyYds: 0, penaltyFirstDowns: 0, giveaways: 0,
      possessionSeconds: 0, drives: 0, scoringOpportunities: 0,
    }
  }

  get onePlatoon() {
    return this.r.substitution === 'noReentry' || this.r.substitution === 'limitedReentry'
  }

  /** Average actual effective capability of the starters (pregame strength for win probability only). */
  teamStrength(t: Team): number {
    const u = [...new Set([...t.offense, ...t.defense])]
    if (!u.length) return 0
    return u.reduce((s, l) => s + (l.cap.runBlock + l.cap.carry + l.cap.runDisrupt + l.cap.tackle) / 4, 0) / u.length
  }

  centers() {
    const avg = (xs: number[]) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0)
    const level = (t: Team) => {
      const carrierW = t.offense.map((l) => ({ l, w: (l.offSlot === 'RB' ? 1 : l.offSlot === 'QB' ? 0.12 : l.offSlot === 'TE' || l.offSlot === 'WR' ? 0.05 : 0) * l.p.perceived.run }))
      const cw = carrierW.reduce((x, c) => x + c.w, 0) || 1
      const carrier = [...carrierW].sort((a, b) => b.w - a.w)[0]?.l ?? null
      const qb = t.offense.find((l) => l.offSlot === 'QB')
      const receivers = t.offense.filter((l) => l !== qb && l.offSlot !== 'OL')
      return {
        block: this.blockWeights(t, t.offense, carrier).reduce((x, b) => x + b.w * b.l.cap.runBlock, 0),
        disrupt: this.lineWeights(t.defense).reduce((x, b) => x + b.w * b.l.cap.runDisrupt, 0),
        carry: carrierW.reduce((x, c) => x + (c.w / cw) * c.l.cap.carry, 0),
        tackle: this.tackleWeights(t.defense, 3).reduce((x, b) => x + b.w * b.l.cap.tackle, 0),
        throw: ((qb?.cap.throwAccuracy ?? 20) + avg(receivers.map((l) => l.cap.receive))) / 2,
        cover: avg(t.defense.filter((l) => l.defSlot === 'DB' || l.defSlot === 'LB').map((l) => l.cap.coverage)),
        protect: avg(t.offense.filter((l) => l !== qb && (l.offSlot === 'OL' || l.offSlot === 'TE' || l.offSlot === 'RB')).map((l) => l.cap.passBlock)),
        rush: avg(t.defense.filter((l) => l.defSlot === 'DL' || l.defSlot === 'EDGE').map((l) => l.cap.passRush)),
        catchCarry: avg(receivers.map((l) => l.cap.carry)),
        openTackle: this.tackleWeights(t.defense, 10).reduce((x, b) => x + b.w * b.l.cap.tackle, 0),
      }
    }
    const [h, a] = [level(this.teams[0]), level(this.teams[1])]
    return {
      run: (h.block - a.disrupt + (a.block - h.disrupt)) / 2,
      runner: (h.carry - a.tackle + (a.carry - h.tackle)) / 2,
      pass: (h.throw - a.cover + (a.throw - h.cover)) / 2,
      sack: (h.rush - a.protect + (a.rush - h.protect)) / 2,
      yac: (h.catchCarry - a.openTackle + (a.catchCarry - h.openTackle)) / 2,
    }
  }

  /** Average performance multiplier of a group (structural offsets scale with condition like the draws do). */
  groupPerf(ls: Live[]): number {
    return ls.length ? ls.reduce((t, l) => t + this.perf(l), 0) / ls.length : 1
  }

  calibrateRush(): number {
    const blockW = this.blockWeights(this.teams[0], this.teams[0].offense, null)
    const defW = this.lineWeights(this.teams[1].defense)
    const sd = (ws: number[]) => EXECUTION_SD * Math.sqrt(ws.reduce((t, w) => t + w * w, 0))
    const sigmaB = Math.hypot(sd(blockW.map((x) => x.w)), sd(defW.map((x) => x.w))) / STAGE_SCALE
    const tacklers = this.tackleWeights(this.teams[1].defense, 3)
    const sigmaR = Math.hypot(EXECUTION_SD, sd(tacklers.map((x) => x.w))) / STAGE_SCALE
    this.sigma = { b: Math.round(sigmaB * 20) / 20, r: Math.round(sigmaR * 20) / 20 }
    const raw = neutralRawMean(Math.round(sigmaB * 50) / 50, Math.round(sigmaR * 50) / 50)
    return this.b.RUSH_AVG_GAIN / Math.max(0.5, raw)
  }

  // ------------------------------------------------------------------ condition

  shortTerm(l: Live) {
    return Math.min(100, l.fast + l.slow)
  }

  fatigueOf(l: Live) {
    return combinedFatigue(this.shortTerm(l), l.p.fatigue)
  }

  condition(l: Live) {
    return fatigueFactor(this.fatigueOf(l)) * (1 - l.imp)
  }

  /** Effective capability multiplier: condition, coaching tactics and motivation. */
  perf(l: Live): number {
    const t = this.teams[l.t]
    // The unit he is playing in: offense while his team has the ball (GM & Coaching §5.3, §6).
    const unit = l.t === this.poss ? t.input.coach.tactician.offense : t.input.coach.tactician.defense
    const tactics = TACTICIAN_EFFECT * COACHING_INFLUENCE(this.r.inGameCoaching) * ((unit - 50) / 50)
    return this.condition(l) * (1 + tactics + t.motivator)
  }

  /** A realized execution draw (§2): the same draw drives the outcome and the player's performance evidence. */
  draw(l: Live, stage: Stage | 'sackSecurity'): number {
    return this.expected(l, stage) + this.rng.normal(0, EXECUTION_SD)
  }

  /** Effective capability for a stage without the execution noise (what the draw is centred on). */
  expected(l: Live, stage: Stage | 'sackSecurity'): number {
    const perf = stage === 'kickPower' || stage === 'kickAccuracy' ? 1 - (1 - this.perf(l)) * KICK_FATIGUE_SENSITIVITY : this.perf(l)
    return l.cap[stage] * perf
  }

  rest(seconds: number) {
    if (seconds <= 0) return
    const rec = this.b.IN_GAME_RECOVERY
    const f = Math.exp((-seconds * rec) / FATIGUE_FAST_SECONDS)
    const s = Math.exp((-seconds * rec) / FATIGUE_SLOW_SECONDS)
    for (const t of this.teams) for (const l of t.players) {
      l.fast *= f
      l.slow *= s
    }
  }

  tire(l: Live, role: Role, factor = 1) {
    const load = FATIGUE_PER_PLAY * WORKLOAD[role] * this.b.PLAY_FATIGUE * this.heat * factor * (1 + (50 - l.p.attributes.stamina) * STAMINA_LOAD_PER_POINT) * (this.hurry ? 1.15 : 1)
    l.fast += load * FATIGUE_FAST_SHARE
    l.slow += load * (1 - FATIGUE_FAST_SHARE)
    const over = l.fast + l.slow - 100
    if (over > 0) l.fast = Math.max(0, l.fast - over)
  }

  // ------------------------------------------------------------------ personnel (§4)

  coachValue(l: Live, side: 'offense' | 'defense'): number {
    void side
    const pw = this.passWeights[l.t]
    return (l.p.perceived.run * (1 - pw) + l.p.perceived.pass * pw) * this.condition(l)
  }

  /** How well his position suits each slot, and when a coach turns to him for it: fixed for the game, asked every snap. */
  suit(l: Live, slot: Position): { fit: number; call: number } {
    return (l.suits[slot] ??= { fit: this.fit(l, slot), call: this.onePlatoon ? 0 : callOrder(l.p, slot) })
  }

  fit(l: Live, slot: Position): number {
    if (l.p.position === slot) return 1
    if (l.p.secondaryPosition === slot) return 0.92
    return sameGroup(l.p, slot) ? 0.75 : 0.55
  }

  eligible(l: Live): boolean {
    if (l.state === 'out') return false
    if (this.r.substitution === 'noReentry' && l.removed) return false
    if (this.r.substitution === 'limitedReentry' && l.leftPeriod !== null && l.leftPeriod >= this.period) return false
    return true
  }

  /** The best candidate for a slot; under two platoons, the right side of the ball comes before ability. */
  bestFor(slot: Position, pool: Live[], score: (l: Live) => number): Live | null {
    let best: Live | null = null
    let bestScore = -Infinity
    let bestCall = Infinity
    for (const l of pool) {
      const { call } = this.suit(l, slot)
      if (call > bestCall) continue
      const s = score(l)
      if (call < bestCall || s > bestScore) [best, bestScore, bestCall] = [l, s, call]
    }
    return best
  }

  /** Greedy slot filling by the coach's perceived value and positional fit; continuity favours who is out there. */
  pickUnit(t: Team, slots: Position[], side: 'offense' | 'defense', current: Live[]): Live[] {
    const unit: Live[] = []
    // Nobody tires while the unit is picked, so each man is weighed once.
    const pool = t.players.filter((l) => this.eligible(l)).map((l) => ({ l, value: this.coachValue(l, side), out: current.includes(l) }))
    const continuity = (slot: Position) => (slot === 'QB' || slot === 'OL' ? 1.15 : slot === 'RB' || slot === 'WR' || slot === 'TE' ? 1.06 : 1.02)
    for (const slot of slots) {
      const stay = continuity(slot)
      let at = -1
      let bestScore = -Infinity
      let bestCall = Infinity
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i]!
        const { fit, call } = this.suit(c.l, slot)
        if (call > bestCall) continue
        const score = c.value * fit * (c.out ? stay : 1)
        if (call < bestCall || score > bestScore) [at, bestScore, bestCall] = [i, score, call]
      }
      if (at < 0) continue // short-handed (§6 decisions: never forfeit)
      const best = pool[at]!.l
      pool.splice(at, 1)
      if (side === 'offense') best.offSlot = slot
      else best.defSlot = slot
      unit.push(best)
    }
    return unit
  }

  setField(t: Team, offense: Live[], defense: Live[]) {
    const now = new Set([...offense, ...defense])
    for (const l of t.players) {
      if (l.state === 'field' && !now.has(l)) {
        l.state = 'bench'
        l.removed = true
        l.leftPeriod = this.period
      }
    }
    for (const l of now) l.state = 'field'
    t.offense = offense
    t.defense = defense
  }

  /** Choose units. One-platoon: a single eleven by offensive slots, defending at their other-side assignment. */
  pickUnits(t: Team, initial = false) {
    const n = this.r.playersOnField
    if (this.onePlatoon) {
      const unit = this.pickUnit(t, offensiveSlots(n, this.r.forwardPass), 'offense', initial ? [] : t.offense)
      for (const l of unit) l.defSlot = defensiveSlotOf(l.p)
      this.setField(t, unit, unit)
    } else {
      const off = this.pickUnit(t, offensiveSlots(n, this.r.forwardPass), 'offense', initial ? [] : t.offense)
      const def = this.pickUnit(t, defensiveSlots(n, this.r.forwardPass), 'defense', initial ? [] : t.defense)
      this.setField(t, off, def)
    }
  }

  /** Replace departed players. No re-entry: only a fresh bench player can come in for the vacated slot. */
  fillVacancies(t: Team) {
    const n = this.r.playersOnField
    const refill = (unit: Live[], side: 'offense' | 'defense'): Live[] => {
      const kept = unit.filter((l) => l.state !== 'out')
      const want = side === 'offense' ? offensiveSlots(n, this.r.forwardPass) : defensiveSlots(n, this.r.forwardPass)
      const have = kept.map((l) => (side === 'offense' ? l.offSlot : l.defSlot))
      const missing = [...want]
      for (const h of have) {
        const i = missing.indexOf(h!)
        if (i >= 0) missing.splice(i, 1)
      }
      for (const slot of missing.slice(0, n - kept.length)) {
        const best = this.bestFor(slot, t.players.filter((l) => l.state === 'bench' && this.eligible(l) && !kept.includes(l)), (l) => this.coachValue(l, side) * this.fit(l, slot))
        if (!best) continue
        if (side === 'offense') best.offSlot = slot
        else best.defSlot = slot
        if (this.onePlatoon) best.defSlot = defensiveSlotOf(best.p)
        kept.push(best)
      }
      return kept
    }
    if (this.onePlatoon) {
      const unit = refill(t.offense, 'offense')
      this.setField(t, unit, unit)
    } else this.setField(t, refill(t.offense, 'offense'), refill(t.defense, 'defense'))
    if (t.returner && !this.eligible(t.returner)) t.returner = this.chooseReturner(t)
  }

  /** Routine changes allowed now? Hurry-up prevents routine substitution by both sides (§5). */
  routineSubsAllowed(event: 'snap' | 'possession' | 'period'): boolean {
    switch (this.r.substitution) {
      case 'noReentry': return false
      case 'limitedReentry': return event === 'period'
      case 'restricted': return event !== 'snap'
      case 'unlimited': return event !== 'snap' || !this.hurry
    }
  }

  maybeRoutineSubs(event: 'snap' | 'possession' | 'period') {
    if (!this.routineSubsAllowed(event)) return
    for (const t of this.teams) this.pickUnits(t)
  }

  /** Returner: perceived ball-carrying, avoiding routine risk to stars (§9). */
  chooseReturner(t: Team): Live | null {
    const all = (this.onePlatoon ? t.defense : t.players).filter((l) => this.eligible(l) && l.p.position !== 'QB')
    // Under two platoons a coach's view is of a man's own job, and a lineman who stops the run
    // isn't a runner: backs, receivers and defensive backs return kicks (Jeff, Dec 28).
    const fast = this.onePlatoon ? [] : all.filter((l) => l.p.position === 'RB' || l.p.position === 'WR' || l.p.position === 'DB')
    const pool = fast.length ? fast : all
    if (!pool.length) return null
    const ranked = [...t.players].sort((a, b) => this.coachValue(b, 'offense') - this.coachValue(a, 'offense'))
    const stars = new Set(ranked.slice(0, 3))
    let best: Live | null = null
    let score = -Infinity
    for (const l of pool) {
      const s = (fast.length ? (l.p.perceived.run + l.p.perceived.pass) / 2 : l.p.perceived.run) * this.condition(l) - (stars.has(l) ? 6 : 0) + (l.p.medicalDurability - 50) * 0.05
      if (s > score) { score = s; best = l }
    }
    return best
  }

  /**
   * Kicker for a duty, by the coach's practice view. One-platoon: must already be on the field.
   * Otherwise the K place-kicks and the P punts, as the Roster screen says, whoever else on the
   * roster looked good in practice; anyone may when there is no such specialist (Jeff, Dec 14).
   */
  chooseKicker(t: Team, duty: 'place' | 'punt'): { l: Live; factor: number } | null {
    const all = this.onePlatoon ? t.offense : t.players.filter((l) => this.eligible(l))
    const specialists = this.onePlatoon ? [] : all.filter((l) => l.p.position === (duty === 'place' ? 'K' : 'P'))
    const pool = specialists.length ? specialists : all
    let best: Live | null = null
    let score = -Infinity
    const dutyFactor = (l: Live) => (this.specialistsExist[t.idx] && ((duty === 'punt' && l.p.position === 'K') || (duty === 'place' && l.p.position === 'P')) ? OTHER_DUTY_FACTOR : 1)
    for (const l of pool) {
      const s = l.p.perceivedKicking * dutyFactor(l)
      if (s > score) { score = s; best = l }
    }
    return best ? { l: best, factor: dutyFactor(best) } : null
  }

  // ------------------------------------------------------------------ stats

  st(l: Live, key: StatKey, v: number) {
    this.pending.push({ lp: l, key, v })
  }

  commit() {
    for (const { lp, key, v } of this.pending) this.write(lp, key, v)
    this.pending = []
  }

  discard() {
    this.pending = []
  }

  write(l: Live, key: StatKey, v: number) {
    const line = this.stats.get(l.p.id) ?? {}
    const isLong = key.endsWith('Long')
    line[key] = isLong ? Math.max(line[key] ?? -Infinity, v) : (line[key] ?? 0) + v
    this.stats.set(l.p.id, line)
    if (this.drive) {
      const d = (this.drive.deltas[l.p.id] ??= {})
      d[key] = isLong ? Math.max(d[key] ?? -Infinity, v) : (d[key] ?? 0) + v
    }
  }

  /** Realized execution evidence for every participant (§11): kept even on nullified plays. */
  perfEvidence(l: Live, realized: number, expected: number, contribution: number, weight = 1) {
    this.write(l, 'perfOpp', weight)
    this.write(l, 'perfExec', realized * weight)
    this.write(l, 'perfExp', expected * weight)
    this.write(l, 'perfContrib', contribution * weight)
  }

  // ------------------------------------------------------------------ helpers

  get offenseTeam() { return this.teams[this.poss] }
  get defenseTeam() { return this.teams[(1 - this.poss) as Side] }

  name(l: Live | null | undefined) {
    return l ? l.p.name.split(' ').slice(-1)[0]! : 'unknown'
  }

  spot(ballOn: number) {
    const half = this.L / 2
    if (Math.abs(ballOn - half) < 0.5) return 'midfield'
    return ballOn < half ? `own ${Math.round(ballOn)}` : `opp ${Math.round(this.L - ballOn)}`
  }

  get toGo() {
    return Math.max(1, Math.round(this.target - this.ballOn))
  }

  /** Seconds left in regulation-equivalent terms, for decisions. */
  gameSecondsLeft(): number {
    if (this.ot.periods > 0) return this.clock
    return this.clock + (this.r.periods - this.period) * this.periodSeconds
  }

  halfSecondsLeft(): number {
    if (this.ot.periods > 0) return this.clock
    const breakAfter = this.r.periods === 3 ? this.period : this.period <= this.r.periods / 2 ? this.r.periods / 2 : this.r.periods
    return this.clock + (breakAfter - this.period) * this.periodSeconds
  }

  isFinalStretch() {
    return this.ot.periods > 0 || this.period === this.r.periods
  }

  units(): { off: Live[]; def: Live[] } {
    return { off: this.offenseTeam.offense, def: this.defenseTeam.defense }
  }

  pick<T>(items: T[], weight: (x: T) => number): T | null {
    let total = 0
    for (const x of items) total += Math.max(0, weight(x))
    if (total <= 0) return items.length ? items[Math.floor(this.rng.next() * items.length)]! : null
    let u = this.rng.next() * total
    for (const x of items) {
      u -= Math.max(0, weight(x))
      if (u < 0) return x
    }
    return items[items.length - 1] ?? null
  }

  // ------------------------------------------------------------------ main loop

  run(): GameResult {
    let guard = 0
    while (!this.over && guard++ < 5000) {
      // Conversions are untimed: a touchdown on the last play still gets its try.
      if (this.conversion) {
        this.doConversion()
        continue
      }
      if (this.clock <= 0) {
        this.endPeriod()
        continue
      }
      if (this.restart) this.doRestart()
      else this.scrimmage()
    }
    return this.finish()
  }

  /** Clock and elapsed time for preparation before a snap. Returns false when the period runs out first (§10). */
  prepare(seconds: number): boolean {
    this.elapsed += seconds
    this.rest(seconds)
    if (this.clockRunning) {
      if (this.clock - seconds <= 0) {
        this.offenseTeam.possessionSeconds += this.clock
        this.clock = 0
        return false
      }
      this.clock -= seconds
      this.offenseTeam.possessionSeconds += seconds
    }
    return true
  }

  /** Live play time always runs the game clock. */
  runPlay(seconds: number, team: Side) {
    this.live += seconds
    this.elapsed += seconds
    const used = Math.min(this.clock, seconds)
    this.clock -= used
    this.teams[team].possessionSeconds += used
  }

  stoppage(seconds: number) {
    this.elapsed += seconds
    this.interruption += seconds
    this.rest(seconds)
  }

  endPeriod() {
    this.hurry = false
    const regulationEnd = this.ot.periods === 0 && this.period >= this.r.periods
    const inOt = this.ot.periods > 0
    if (!regulationEnd && !inOt) {
      const half = this.r.periods !== 3 && this.period === this.r.periods / 2
      const extended = this.r.periods === 3
      if (half) {
        this.closeDrive('endOfHalf')
        this.stoppage(this.r.halftimeMinutes * 60)
        for (const t of this.teams) t.timeouts = this.r.timeoutsPerHalf
        // Second half: the other team kicks (opening and second-half teams alternate).
        this.restart = { kind: 'kickoff', team: (1 - this.openingKicker) as Side }
        this.motivate()
      } else if (extended) {
        // Three periods: extended breaks preserve possession, down and distance; timeouts reset.
        this.stoppage(this.r.halftimeMinutes * 60)
        for (const t of this.teams) t.timeouts = this.r.timeoutsPerHalf
        this.motivate()
      } else {
        this.stoppage(PERIOD_BREAK_SECONDS)
      }
      this.period++
      this.clock = this.periodSeconds
      this.clockRunning = false
      this.maybeRoutineSubs('period')
      return
    }
    // End of regulation or an overtime period.
    const [h, a] = [this.teams[0].score, this.teams[1].score]
    if (h !== a) return this.endGame()
    const format = this.r.overtime === 'none' ? (this.input.elimination ? 'suddenDeath' : 'none') : this.r.overtime
    if (format === 'none') return this.endGame()
    if (inOt && !this.input.elimination && (this.ot.fixed || this.ot.sudden || this.ot.equal)) return this.endGame()
    if (this.ot.periods >= 10) {
      this.decidedByLot = true
      return this.endGame()
    }
    this.closeDrive('endOfGame')
    this.ot.periods++
    this.ot.sudden = format === 'suddenDeath' || (inOt && this.input.elimination)
    this.ot.fixed = format === 'fixedPeriod' && !this.ot.sudden
    this.ot.equal = format === 'equalPossession' && !this.ot.sudden
    this.ot.possessions = [0, 0]
    this.period++
    this.periodSeconds = this.r.overtimeMinutes * 60
    this.clock = this.periodSeconds
    this.clockRunning = false
    this.stoppage(PERIOD_BREAK_SECONDS)
    for (const t of this.teams) t.timeouts = Math.min(this.r.timeoutsPerHalf, 2)
    for (const t of this.teams) t.periodPoints.push(0)
    const winner: Side = this.rng.next() < 0.5 ? 0 : 1
    this.restart = { kind: 'kickoff', team: this.r.kickoffFormat === 'rugby' ? winner : ((1 - winner) as Side) }
    this.conversion = null
  }

  endGame() {
    this.closeDrive(this.ot.periods > 0 || this.period >= this.r.periods ? 'endOfGame' : 'endOfHalf')
    this.over = true
  }

  motivate() {
    for (const t of this.teams) t.motivator = MOTIVATOR.max * ((t.input.coach.motivator - 50) / 50)
  }

  // ------------------------------------------------------------------ drives and possession

  openDrive(team: Side, ballOn: number) {
    this.closeDrive(null)
    this.poss = team
    this.ballOn = Math.round(ballOn)
    this.down = 1
    this.target = Math.min(this.L, ballOn + this.r.firstDownDistance)
    this.drive = { team, period: this.period, startClock: this.clock, startBallOn: ballOn, plays: 0, firstPlay: this.plays.length, deltas: {} }
    this.teams[team].drives++
    if (this.ot.periods > 0) this.ot.possessions[team]++
    this.maybeRoutineSubs('possession')
  }

  closeDrive(result: DriveResult | null) {
    const d = this.drive
    if (!d) return
    this.drive = null
    if (result === null) result = 'downs'
    if (d.plays === 0 && result !== 'touchdown' && result !== 'fieldGoal' && result !== 'safety') {
      // A possession with no scrimmage plays (e.g. a period ending first) still counts if it began.
    }
    this.drives.push({
      team: d.team, period: d.period, startClock: d.startClock, endClock: this.clock, endPeriod: this.period, startBallOn: d.startBallOn,
      endBallOn: this.ballOn, plays: d.plays, yards: Math.round(this.ballOn - d.startBallOn), result, scoreAfter: [this.teams[0].score, this.teams[1].score],
      firstPlay: d.firstPlay, lastPlay: Math.max(d.firstPlay, this.plays.length - 1), statDeltas: d.deltas,
    })
    if (d.team === this.poss && this.ballOn >= this.L * 0.6) this.teams[d.team].scoringOpportunities++
    if (this.ot.equal && this.ot.possessions[0] >= 1 && this.ot.possessions[1] >= 1 && this.teams[0].score !== this.teams[1].score) this.over = true
  }

  /** Turnover or kick: the other team takes over at `ballOnForThem`. */
  turnover(result: DriveResult, ballOnForThem: number) {
    this.closeDrive(result)
    const them = (1 - this.poss) as Side
    if (ballOnForThem <= 0) ballOnForThem = this.r.touchbackLocation
    this.openDrive(them, clamp(ballOnForThem, 1, this.L - 1))
    if (this.r.clockStoppage !== 'continuous') this.clockRunning = false
  }

  addScore(team: Side, points: number) {
    const t = this.teams[team]
    t.score += points
    const i = Math.min(this.period - 1, t.periodPoints.length - 1)
    t.periodPoints[i] = (t.periodPoints[i] ?? 0) + points
    this.clockRunning = false
    this.stoppage(SCORE_STOPPAGE_SECONDS)
    if (this.ot.sudden && this.teams[0].score !== this.teams[1].score) this.over = true
  }

  touchdown(team: Side, lateral: number) {
    this.addScore(team, this.r.points.touchdown)
    this.closeDrive(team === this.poss ? 'touchdown' : this.lastTurnoverResult ?? 'fumble')
    this.lastTurnoverResult = null
    this.poss = team
    if (this.over) return
    this.conversion = this.r.points.kickConversion > 0 || this.r.points.playConversion > 0 ? { team, lateral } : null
    this.scheduleKickoffAfterScore(team)
  }

  lastTurnoverResult: DriveResult | null = null

  scheduleKickoffAfterScore(scorer: Side) {
    const scoredOn = (1 - scorer) as Side
    // Rugby style: the scored-on team kicks (and normally keeps the ball). Otherwise the scorer kicks.
    this.restart = { kind: 'kickoff', team: this.r.kickoffFormat === 'rugby' ? scoredOn : scorer }
  }

  safety(conceding: Side) {
    const awarded = (1 - conceding) as Side
    this.addScore(awarded, this.r.points.safety)
    this.closeDrive('safety')
    if (this.over) return
    // Safety restart benefits the awarded team: the conceding team free-kicks from its own touchback spot.
    this.restart = { kind: 'freeKick', team: conceding }
  }

  // ------------------------------------------------------------------ records

  record(type: PlayType, yards: number, text: string, extra: Partial<PlayRecord> = {}): PlayRecord {
    const scrimmage = type === 'rush' || type === 'pass' || type === 'sack' || type === 'kneel' || type === 'punt' || type === 'fieldGoal' || type === 'penalty' || type === 'scrimmageRecovery'
    const rec: PlayRecord = {
      index: this.plays.length, period: this.period, clock: Math.round(this.clock), offense: this.poss, down: scrimmage ? this.down : 0, toGo: scrimmage ? this.toGo : 0,
      ballOn: Math.round(this.ballOn), type, yards: Math.round(yards), text, wp: this.lastWp, scoreAfter: [0, 0], ...extra,
    }
    this.plays.push(rec)
    this.playCounts[type] = (this.playCounts[type] ?? 0) + 1
    if (this.drive && (type === 'rush' || type === 'pass' || type === 'sack' || type === 'kneel' || type === 'punt' || type === 'fieldGoal')) this.drive.plays++
    return rec
  }

  /** After a play is fully applied: scores, win probability and drama bookkeeping. */
  finalizePlay(rec: PlayRecord) {
    this.sampleCondition()
    this.officiatingError(rec)
    rec.scoreAfter = [this.teams[0].score, this.teams[1].score]
    const margin = this.teams[0].score - this.teams[1].score
    const leaderBefore = Math.sign(this.prevMargin)
    const wp = winProbability(this.r, {
      margin, fractionLeft: this.over ? 0 : this.fractionLeft(), strengthEdge: this.strength[0] - this.strength[1],
      possessionValue: this.over || this.restart || this.conversion ? 0 : (this.poss === 0 ? 1 : -1) * this.table.possession(this.ballOn),
    })
    const swing = Math.abs(wp - this.lastWp)
    this.uncertainty += swing
    if (swing >= 0.2 && this.fractionLeft() < 0.25) this.decisive++
    rec.wp = wp
    this.lastWp = wp
    const leaderNow = Math.sign(margin)
    if (leaderNow !== 0 && leaderBefore !== 0 && leaderNow !== leaderBefore) {
      this.leadChanges++
      if (this.fractionLeft() < 0.25) this.lateLeadChanges++
    }
    if (leaderNow !== 0) this.prevMargin = margin
    if (-margin > this.maxDeficit[0]) {
      this.maxDeficit[0] = -margin
      this.maxDeficitAt[0] = { score: [this.teams[0].score, this.teams[1].score], period: this.period }
    }
    if (margin > this.maxDeficit[1]) {
      this.maxDeficit[1] = margin
      this.maxDeficitAt[1] = { score: [this.teams[0].score, this.teams[1].score], period: this.period }
    }
    for (const t of this.teams) t.motivator *= MOTIVATOR.decayPerPlay
  }

  prevMargin = 0

  /**
   * Officiating errors (§7): an optional bad-call annotation that feeds enjoyment; no parallel
   * actual/official outcome. Replay lowers the effective error rate and adds dead time.
   */
  officiatingError(rec: PlayRecord) {
    if (rec.type === 'conversionKick' || rec.type === 'rugbyKickoff') return
    if (this.rng.next() >= this.b.OFFICIATING_ERROR_RATE) return
    if (this.r.replay !== 'none' && this.rng.next() < REPLAY_ERROR_REVIEW_SHARE) {
      this.stoppage(this.b.REPLAY_REVIEW_DURATION)
      if (this.rng.next() < this.b.REPLAY_CORRECTION_RATE) return
    }
    rec.badCall = true
    this.badCalls++
  }
  perfSamples = { late: 0, lateN: 0, all: 0, allN: 0 }

  /** Calibration: average fatigue-and-impairment performance of players on the field. */
  sampleCondition() {
    const on = this.teams.flatMap((t) => t.players.filter((l) => l.state === 'field'))
    if (!on.length) return
    const avg = on.reduce((t, l) => t + this.condition(l), 0) / on.length
    this.perfSamples.all += avg
    this.perfSamples.allN++
    if (this.ot.periods === 0 && this.fractionLeft() < 0.1) {
      this.perfSamples.late += avg
      this.perfSamples.lateN++
    }
  }

  fractionLeft(): number {
    const total = this.r.gameMinutes * 60
    if (this.ot.periods > 0) return Math.max(0.002, this.clock / total)
    return clamp(this.gameSecondsLeft() / total, 0, 1)
  }

  // ------------------------------------------------------------------ restarts

  doRestart() {
    const r = this.restart!
    this.restart = null
    if (r.kind === 'freeKick') return this.freeKick(r.team)
    switch (this.r.kickoffFormat) {
      case 'rugby': return this.rugbyKickoff(r.team)
      case 'none': return this.openDrive((1 - r.team) as Side, this.r.kickoffTouchbackLocation)
      default: return this.kickoff(r.team)
    }
  }

  /** Rugby-style kickoff (§9): kicking team normally keeps possession near midfield; mass-momentum exposure. */
  rugbyKickoff(kicking: Side) {
    const t = this.teams[kicking]
    const o = this.teams[(1 - kicking) as Side]
    this.poss = kicking
    this.ballOn = this.r.kickoffLocation
    this.down = 1
    this.target = this.ballOn + this.r.firstDownDistance
    const rec = this.record('rugbyKickoff', 0, '')
    const participants = [...t.offense, ...o.defense]
    this.participate(participants, 'st')
    const injured = this.exposure(participants, RUGBY_KICKOFF.injuryExposure, rec.index)
    this.runPlay(this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.kick, kicking)
    if (this.rng.next() < RUGBY_KICKOFF.lossChance) {
      const spot = this.L - this.r.kickoffLocation
      rec.text = `${t.input.abbreviation} kicks off; ${o.input.abbreviation} wins the ball at the ${this.spotFor(spot)}`
      rec.turnover = 'kickoff'
      this.openDrive(o.idx, spot)
    } else {
      const gain = Math.round(clamp(this.rng.normal(RUGBY_KICKOFF.gainMean, RUGBY_KICKOFF.gainSd), -3, 15))
      const spot = clamp(this.r.kickoffLocation + gain, 1, this.L - 1)
      rec.yards = gain
      rec.text = `${t.input.abbreviation} kicks off and keeps the ball${gain ? `, ${gain > 0 ? 'gaining' : 'losing'} ${Math.abs(gain)}` : ''}; ball at the ${this.spotFor(spot)}`
      this.openDrive(kicking, spot)
    }
    if (injured.length) rec.injuries = injured
    this.clockRunning = this.r.clockStoppage === 'continuous'
    this.finalizePlay(rec)
  }

  spotFor(ballOn: number) {
    return this.spot(ballOn)
  }

  /** Traditional or protected kickoff, with onside and scrimmage possession recovery when legal. */
  kickoff(kicking: Side) {
    const kt = this.teams[kicking]
    const rt = this.teams[(1 - kicking) as Side]
    this.poss = kicking
    this.ballOn = this.r.kickoffLocation
    const kicker = this.chooseKicker(kt, 'place')
    const trailingLate = kt.score < rt.score && this.isFinalStretch() && this.gameSecondsLeft() < 300
    const recovery = this.r.possessionRecovery
    if (trailingLate && (recovery === 'scrimmage' || recovery === 'both') && !(recovery === 'both' && this.rng.next() < 0.5)) return this.scrimmageRecovery(kicking)
    const rec = this.record('kickoff', 0, '')
    const participants = [...kt.offense, ...rt.defense]
    this.participate(participants, 'st')
    const injured = this.exposure(participants, RETURN_INJURY_FACTOR, rec.index)
    if (injured.length) rec.injuries = injured
    if (trailingLate && (recovery === 'onside' || recovery === 'both') && kicker) {
      const rate = this.r.kickoffFormat === 'protected' ? this.b.POSSESSION_RECOVERY_RATE_PROTECTED : this.b.POSSESSION_RECOVERY_RATE
      const acc = (this.draw(kicker.l, 'kickAccuracy') - this.ref.kickAccuracy) / 100
      const got = this.rng.next() < clamp(rate * (1 + acc), 0.01, 0.6)
      this.st(kicker.l, 'onsideAtt', 1)
      if (got) this.st(kicker.l, 'onsideRec', 1)
      this.commit()
      this.runPlay(this.b.PLAY_DURATION, kicking)
      const spot = this.r.kickoffLocation + 10
      if (got) {
        rec.text = `${kt.input.abbreviation} onside kick recovered by the kicking team at the ${this.spot(spot)}`
        this.openDrive(kicking, spot)
      } else {
        rec.text = `${kt.input.abbreviation} onside kick recovered by ${rt.input.abbreviation} at the ${this.spot(this.L - spot)}`
        this.openDrive(rt.idx, this.L - spot)
      }
      this.clockRunning = false
      return this.finalizePlay(rec)
    }
    const w = this.input.weather
    const power = kicker ? (this.draw(kicker.l, 'kickPower') - this.ref.kickPower) * 0.3 * kicker.factor : -5
    const dist = Math.round(Math.max(10, this.rng.normal(this.b.KICKOFF_DISTANCE + power - (w.indoors ? 0 : w.windMph * 0.1), KICKOFF_SD)))
    const landing = this.r.kickoffLocation + dist
    if (kicker) {
      this.st(kicker.l, 'kickoffs', 1)
      this.st(kicker.l, 'kickoffYds', Math.round(dist))
    }
    let text = `${this.name(kicker?.l)} kicks off ${Math.round(dist)} yards`
    if (landing >= this.L) {
      if (kicker) this.st(kicker.l, 'kickoffTouchbacks', 1)
      this.commit()
      this.runPlay(this.b.PLAY_DURATION, kicking)
      rec.text = `${text}; touchback`
      this.openDrive(rt.idx, this.r.kickoffTouchbackLocation)
      this.clockRunning = false
      return this.finalizePlay(rec)
    }
    if (this.rng.next() < KICKOFF_OUT_OF_BOUNDS) {
      if (kicker) this.st(kicker.l, 'kickoffOob', 1)
      this.commit()
      this.runPlay(this.b.PLAY_DURATION, kicking)
      rec.text = `${text}; out of bounds`
      this.openDrive(rt.idx, Math.min(this.L - 1, this.r.kickoffTouchbackLocation + 15))
      this.clockRunning = false
      return this.finalizePlay(rec)
    }
    const returner = rt.returner ?? this.chooseReturner(rt)
    const start = this.L - landing
    const ret = this.returnPlay(returner, rt.idx, kt.offense, this.b.KICKOFF_RETURN_EFFICIENCY, start, 'kickoffReturn', 'kr')
    text += `; ${this.name(returner)} returns ${ret.yards}`
    this.runPlay(this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.return + ret.yards * PLAY_SECONDS_PER_YARD, kicking)
    this.commit()
    if (ret.fumbleLost) {
      rec.text = `${text}, fumbles; recovered by ${kt.input.abbreviation}`
      rec.turnover = 'fumble'
      rt.giveaways++
      this.openDrive(kicking, clamp(this.L - (start + ret.yards), 1, this.L - 1))
    } else if (start + ret.yards >= this.L) {
      rec.text = `${text} for a touchdown!`
      this.poss = rt.idx
      this.drive = null
      rec.score = { team: rt.idx, points: this.r.points.touchdown, kind: 'touchdown' }
      this.touchdown(rt.idx, this.lateralSpot(true))
    } else {
      rec.text = text
      this.openDrive(rt.idx, clamp(start + ret.yards, 1, this.L - 1))
    }
    this.clockRunning = false
    this.finalizePlay(rec)
  }

  scrimmageRecovery(kicking: Side) {
    this.closeDrive(null)
    this.openDrive(kicking, this.r.touchbackLocation)
    this.target = Math.min(this.L, this.ballOn + SCRIMMAGE_RECOVERY_DISTANCE)
    this.down = this.r.downs
    const before = this.ballOn
    const rec = this.record('scrimmageRecovery', 0, `${this.teams[kicking].input.abbreviation} tries a scrimmage play to keep the ball`)
    this.rushPlay(rec)
    if (this.poss === kicking && this.ballOn - before < SCRIMMAGE_RECOVERY_DISTANCE && !this.restart && !this.conversion) {
      rec.text += '; short'
      this.turnover('downs', this.L - this.ballOn)
    }
  }

  /** Free kick after a safety (punt mechanics, no rush). */
  freeKick(kicking: Side) {
    this.poss = kicking
    this.ballOn = this.r.touchbackLocation
    this.down = 1
    this.target = this.ballOn + this.r.firstDownDistance
    this.drive = null
    this.openDrive(kicking, this.ballOn)
    this.puntPlay(true)
  }

  // ------------------------------------------------------------------ scrimmage

  scrimmage() {
    this.maybeRoutineSubs('snap')
    this.fillVacancies(this.offenseTeam)
    this.fillVacancies(this.defenseTeam)
    this.considerTimeouts()
    const call = this.decide()
    this.hurry = this.wantsHurry()
    if (!this.prepare(this.prepSeconds(call))) return
    if (this.preSnapFoul(call)) return
    switch (call) {
      case 'run': return this.rushPlay(this.record('rush', 0, ''))
      case 'pass': return this.passPlay(this.record('pass', 0, ''))
      case 'punt': return this.puntPlay(false)
      case 'fieldGoal': return this.fieldGoal()
      case 'kneel': return this.kneel()
    }
  }

  /**
   * Seconds from the end of the last play until the play clock expires (null without one). A
   * ready-for-play clock (short, old style) starts only after the ball is spotted.
   */
  playClockWindow(): number | null {
    if (this.r.playClock === null) return null
    return this.r.playClock + (this.r.playClock < PLAY_CLOCK_START.endOfPlayMin ? PLAY_CLOCK_START.readySeconds : 0)
  }

  prepSeconds(call: Call): number {
    const window = this.playClockWindow()
    const cap = window ?? this.b.BETWEEN_PLAY_DURATION * TEMPO.unrestrictedBurnFactor
    let s = window !== null ? Math.min(this.b.BETWEEN_PLAY_DURATION, window - SNAP_MARGIN) : this.b.BETWEEN_PLAY_DURATION
    if (this.hurry) s = Math.max(TEMPO.hurryUpMinSeconds, s * TEMPO.hurryUp)
    else if (this.wantsBurn() || call === 'kneel') s = cap * TEMPO.burn
    return Math.min(s, cap)
  }

  leadOf(team: Side) {
    return this.teams[team].score - this.teams[(1 - team) as Side].score
  }

  wantsHurry(): boolean {
    const lead = this.leadOf(this.poss)
    if (this.isFinalStretch() && lead < 0 && this.gameSecondsLeft() < 240) return true
    return this.halfSecondsLeft() < 60 && this.ballOn > this.L * 0.4 && this.clockRunning && lead <= 0
  }

  wantsBurn(): boolean {
    return this.leadOf(this.poss) > 0 && this.period > this.r.periods / 2 && this.gameSecondsLeft() < 480
  }

  considerTimeouts() {
    if (!this.clockRunning) return
    const o = this.offenseTeam
    const d = this.defenseTeam
    const late = this.halfSecondsLeft() < 120
    let caller: Team | null = null
    if (late && o.timeouts > 0 && this.leadOf(o.idx) <= 0) caller = o
    else if (this.isFinalStretch() && this.gameSecondsLeft() < 150 && d.timeouts > 0 && this.leadOf(d.idx) < 0) caller = d
    if (!caller) return
    caller.timeouts--
    this.clockRunning = false
    this.stoppage(TIMEOUT_SECONDS)
  }

  /** Play call (§4): kick decisions by expected points, then run/pass emphasis. */
  decide(): Call {
    const o = this.offenseTeam
    const lastDown = this.down >= this.r.downs
    const lead = this.leadOf(o.idx)
    // Kneel when safe and the clock can be run out.
    const downsLeft = this.r.downs - this.down + 1
    if (lead > 0 && this.isFinalStretch() && this.clockRunning && this.ballOn > 5) {
      const cap = this.playClockWindow() ?? this.b.BETWEEN_PLAY_DURATION * TEMPO.unrestrictedBurnFactor
      if (this.gameSecondsLeft() <= downsLeft * (cap * TEMPO.burn + this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.kneel)) return 'kneel'
    }
    const fg = this.fieldGoalValue()
    // End-period and winning-kick exceptions: kick on any down.
    const lastPlay = this.halfSecondsLeft() <= this.b.BETWEEN_PLAY_DURATION + this.b.PLAY_DURATION * 2
    if (fg && lastPlay && fg.p > 0.12 && (!this.isFinalStretch() || (lead <= 0 && -lead <= fg.points))) return 'fieldGoal'
    if (lastDown || this.earlyKicks) {
      // Values from the rule environment's value table (valueTable.ts); the kick uses his own kicker and today's weather.
      const opt = this.table.options(this.ballOn, this.down, this.toGo)
      const go = opt.go
      const punt = opt.punt ?? -Infinity
      const kick = fg ? fg.value : -Infinity
      const urgency = this.isFinalStretch() && lead < 0 ? clamp((300 - this.gameSecondsLeft()) / 300, 0, 1) * this.r.points.touchdown : 0
      // The head coach's own call: a better tactician strays less from the rule-derived values (GM & Coaching §5.3).
      const noise = () => this.rng.normal(0, DECISION_NOISE * decisionNoiseFactor(o.input.coach.gameManagement))
      // The table already prices the rest of the series; a small edge guards against model error on early downs.
      const early = lastDown ? 0 : this.r.points.touchdown * 0.1
      // Loss aversion: the shortfall of a failed try against the safe choice weighs extra (not when chasing the game late).
      const lossAversion = LAST_DOWN_LOSS_AVERSION - 1
      const shortfall = (f: { p: number; value: number } | null) => (f ? f.p * Math.max(0, Math.max(punt, kick) - f.value) : 0)
      const run = opt.run - (lastDown && urgency === 0 ? lossAversion * shortfall(opt.runFail) : 0)
      const pass = opt.pass === null ? null : opt.pass - (lastDown && urgency === 0 ? lossAversion * shortfall(opt.passFail) : 0)
      // A missed field goal is the same kind of loss against punting (not when points are needed late).
      const kickFelt = fg && punt > -Infinity && urgency === 0 ? kick - lossAversion * (1 - fg.p) * Math.max(0, punt - fg.miss) : kick
      const goFelt = lastDown ? Math.max(run, pass ?? -Infinity) : go
      const options: [Call | 'go', number][] = [
        ['go', goFelt + urgency + noise()],
        ['punt', punt - early - urgency + noise()],
        ['fieldGoal', kickFelt - early - (lead < -(fg?.points ?? 0) ? urgency : 0) + noise()],
      ]
      options.sort((a, b) => b[1] - a[1])
      const best = options[0]![0]
      if (best !== 'go') return best
      // Going for it on the last down: the play the table rates higher (passing when it's legal).
      if (lastDown && pass !== null && !this.isFinalStretch()) return pass + noise() > run + noise() ? 'pass' : 'run'
    }
    return this.runOrPass()
  }

  runOrPass(): Call {
    if (!this.r.forwardPass) return 'run'
    const o = this.offenseTeam
    let share = basePassShare(this.r, this.down, this.toGo) + (this.passWeights[o.idx] - 0.5) * COACH_PASS_EFFECT.call + o.adapt.passShift
    const lead = this.leadOf(o.idx)
    if (this.isFinalStretch() && lead < 0) share += 0.2 * (1 - this.fractionLeft())
    if (this.isFinalStretch() && lead > 0) share -= 0.15
    return this.rng.next() < clamp(share, 0.02, 0.9) ? 'pass' : 'run'
  }

  /** Coach's estimate of converting from here (perceived, neutral distribution). */
  conversionChance(toGo: number, plays: number, nearGoal = false): number {
    // Near the goal line the defense has less field to cover: the coach expects shorter gains.
    const avg = this.b.RUSH_AVG_GAIN * (nearGoal ? 0.6 : 1)
    const sd = Math.max(2, avg * 1.6) * this.b.RUSH_GAIN_VARIABILITY
    const mean = avg * plays
    const z = (toGo - 0.5 - mean) / (sd * Math.sqrt(plays))
    return clamp(1 - 0.5 * (1 + erf(z / Math.SQRT2)), 0.02, 0.98)
  }

  fieldGoalValue(): { p: number; value: number; points: number; miss: number } | null {
    const kicker = this.chooseKicker(this.offenseTeam, 'place')
    if (!kicker) return null
    const straight = this.L - this.ballOn + KICK_SETBACK + (this.r.goalpostAtEndLine ? this.r.endZoneDepth : 0)
    if (straight > this.b.FIELD_GOAL_DISTANCE_EFFECT * 2.4) return null
    const view = kicker.l.p.perceivedKicking * kicker.factor
    // Averaged over where the ball can sit across the hash marks; the actual spot is drawn at the kick.
    const half = (this.r.fieldWidth / 2) * this.r.hashMarkWidth
    let p = 0
    let short = 0
    let shortCarry = 0
    for (const f of [0, 0.5, 1]) {
      const g = kickGeometry(straight, half * f, this.r.goalpostWidthFeet)
      const k = kickChances(this.b, g.path, g.width, { power: view, accuracy: view }, { power: this.ref.kickPower, accuracy: this.ref.kickAccuracy }, this.input.weather)
      p += (k.aim * k.carry) / 3
      short += (1 - k.carry) / 3
      shortCarry += k.shortCarry / 3
    }
    p *= 1 - this.b.KICK_BLOCK_RATE
    short *= 1 - this.b.KICK_BLOCK_RATE
    const points = this.r.points.fieldGoal + (this.r.fieldGoalBonusDistance !== null && straight >= this.r.fieldGoalBonusDistance ? 1 : 0)
    // A miss averages short kicks (placed by the rule; under Touchback they're fielded) and wide ones.
    const spot = (s: number) => -0.95 * this.table.possession(s)
    const los = this.L - this.ballOn
    const wideMiss = spot(missedFieldGoalSpot(this.r, los))
    const shortMiss = spot(missedFieldGoalSpot(this.r, los, { carry: shortCarry, returnYards: this.b.PUNT_RETURN_EFFICIENCY * 0.6 }))
    const miss = p < 1 ? (short * shortMiss + (1 - p - short) * wideMiss) / (1 - p) : wideMiss
    return { p, points, miss, value: p * (points + this.table.restart) + (1 - p) * miss }
  }

  // ------------------------------------------------------------------ fouls (§7)

  get crowd() {
    const occ = this.input.capacity > 0 ? clamp(this.input.attendance / this.input.capacity, 0, 1) : 0
    return this.input.neutralSite ? 0 : occ * (this.input.homeShare * 2 - 1)
  }

  teamDiscipline(unit: Live[]): number {
    if (!unit.length) return this.ref.discipline
    return unit.reduce((t, l) => t + l.p.attributes.discipline, 0) / unit.length
  }

  foulChance(team: Team, unit: Live[], base: number, procedural: boolean): number {
    const coach = (team.idx === this.poss ? team.input.coach.disciplinarian.offense : team.input.coach.disciplinarian.defense) / 100
    const coachMult = DISCIPLINARIAN_RANGE[0] + (DISCIPLINARIAN_RANGE[1] - DISCIPLINARIAN_RANGE[0]) * coach
    const disc = 2 ** ((this.ref.discipline - this.teamDiscipline(unit)) / DISCIPLINE_HALVING)
    const tired = Math.max(0.5, 1 + (PENALTY_FATIGUE.slope * (unit.reduce((t, l) => t + this.fatigueOf(l), 0) / Math.max(1, unit.length) - PENALTY_FATIGUE.typical)) / 100)
    const visitor = team.idx === 1 && procedural ? 1 + CROWD.visitorProcedural * Math.max(0, this.crowd) : 1
    const lean = 1 + (team.idx === 1 ? 1 : -1) * CROWD.subjectiveLean * this.crowd
    return base * coachMult * disc * tired * visitor * this.b.OFFICIATING_DETECTION_RATE * lean
  }

  penaltyYards(category: 'procedural' | 'competitive' | 'safety'): { yards: number; forfeit: boolean; eject: boolean } {
    const band = this.r.penaltySeverity <= 3 ? PENALTY_TABLE.low : this.r.penaltySeverity <= 6 ? PENALTY_TABLE.mid : PENALTY_TABLE.high
    const safety = category === 'safety'
    return { yards: band[category], forfeit: safety && this.rng.next() < band.forfeit * 3, eject: safety && this.rng.next() < band.eject * 3 }
  }

  culprit(unit: Live[]): Live | null {
    return this.pick(unit, (l) => 110 - l.p.attributes.discipline)
  }

  chargePenalty(team: Team, l: Live | null, yards: number) {
    team.penalties++
    team.penaltyYds += yards
    this.calledPenalties++
    if (l) {
      this.write(l, 'penalties', 1)
      this.write(l, 'penaltyYds', yards)
      this.write(l, 'perfContrib', -1)
    }
  }

  /** Pre-snap procedural fouls: no play (§7). */
  preSnapFoul(call: Call): boolean {
    const { off, def } = this.units()
    const kick = call === 'punt' || call === 'fieldGoal'
    const oBase = (kick ? this.b.SPECIAL_TEAMS_INFRACTION_RATE : this.b.OFFENSIVE_INFRACTION_RATE) * INFRACTION_SHARES.procedural * PRE_SNAP_SHARE
    const dBase = (kick ? this.b.SPECIAL_TEAMS_INFRACTION_RATE : this.b.DEFENSIVE_INFRACTION_RATE) * INFRACTION_SHARES.procedural * PRE_SNAP_SHARE
    const oFoul = this.rng.next() < this.foulChance(this.offenseTeam, off, oBase, true)
    const dFoul = !oFoul && this.rng.next() < this.foulChance(this.defenseTeam, def, dBase, true)
    if (!oFoul && !dFoul) return false
    const team = oFoul ? this.offenseTeam : this.defenseTeam
    const culprit = this.rng.next() < 0.2 ? null : this.culprit(oFoul ? off : def)
    const { yards } = this.penaltyYards('procedural')
    const before = this.ballOn
    if (oFoul) this.ballOn = Math.max(1, this.ballOn - Math.min(yards, Math.floor(this.ballOn / 2)))
    else this.ballOn = Math.min(this.L - 1, this.ballOn + Math.min(yards, Math.floor((this.L - this.ballOn) / 2)))
    const moved = Math.abs(this.ballOn - before)
    this.chargePenalty(team, culprit, moved)
    const rec = this.record('penalty', oFoul ? -moved : moved, `${oFoul ? 'False start' : 'Offside'}, ${team.input.abbreviation}${culprit ? ` (${this.name(culprit)})` : ''}, ${moved} yards`, {
      penalty: { team: team.idx, yards: moved, accepted: true, category: 'procedural', nullified: false, playerId: culprit?.p.id },
    })
    if (!oFoul && this.ballOn >= this.target) this.firstDown(null, 'penalty')
    this.stoppage(this.b.PENALTY_ADMINISTRATION_DURATION)
    if (this.r.clockStoppage !== 'continuous') this.clockRunning = false
    this.finalizePlay(rec)
    return true
  }

  /** Live-ball fouls during a scrimmage play; returns what the officials called. */
  liveFouls(off: Live[], def: Live[]): { team: Team; culprit: Live | null; category: 'competitive' | 'safety'; yards: number; forfeit: boolean; eject: boolean } | null {
    const pick = (team: Team, unit: Live[], base: number) => {
      const liveShare = INFRACTION_SHARES.competitive + INFRACTION_SHARES.safety + INFRACTION_SHARES.procedural * (1 - PRE_SNAP_SHARE)
      if (this.rng.next() >= this.foulChance(team, unit, base * liveShare, false)) return null
      const category: 'competitive' | 'safety' = this.rng.next() < INFRACTION_SHARES.safety / liveShare ? 'safety' : 'competitive'
      return { team, culprit: this.culprit(unit), category, ...this.penaltyYards(category) }
    }
    const o = pick(this.offenseTeam, off, this.b.OFFENSIVE_INFRACTION_RATE)
    const d = pick(this.defenseTeam, def, this.b.DEFENSIVE_INFRACTION_RATE)
    if (o && d) return null // offsetting: replay the down; treated as no call for simplicity
    return o ?? d
  }

  // ------------------------------------------------------------------ participation, fatigue, injuries (§5, §6)

  participate(players: Live[], kind: 'off' | 'def' | 'st', sideOf?: (l: Live) => 'off' | 'def') {
    for (const l of players) {
      l.snaps++
      const k = kind === 'st' ? 'st' : (sideOf?.(l) ?? kind)
      this.write(l, k === 'off' ? 'snapsOff' : k === 'def' ? 'snapsDef' : 'snapsSt', 1)
      const slot = kind === 'st' ? (l.offSlot ?? l.defSlot) : k === 'off' ? l.offSlot : l.defSlot
      this.tire(l, roleOf(slot), kind === 'st' ? 0.8 : 1)
    }
  }

  /** Safer rules and equipment make catastrophic outcomes rarer, and less often fatal. */
  get catastrophicSafety(): number {
    const C = CATASTROPHIC_SAFETY
    return 2 ** (-Math.max(0, this.r.contactSafety - 1) / C.contactSafetyHalving) * C.perEquipmentLevel ** Math.max(0, this.r.protectiveEquipment - 1)
  }
  get deathSafety(): number {
    return CATASTROPHIC_SAFETY.deathPerEquipmentLevel ** Math.max(0, this.r.protectiveEquipment - 1)
  }

  /** Exposure-based injuries for every participant of a play; returns injured player ids. */
  exposure(players: Live[], factor: number, playIndex: number, passer: Live | null = null): string[] {
    const out: string[] = []
    const mass = this.adj.massInjury / INJURY_EXPOSURE_NORMALIZER
    for (const l of players) {
      if (l.state === 'out') continue
      const role = roleOf(l.defSlot && this.defenseTeam === this.teams[l.t] ? l.defSlot : l.offSlot)
      const dur = l.p.attributes.durability - l.imp * 30
      const exposure = INJURY_ROLE_FACTOR[role] * 2 ** ((60 - dur) / DURABILITY_DOUBLING) * fatigueInjuryFactor(this.fatigueOf(l)) * factor * mass * (l.imp > 0 ? 1.5 : 1) * (l === passer ? this.adj.qbInjury : 1)
      const pCat = CATASTROPHIC_PER_PLAYER_SNAP * this.catastrophicSafety * exposure
      if (this.rng.next() < pCat) {
        this.injure(l, 'major', playIndex, this.rng.next() < CATASTROPHIC_DEATH_SHARE * this.deathSafety ? 'death' : 'disability')
        out.push(l.p.id)
        continue
      }
      if (this.rng.next() < (this.b.GAME_INJURY_RATE / 1000) * exposure * (this.input.surface === 'turf' ? TURF.injury : 1)) {
        const sev = this.severity()
        this.injure(l, sev, playIndex, null)
        out.push(l.p.id)
      }
    }
    if (out.length) {
      this.clockRunning = false
      this.stoppage(INJURY_STOPPAGE_SECONDS)
    }
    return out
  }

  severity(): Severity {
    const [a, b, c] = this.b.INJURY_SEVERITY
    const u = this.rng.next()
    return u < a ? 'minor' : u < a + b ? 'moderate' : u < a + b + c ? 'serious' : 'major'
  }

  retirementRisk(l: Live, severity: Severity): number {
    return injuryRetirementRisk({ age: l.p.age, declineAge: l.p.declineAge, durability: l.p.attributes.durability }, severity, this.b, this.input.careerAttractiveness)
  }

  injure(l: Live, severity: Severity, playIndex: number, catastrophic: 'death' | 'disability' | null) {
    const [lo, hi] = SEVERITY_DAYS[severity]
    const mult = severity === 'minor' ? 1 : this.b.INJURY_RECOVERY_DURATION
    const days = catastrophic ? 365 : Math.round((lo + this.rng.next() * (hi - lo)) * mult)
    const retirementRisk = catastrophic ? 0 : this.retirementRisk(l, severity)
    const careerEnding = catastrophic !== null || (retirementRisk > 0 && this.rng.next() < retirementRisk)
    // Minor injuries: miss nothing, continue impaired or leave; moderate and worse end the game (§6).
    let continued = false
    if (severity === 'minor' && !catastrophic && this.rng.next() >= MINOR_LEAVES) {
      const imp = IMPAIRMENT.minor[0] + this.rng.next() * (IMPAIRMENT.minor[1] - IMPAIRMENT.minor[0])
      const t = this.teams[l.t]
      const replacement = t.players.some((x) => x.state === 'bench' && this.eligible(x) && this.coachValue(x, 'offense') > this.coachValue(l, 'offense') * (1 - imp))
      if (!replacement || this.r.substitution === 'noReentry') {
        l.imp = Math.max(l.imp, imp)
        continued = true
      }
    }
    if (!continued) {
      l.state = 'out'
      l.injured = true
    }
    const physical = severity === 'serious' ? INJURY_DAMAGE.physical.serious : severity === 'major' ? INJURY_DAMAGE.physical.major : [0, 0]
    this.injuries.push({
      playerId: l.p.id, teamId: this.teams[l.t].input.id, severity, days, careerEnding, retirementRisk: Math.round(retirementRisk * 1000) / 1000, catastrophic, continued,
      durabilityLoss: INJURY_DAMAGE.durability[severity], physicalLoss: Math.round(physical[0]! + this.rng.next() * (physical[1]! - physical[0]!)), playIndex,
    })
    if (catastrophic) {
      this.events.push({ kind: 'catastrophicInjury', teamId: this.teams[l.t].input.id, playerId: l.p.id, detail: catastrophic === 'death' ? `${l.p.name} died after an injury on the field` : `${l.p.name} suffered a catastrophic, permanently disabling injury` })
    }
  }

  // ------------------------------------------------------------------ rushing (§3)

  blockWeights(team: Team, unit: Live[], carrier: Live | null): { l: Live; w: number }[] {
    const main = unit.filter((l) => l !== carrier && (l.offSlot === 'OL' || l.offSlot === 'TE')).sort((a, b) => b.p.perceived.run - a.p.perceived.run)
    const support = unit.filter((l) => l !== carrier && !main.includes(l))
    const out: { l: Live; w: number }[] = []
    let w = 1
    for (const l of main) { out.push({ l, w }); w *= RUN_BLOCK_RANK_DECAY }
    const mainTotal = out.reduce((t, x) => t + x.w, 0)
    for (const l of support) out.push({ l, w: (SUPPORT_BLOCK_SHARE * mainTotal) / Math.max(1, main.length) / 2 })
    void team
    const total = out.reduce((t, x) => t + x.w, 0) || 1
    return out.map((x) => ({ l: x.l, w: x.w / total }))
  }

  lineWeights(unit: Live[]): { l: Live; w: number }[] {
    const out = unit.map((l) => ({ l, w: l.defSlot === 'DL' || l.defSlot === 'EDGE' ? 1 : l.defSlot === 'LB' ? 0.5 : 0.15 }))
    const total = out.reduce((t, x) => t + x.w, 0) || 1
    return out.map((x) => ({ l: x.l, w: x.w / total }))
  }

  /** Tackling weights by gain zone: line on short gains, linebackers in the middle, backs on long ones. */
  tackleWeights(unit: Live[], yards: number): { l: Live; w: number }[] {
    const zone = yards <= 2 ? { DL: 3, EDGE: 3, LB: 2, DB: 0.5 } : yards < 10 ? { DL: 1, EDGE: 1.5, LB: 3, DB: 1.5 } : { DL: 0.3, EDGE: 0.6, LB: 1, DB: 3 }
    const out = unit.map((l) => ({ l, w: zone[(l.defSlot ?? 'LB') as 'DL' | 'EDGE' | 'LB' | 'DB'] ?? 1 }))
    const total = out.reduce((t, x) => t + x.w, 0) || 1
    return out.map((x) => ({ l: x.l, w: x.w / total }))
  }

  emphasis(play: 'run' | 'pass'): number {
    // Defense chooses independently without knowing the call (§4).
    // The defense reads the offense's tendency: the neutral split for the down and distance, plus its passing priority.
    const passThreat = this.r.forwardPass ? clamp(basePassShare(this.r, this.down, this.toGo) + (this.passWeights[this.poss] - 0.5) * COACH_PASS_EFFECT.read, 0.05, 0.85) : 0
    // The defensive coaches' own lean colors the read (Jeff, Dec 13): right against the offenses that match it, wrong against the rest.
    const lean = this.r.forwardPass ? ((this.defenseTeam.input.coach.defendPassTendency - 50) / 50) * DEFENSIVE_LEAN : 0
    const defendsPass = this.rng.next() < clamp(passThreat + lean, 0, 1)
    // Zero on average: a right guess strengthens the defense and a wrong one weakens it, in
    // proportion to how often each happens (with no passing threat, runs are never a surprise).
    const right = play === 'pass' ? passThreat : 1 - passThreat
    return defendsPass === (play === 'pass') ? DEFENSIVE_EMPHASIS * (1 - right) : -DEFENSIVE_EMPHASIS * right
  }

  chooseCarrier(unit: Live[]): Live {
    const pick = this.pick(unit, (l) => {
      const base = l.offSlot === 'RB' ? 1 : l.offSlot === 'QB' ? 0.12 : l.offSlot === 'TE' || l.offSlot === 'WR' ? 0.05 : 0
      return base * l.p.perceived.run * this.condition(l)
    })
    return pick ?? unit[0]!
  }

  rushPlay(rec: PlayRecord, conversion = false) {
    const o = this.offenseTeam
    const { off, def } = this.units()
    const carrier = this.chooseCarrier(off)
    rec.type = conversion ? 'conversionPlay' : rec.type === 'scrimmageRecovery' ? 'scrimmageRecovery' : 'rush'
    this.participate(off, 'off')
    this.participate(def, 'def')
    // Opportunity: blocking versus disruption.
    const blockers = this.blockWeights(o, off, carrier)
    const line = this.lineWeights(def)
    const bDraws = blockers.map((x) => ({ ...x, v: this.draw(x.l, 'runBlock'), e: this.expected(x.l, 'runBlock') }))
    const dDraws = line.map((x) => ({ ...x, v: this.draw(x.l, 'runDisrupt'), e: this.expected(x.l, 'runDisrupt') }))
    const blockSum = bDraws.reduce((t, x) => t + x.v * x.w, 0)
    const disruptSum = dDraws.reduce((t, x) => t + x.v * x.w, 0) * (1 + this.emphasis('run'))
    const b = Math.tanh((blockSum - disruptSum - this.center.run * this.groupPerf([...off, ...def])) / STAGE_SCALE)
    // Realized gain: runner versus containment.
    const carryDraw = this.draw(carrier, 'carry')
    const tacklers0 = this.tackleWeights(def, 3)
    const tDraws = tacklers0.map((x) => ({ ...x, v: this.draw(x.l, 'tackle'), e: this.expected(x.l, 'tackle') }))
    const tackleSum = tDraws.reduce((t, x) => t + x.v * x.w, 0)
    const rr = Math.tanh((carryDraw - tackleSum - this.center.runner * this.groupPerf([carrier, ...def])) / STAGE_SCALE)
    const raw = rawRush(this.rng, b, rr, this.toGo, this.b.RUSH_SHORT_YARDAGE_EFFICIENCY)
    const avg = this.b.RUSH_AVG_GAIN
    let yards = Math.round(avg + (raw * this.rushScale - avg) * this.b.RUSH_GAIN_VARIABILITY)
    if (conversion) yards = Math.round(yards * CONVERSION_DEFENSE.rushYards)
    yards = Math.min(yards, this.L - this.ballOn)
    // Ball security: same realized draw (carry noise) applied to security.
    const secDraw = carrier.cap.security + (carryDraw - carrier.cap.carry * this.perf(carrier))
    const fumble = this.fumbleCheck(carrier, secDraw, FUMBLE_CONTEXT.rush, FUMBLE_RETAIN.rush, yards, def)
    const tackler = yards >= this.L - this.ballOn ? null : this.pick(this.tackleWeights(def, yards), (x) => x.w)?.l ?? null
    // Evidence: blockers own the opportunity, the runner the realized part; defenders the reverse (§11).
    const delta = (yards - avg) / 3
    for (const x of bDraws) {
      this.perfEvidence(x.l, x.v, x.e, delta * 0.6 * x.w * blockers.length, 1)
      this.st(x.l, 'blockOpps', 1)
      this.st(x.l, 'blockExec', Math.round(x.v))
      this.st(x.l, 'blockContrib', Math.round(delta * 0.6 * x.w * 100) / 100)
    }
    this.perfEvidence(carrier, carryDraw, this.expected(carrier, 'carry'), delta * 0.4, 1)
    for (const x of dDraws) this.perfEvidence(x.l, x.v, x.e, -delta * 0.6 * x.w * line.length, 1)
    for (const x of tDraws) this.perfEvidence(x.l, x.v, x.e, -delta * 0.4 * x.w * def.length, 0.5)
    this.physicality += this.r.blockingFreedom / 10
    const injured = this.exposure([...off, ...def], 1, rec.index)
    if (injured.length) rec.injuries = injured
    this.resolveScrimmage(rec, { yards, carrier, fumble, outOfBounds: this.rng.next() < OUT_OF_BOUNDS.rush, tackler, contrib: delta }, 'rush', conversion)
  }

  fumbleCheck(carrier: Live, secDraw: number, context: number, retain: number, yards: number, defenders: Live[]): FumbleOutcome | null {
    const w = this.input.weather
    const wet = w.indoors || w.precipitation === 'none' ? 1 : this.onSurface(WEATHER_EFFECTS.fumble[w.precipitation])
    const tired = Math.max(0.5, 1 + (FUMBLE_FATIGUE.slope * (this.fatigueOf(carrier) - FUMBLE_FATIGUE.typical)) / 100)
    const rate = this.b.FUMBLE_RATE * context * 2 ** ((this.ref.security - secDraw) / SECURITY_HALVING) * wet * tired
    if (this.rng.next() >= rate) return null
    const spot = Math.round(yards > 0 ? this.rng.next() * yards : yards)
    const lost = this.rng.next() >= retain
    const forcer = this.rng.next() < 0.6 ? this.pick(defenders, (l) => l.cap.tackle) : null
    const recoverer = lost ? this.pick(defenders, () => 1) : carrier
    const returnYards = lost && this.rng.next() < RETURN_OPPORTUNITY.fumble ? Math.round(-Math.log(1 - this.rng.next()) * TURNOVER_RETURN_MEAN.fumble) : 0
    return { spot, lost, recoverer, forcer, returnYards }
  }

  /** An accepted live-ball foul: the play's result and stats are wiped and the penalty enforced from the spot. */
  nullifyPlay(rec: PlayRecord, foul: NonNullable<ReturnType<Game['liveFouls']>>, startBall: number) {
    const o = this.offenseTeam
    const offensive = foul.team === o
    const pen = Math.min(foul.yards, offensive ? Math.floor(startBall / 2) : Math.floor((this.L - startBall) / 2))
    this.discard()
    this.chargePenalty(foul.team, foul.culprit, pen)
    if (foul.eject && foul.culprit) foul.culprit.state = 'out'
    this.stoppage(this.b.PENALTY_ADMINISTRATION_DURATION)
    const label = foul.category === 'safety' ? (foul.eject ? 'Slugging (ejected)' : 'Unnecessary roughness') : offensive ? 'Holding' : 'Interference'
    rec.type = 'penalty'
    rec.yards = offensive ? -pen : pen
    rec.turnover = undefined
    rec.penalty = { team: foul.team.idx, yards: pen, accepted: true, category: foul.category, nullified: true, playerId: foul.culprit?.p.id }
    rec.text = `${label}, ${foul.team.input.abbreviation}${foul.culprit ? ` (${this.name(foul.culprit)})` : ''}, ${pen} yards; play nullified`
    this.ballOn = startBall
    if (offensive && foul.forfeit) {
      rec.text += '; ball forfeited'
      rec.turnover = 'downs'
      o.giveaways++
      this.turnover('downs', this.L - Math.max(1, startBall - pen))
    } else if (offensive) {
      this.ballOn = Math.max(1, startBall - pen)
    } else {
      this.ballOn = Math.min(this.L - 1, startBall + pen)
      if (this.ballOn >= this.target) this.firstDown(null, 'penalty')
    }
    if (this.r.clockStoppage !== 'continuous') this.clockRunning = false
    return this.finalizePlay(rec)
  }

  /** Shared resolution for rushes and completions: fouls, fumbles, scores, downs, clock. */
  resolveScrimmage(rec: PlayRecord, out: RushOutcome, kind: 'rush' | 'catch', conversion: boolean, passer?: Live) {
    const o = this.offenseTeam
    const d = this.defenseTeam
    const { off, def } = this.units()
    const startBall = this.ballOn
    const carrier = out.carrier
    let yards = out.yards
    const live = this.b.PLAY_DURATION * (kind === 'rush' ? PLAY_DURATION_BY_TYPE.rush : PLAY_DURATION_BY_TYPE.pass) + PLAY_SECONDS_PER_YARD * Math.max(0, Math.abs(yards) - 3)
    this.runPlay(live, this.poss)
    const foul = conversion ? null : this.liveFouls(off, def)
    // Coach takes the better of play and penalty.
    if (foul) {
      const offensive = foul.team === o
      const half = offensive ? Math.floor(startBall / 2) : Math.floor((this.L - startBall) / 2)
      const pen = Math.min(foul.yards, half)
      const playGood = yards + (startBall + yards >= this.target ? 4 : 0) - (out.fumble?.lost ? 40 : 0) + (startBall + yards >= this.L ? 100 : 0)
      const penGood = offensive ? -pen : pen + (startBall + pen >= this.target ? 4 : 0) + 2
      const accept = offensive ? foul.forfeit || penGood < playGood : penGood > playGood || foul.forfeit
      if (accept) return this.nullifyPlay(rec, foul, startBall)
      rec.penalty = { team: foul.team.idx, yards: pen, accepted: false, category: foul.category, nullified: false, playerId: foul.culprit?.p.id }
    }
    const verb = kind === 'rush' ? 'runs' : 'gains'
    const who = this.name(carrier)
    // Fumble: resolve location, recovery and return; no bounce physics (§8).
    if (out.fumble) {
      const f = out.fumble
      yards = f.spot
      this.st(carrier, 'fumbles', 1)
      if (f.forcer) this.st(f.forcer, 'forcedFumbles', 1)
      const at = startBall + f.spot
      if (f.lost) {
        this.st(carrier, 'fumblesLost', 1)
        if (f.recoverer) {
          this.st(f.recoverer, 'fumbleRec', 1)
          this.st(f.recoverer, 'fumbleRecYds', f.returnYards)
        }
        this.recordGain(carrier, kind, f.spot, startBall, conversion, passer)
        this.commit()
        this.write(carrier, 'perfContrib', -2)
        if (f.forcer) this.write(f.forcer, 'perfContrib', 1)
        if (f.recoverer) this.write(f.recoverer, 'perfContrib', 0.5)
        rec.yards = f.spot
        rec.turnover = 'fumble'
        o.giveaways++
        const theirs = this.L - at + f.returnYards
        rec.text = `${who} ${verb} ${f.spot}, fumbles; recovered by ${this.name(f.recoverer)}${f.returnYards ? ` and returned ${f.returnYards}` : ''}`
        if (conversion) return this.finalizePlay(rec)
        if (theirs >= this.L) {
          // Recovered in the offense's end zone, or returned all the way: defensive touchdown.
          if (f.recoverer) this.write(f.recoverer, 'fumbleRecTd', 1)
          rec.score = { team: d.idx, points: this.r.points.touchdown, kind: 'touchdown' }
          this.lastTurnoverResult = 'fumble'
          this.touchdown(d.idx, this.lateralSpot(true))
          return this.finalizePlay(rec)
        }
        this.turnover('fumble', theirs)
        return this.finalizePlay(rec)
      }
      rec.text = `${who} ${verb} ${f.spot}, fumbles but ${o.input.abbreviation} recovers`
      if (at <= 0 && !conversion) {
        // The carry still counts in the statistics (it was missing them: rushing attempts fell one short).
        this.recordGain(carrier, kind, f.spot, startBall, conversion, passer)
        rec.yards = f.spot
        this.commit()
        rec.score = { team: d.idx, points: this.r.points.safety, kind: 'safety' }
        rec.text += ' in the end zone; safety'
        this.safety(o.idx)
        return this.finalizePlay(rec)
      }
    }
    const end = startBall + yards
    this.recordGain(carrier, kind, yards, startBall, conversion, passer)
    if (out.tackler && end < this.L && !conversion) {
      this.st(out.tackler, 'tackles', 1)
      if (yards < 0) this.st(out.tackler, 'tfl', 1)
    }
    if (conversion) {
      this.commit()
      const made = end >= this.L
      if (made) {
        this.addScore(o.idx, this.r.points.playConversion)
        this.st(carrier, kind === 'rush' ? 'rushConv' : 'recConv', 1)
        if (passer) this.st(passer, 'passConv', 1)
        this.commit()
        rec.score = { team: o.idx, points: this.r.points.playConversion, kind: 'conversion' }
      }
      rec.yards = yards
      rec.text = `Conversion play: ${who} ${made ? 'scores' : 'is stopped'}`
      return this.finalizePlay(rec)
    }
    this.commit()
    rec.yards = yards
    if (Math.abs(yards) >= this.L * 0.14) this.explosive++
    this.adaptRecord(kind === 'rush' ? 'run' : 'pass', yards)
    if (end >= this.L) {
      this.ballOn = this.L
      rec.text = kind === 'rush' ? `${who} runs ${yards} yards for a touchdown!` : rec.text + ` ${yards} yards for a touchdown!`
      rec.score = { team: o.idx, points: this.r.points.touchdown, kind: 'touchdown' }
      this.touchdown(o.idx, this.lateralSpot(true))
      return this.finalizePlay(rec)
    }
    if (end <= 0) {
      rec.text = `${who} is tackled in the end zone; safety`
      rec.score = { team: d.idx, points: this.r.points.safety, kind: 'safety' }
      if (out.tackler) this.write(out.tackler, 'safeties', 1)
      this.safety(o.idx)
      return this.finalizePlay(rec)
    }
    this.ballOn = end
    rec.text = kind === 'rush' ? `${who} ${yards >= 0 ? `runs for ${yards}` : `loses ${-yards}`}${out.tackler ? ` (${this.name(out.tackler)})` : ''}` : rec.text + ` for ${yards}`
    this.advanceDown(out.outOfBounds)
    this.finalizePlay(rec)
  }

  recordGain(carrier: Live, kind: 'rush' | 'catch', yards: number, startBall: number, conversion: boolean, passer?: Live) {
    if (conversion) return
    const first = startBall + yards >= this.target
    if (kind === 'rush') {
      this.st(carrier, 'rushAtt', 1)
      this.st(carrier, 'rushYds', yards)
      this.st(carrier, 'rushLong', yards)
      if (first) this.st(carrier, 'rushFirstDowns', 1)
      if (startBall + yards >= this.L) this.st(carrier, 'rushTd', 1)
    } else {
      this.st(carrier, 'rec', 1)
      this.st(carrier, 'recYds', yards)
      this.st(carrier, 'recLong', yards)
      if (first) this.st(carrier, 'recFirstDowns', 1)
      if (passer) {
        this.st(passer, 'passComp', 1)
        this.st(passer, 'passYds', yards)
        this.st(passer, 'passLong', yards)
        if (startBall + yards >= this.L) this.st(passer, 'passTd', 1)
      }
      if (startBall + yards >= this.L) this.st(carrier, 'recTd', 1)
    }
  }

  /** Game adaptation (§4): observed versus expected success with enough samples and tactical skill. */
  adaptRecord(play: 'run' | 'pass', yards: number) {
    const t = this.offenseTeam
    const success = yards >= Math.min(this.toGo, this.b.RUSH_AVG_GAIN * 1.5) ? 1 : 0
    const s = t.adapt[play]
    s[0]++
    s[1] += success
    if (!this.r.forwardPass) return
    const [rn, rs] = t.adapt.run
    const [pn, ps] = t.adapt.pass
    if (rn + pn < ADAPTATION.minSamples || rn < 3 || pn < 3) return
    const skill = (t.input.coach.tactician.offense / 100) * COACHING_INFLUENCE(this.r.inGameCoaching)
    t.adapt.passShift = clamp((ps / pn - rs / rn) * skill, -ADAPTATION.maxShift, ADAPTATION.maxShift)
  }

  firstDown(_carrier: Live | null, how: 'play' | 'penalty') {
    this.down = 1
    this.target = Math.min(this.L, this.ballOn + this.r.firstDownDistance)
    if (how === 'penalty') this.offenseTeam.penaltyFirstDowns++
  }

  advanceDown(outOfBounds: boolean) {
    if (this.ballOn >= this.target) this.firstDown(null, 'play')
    else if (this.down >= this.r.downs) {
      const rec = this.plays[this.plays.length - 1]
      if (rec) rec.turnover = 'downs'
      this.turnover('downs', this.L - this.ballOn)
      return
    } else this.down++
    this.setClockAfter(outOfBounds, false)
  }

  setClockAfter(outOfBounds: boolean, incomplete: boolean) {
    const late = this.halfSecondsLeft() < 120
    switch (this.r.clockStoppage) {
      case 'continuous': this.clockRunning = true; break
      case 'limited': this.clockRunning = true; break
      case 'traditional': this.clockRunning = !(incomplete || (outOfBounds && late)); break
      case 'extended': this.clockRunning = !(incomplete || outOfBounds || this.down === 1); break
      case 'everyPlay': this.clockRunning = false; break
    }
  }

  // ------------------------------------------------------------------ passing (§3), only when legal

  passPlay(rec: PlayRecord, conversion = false) {
    const o = this.offenseTeam
    const d = this.defenseTeam
    const { off, def } = this.units()
    const qb = off.find((l) => l.offSlot === 'QB') ?? this.chooseCarrier(off)
    rec.type = conversion ? 'conversionPlay' : 'pass'
    this.participate(off, 'off')
    this.participate(def, 'def')
    const mix = passDepthMix(isLongYardage(this.r, this.down, this.toGo) || (this.isFinalStretch() && this.leadOf(o.idx) < 0 && this.fractionLeft() < 0.1))
    const u0 = this.rng.next()
    const depthKey: keyof typeof PASS_DEPTHS = u0 < mix.short ? 'short' : u0 < mix.short + mix.medium ? 'medium' : 'deep'
    const depth = PASS_DEPTHS[depthKey]
    const protectors = off.filter((l) => l !== qb && (l.offSlot === 'OL' || l.offSlot === 'TE' || l.offSlot === 'RB'))
    const rushers = def.filter((l) => l.defSlot === 'DL' || l.defSlot === 'EDGE')
    const pDraws = protectors.map((l) => ({ l, v: this.draw(l, 'passBlock'), e: this.expected(l, 'passBlock') }))
    const rDraws = rushers.map((l) => ({ l, v: this.draw(l, 'passRush'), e: this.expected(l, 'passRush') }))
    const avg = (xs: { v: number }[]) => (xs.length ? xs.reduce((t, x) => t + x.v, 0) / xs.length : 20)
    const zSack = (avg(rDraws) - avg(pDraws) - this.center.sack * this.groupPerf([...protectors, ...rushers])) / STAGE_SCALE
    // Random spread of the sack matchup: execution noise of the average rusher against the average protector.
    const sackSd = (PASS_MATCHUP_BETA.sack * EXECUTION_SD * Math.hypot(1 / Math.sqrt(Math.max(1, rDraws.length)), 1 / Math.sqrt(Math.max(1, pDraws.length)))) / STAGE_SCALE
    const pSack = clamp(this.b.PASS_SACK_RATE * depth.sack * matchupMultiplier(PASS_MATCHUP_BETA.sack * zSack, sackSd), 0.005, 0.5)
    const injured = this.exposure([...off, ...def], 0.9, rec.index, qb)
    if (injured.length) rec.injuries = injured
    if (this.rng.next() < pSack && !conversion) {
      const loss = Math.max(1, Math.round(this.rng.normal(this.b.PASS_SACK_LOSS, 3)))
      const yards = -Math.min(loss, this.ballOn)
      const sacker = this.pick(rDraws, (x) => x.v)?.l ?? null
      const allowed = this.rng.next() < 0.75 ? [...pDraws].sort((a, b) => a.v - b.v)[0]?.l ?? null : null
      rec.type = 'sack'
      this.st(qb, 'sacksTaken', 1)
      this.st(qb, 'sackYdsLost', -yards)
      if (sacker) {
        this.st(sacker, 'sacks', 1)
        this.st(sacker, 'sackYds', -yards)
        this.st(sacker, 'tackles', 1)
        this.st(sacker, 'tfl', 1)
      }
      if (allowed) this.st(allowed, 'sacksAllowed', 1)
      for (const x of pDraws) this.perfEvidence(x.l, x.v, x.e, x.l === allowed ? -1 : -0.2, 1)
      for (const x of rDraws) this.perfEvidence(x.l, x.v, x.e, x.l === sacker ? 1 : 0.2, 1)
      // Sack fumbles: 18 x sqrt(rate in percentage points / 1.5), as a % (Gameplay Baselines FUMBLE_RATE; Jeff, Dec 11).
      const sackRate = clamp(18 * Math.sqrt((this.b.FUMBLE_RATE * 100) / 1.5), 0, 100) / 100
      const secDraw = qb.cap.sackSecurity + this.rng.normal(0, EXECUTION_SD)
      const fumble = this.fumbleCheck(qb, secDraw, sackRate / this.b.FUMBLE_RATE, FUMBLE_RETAIN.sack, yards, def)
      rec.text = `${this.name(qb)} sacked by ${this.name(sacker)} for a loss of ${-yards}`
      this.resolveSack(rec, qb, yards, fumble)
      return
    }
    // Thrown pass: intended receiver versus coverage.
    const receivers = off.filter((l) => l !== qb && l.offSlot !== 'OL')
    const target = this.pick(receivers, (l) => (l.offSlot === 'WR' ? 1.4 : l.offSlot === 'TE' ? 1 : 0.6) * l.p.perceived.pass * this.condition(l)) ?? receivers[0] ?? qb
    const coverers = def.filter((l) => l.defSlot === 'DB' || l.defSlot === 'LB')
    const cDraws = coverers.map((l) => ({ l, v: this.draw(l, 'coverage'), e: this.expected(l, 'coverage') }))
    // Who covers the target depends on the defense's assignment, not on how well he happens to play.
    const cover = this.pick(cDraws, (x) => (x.l.defSlot === 'DB' ? 2 : 1))
    const qbDraw = this.draw(qb, 'throwAccuracy') + (depthKey === 'deep' ? (this.draw(qb, 'throwPower') - qb.cap.throwPower) * 0.3 : 0)
    const recDraw = this.draw(target, 'receive')
    const covDraw = cover ? cover.v * (1 + this.emphasis('pass')) : 20
    const z = ((qbDraw + recDraw) / 2 - covDraw - this.center.pass * this.groupPerf([qb, target, ...coverers])) / STAGE_SCALE
    const wet = !this.input.weather.indoors && this.input.weather.precipitation !== 'none' ? this.onSurface(WEATHER_EFFECTS.passWet) : 1
    const passSd = PASS_MATCHUP_SD
    let pComp = matchupLogistic(this.b.PASS_COMPLETION_RATE * depth.completion * wet * (conversion ? CONVERSION_DEFENSE.completion : 1), PASS_MATCHUP_BETA.completion * z, PASS_MATCHUP_BETA.completion * passSd)
    let pInt = this.b.PASS_INTERCEPTION_RATE * depth.interception * matchupMultiplier(-PASS_MATCHUP_BETA.interception * z, PASS_MATCHUP_BETA.interception * passSd)
    const sum = pComp + pInt
    if (sum > 0.95) { pComp *= 0.95 / sum; pInt *= 0.95 / sum }
    // Conversion tries stay out of passing stats, as with rushing (recordGain).
    if (!conversion) {
      this.st(qb, 'passAtt', 1)
      this.st(target, 'targets', 1)
    }
    this.perfEvidence(qb, qbDraw, this.expected(qb, 'throwAccuracy'), z, 1)
    this.perfEvidence(target, recDraw, this.expected(target, 'receive'), z, 1)
    if (cover) this.perfEvidence(cover.l, cover.v, cover.e, -z, 1)
    for (const x of pDraws) this.perfEvidence(x.l, x.v, x.e, -zSack * 0.3, 0.5)
    for (const x of rDraws) this.perfEvidence(x.l, x.v, x.e, zSack * 0.3, 0.5)
    const u = this.rng.next()
    const air = Math.max(1, Math.round(this.rng.normal(this.b.PASS_DEPTH_TENDENCY * depth.air, this.b.PASS_DEPTH_TENDENCY * depth.air * 0.35)))
    if (u < pComp) {
      const tackle = this.tackleWeights(def, air)
      const tDraw = tackle.reduce((t, x) => t + this.draw(x.l, 'tackle') * x.w, 0)
      // Receiver against tacklers, centered on the two teams' structural gap and corrected for the
      // multiplier's own mean, so an average catch gets PASS_YAC.
      const yacSd = (Math.LN2 * EXECUTION_SD * Math.SQRT2) / YAC_HALVING
      const yacMean = this.b.PASS_YAC * matchupMultiplier((Math.LN2 * (this.draw(target, 'carry') - tDraw - this.center.yac * this.groupPerf([target]))) / YAC_HALVING, yacSd) * this.b.PASS_YAC_VARIABILITY
      const yac = Math.round(-Math.log(1 - this.rng.next()) * yacMean)
      const yards = Math.min(air + yac, this.L - this.ballOn)
      this.st(target, 'yac', Math.max(0, yards - air))
      const secDraw = target.cap.security + this.rng.normal(0, EXECUTION_SD)
      const fumble = this.fumbleCheck(target, secDraw, FUMBLE_CONTEXT.catch, FUMBLE_RETAIN.catch, yards, def)
      rec.text = `${this.name(qb)} completes to ${this.name(target)}`
      const tackler = this.pick(this.tackleWeights(def, yards), (x) => x.w)?.l ?? null
      this.resolveScrimmage(rec, { yards, carrier: target, fumble, outOfBounds: this.rng.next() < OUT_OF_BOUNDS.completion, tackler, contrib: z }, 'catch', conversion, qb)
      return
    }
    this.runPlay(this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.pass, this.poss)
    // Fouls on passes that aren't caught: an interception stands unless the defense fouled; on an
    // incompletion the offense takes any defensive foul, and the defense takes an offensive one
    // unless the incompletion already ends the series.
    const intercepted = u < pComp + pInt && !!cover && !conversion
    const foul = conversion ? null : this.liveFouls(off, def)
    if (foul && (foul.team !== o ? true : !intercepted && this.down < this.r.downs)) return this.nullifyPlay(rec, foul, this.ballOn)
    if (foul) rec.penalty = { team: foul.team.idx, yards: foul.yards, accepted: false, category: foul.category, nullified: false, playerId: foul.culprit?.p.id }
    if (intercepted && cover) {
      const picker = cover.l
      const ret = this.rng.next() < RETURN_OPPORTUNITY.interception ? Math.round(-Math.log(1 - this.rng.next()) * TURNOVER_RETURN_MEAN.interception) : 0
      this.st(qb, 'passInt', 1)
      this.st(picker, 'int', 1)
      this.st(picker, 'intYds', ret)
      this.st(picker, 'passesDefended', 1)
      this.commit()
      this.write(qb, 'perfContrib', -2)
      this.write(picker, 'perfContrib', 2)
      rec.turnover = 'interception'
      o.giveaways++
      const catchAt = Math.min(this.L - 1, this.ballOn + air)
      const theirs = this.L - catchAt + ret
      rec.text = `${this.name(qb)} intercepted by ${this.name(picker)}${ret ? `, returned ${ret}` : ''}`
      if (theirs >= this.L) {
        this.write(picker, 'intTd', 1)
        rec.score = { team: d.idx, points: this.r.points.touchdown, kind: 'touchdown' }
        this.lastTurnoverResult = 'interception'
        this.touchdown(d.idx, this.lateralSpot(true))
      } else this.turnover('interception', theirs <= 0 ? this.r.touchbackLocation : theirs)
      return this.finalizePlay(rec)
    }
    // Incomplete: loses a down only (no historical incompletion penalty).
    if (cover && this.rng.next() < 0.4) this.st(cover.l, 'passesDefended', 1)
    this.commit()
    rec.text = conversion ? 'Conversion pass incomplete' : `${this.name(qb)} pass incomplete${target !== qb ? ` intended for ${this.name(target)}` : ''}`
    if (conversion) return this.finalizePlay(rec)
    this.adaptRecord('pass', 0)
    if (this.down >= this.r.downs) {
      rec.turnover = 'downs'
      this.turnover('downs', this.L - this.ballOn)
    } else {
      this.down++
      this.setClockAfter(false, true)
    }
    this.finalizePlay(rec)
  }

  resolveSack(rec: PlayRecord, qb: Live, yards: number, fumble: FumbleOutcome | null) {
    const o = this.offenseTeam
    const d = this.defenseTeam
    this.runPlay(this.b.PLAY_DURATION, this.poss)
    if (fumble?.lost) {
      this.st(qb, 'fumbles', 1)
      this.st(qb, 'fumblesLost', 1)
      if (fumble.forcer) this.st(fumble.forcer, 'forcedFumbles', 1)
      if (fumble.recoverer) this.st(fumble.recoverer, 'fumbleRec', 1)
      this.commit()
      rec.turnover = 'fumble'
      o.giveaways++
      rec.text += `, fumbles; recovered by ${this.name(fumble.recoverer)}`
      const at = this.ballOn + yards
      if (at <= 0) {
        rec.score = { team: d.idx, points: this.r.points.touchdown, kind: 'touchdown' }
        this.lastTurnoverResult = 'fumble'
        this.touchdown(d.idx, this.lateralSpot(true))
      } else this.turnover('fumble', this.L - at + fumble.returnYards)
      return this.finalizePlay(rec)
    }
    if (fumble) this.st(qb, 'fumbles', 1)
    this.commit()
    rec.yards = yards
    this.ballOn += yards
    if (this.ballOn <= 0) {
      rec.text += ' in the end zone; safety'
      rec.score = { team: d.idx, points: this.r.points.safety, kind: 'safety' }
      this.safety(o.idx)
      return this.finalizePlay(rec)
    }
    this.advanceDown(false)
    this.finalizePlay(rec)
  }

  kneel() {
    const rec = this.record('kneel', -1, `${this.name(this.offenseTeam.offense.find((l) => l.offSlot === 'QB'))} kneels`)
    this.participate(this.offenseTeam.offense, 'off')
    this.participate(this.defenseTeam.defense, 'def')
    this.runPlay(this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.kneel, this.poss)
    this.ballOn = Math.max(1, this.ballOn - 1)
    if (this.down >= this.r.downs) {
      rec.turnover = 'downs'
      this.turnover('downs', this.L - this.ballOn)
    } else {
      this.down++
      this.clockRunning = this.r.clockStoppage !== 'everyPlay'
    }
    this.finalizePlay(rec)
  }

  // ------------------------------------------------------------------ kicking (§9)

  /** Lateral spot (yards from centre) where a kick is taken: hash marks for scrimmage, anywhere for a touchdown spot. */
  lateralSpot(touchdown = false): number {
    const half = this.r.fieldWidth / 2
    return (this.rng.next() * 2 - 1) * half * (touchdown ? 0.9 : this.r.hashMarkWidth)
  }

  blockChance(base: number, kicking: Team, rushing: Team): number {
    const prot = kicking.offense.filter((l) => l.offSlot === 'OL' || l.offSlot === 'TE')
    const rush = rushing.defense.filter((l) => l.defSlot === 'DL' || l.defSlot === 'EDGE')
    const a = (xs: Live[], s: Stage) => (xs.length ? xs.reduce((t, l) => t + this.draw(l, s), 0) / xs.length : 20)
    return clamp(base * 2 ** ((a(rush, 'passRush') - a(prot, 'passBlock')) / 20), 0, 0.5)
  }

  fieldGoal() {
    const o = this.offenseTeam
    const d = this.defenseTeam
    const kicker = this.chooseKicker(o, 'place')
    const rec = this.record('fieldGoal', 0, '')
    this.participate(o.offense, 'st')
    this.participate(d.defense, 'st')
    const injured = this.exposure([...o.offense, ...d.defense], 0.7, rec.index)
    if (injured.length) rec.injuries = injured
    this.runPlay(this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.kick, this.poss)
    const straight = this.L - this.ballOn + KICK_SETBACK + (this.r.goalpostAtEndLine ? this.r.endZoneDepth : 0)
    const lateral = this.lateralSpot()
    const made = this.attemptKick(kicker, straight, lateral, o, d)
    const k = kicker?.l ?? null
    if (k) {
      this.st(k, 'fga', 1)
      if (made === 'good') {
        this.st(k, 'fgm', 1)
        this.st(k, 'fgLong', Math.round(straight))
      }
      if (made === 'blocked') this.st(k, 'fgBlocked', 1)
    }
    this.commit()
    const dist = Math.round(straight)
    if (made === 'good') {
      const points = this.r.points.fieldGoal + (this.r.fieldGoalBonusDistance !== null && straight >= this.r.fieldGoalBonusDistance ? 1 : 0)
      rec.text = `${this.name(k)} ${dist}-yard field goal is good`
      rec.score = { team: o.idx, points, kind: 'fieldGoal' }
      this.addScore(o.idx, points)
      this.closeDrive('fieldGoal')
      if (!this.over) this.scheduleKickoffAfterScore(o.idx)
      return this.finalizePlay(rec)
    }
    rec.text = `${this.name(k)} ${dist}-yard field goal ${made === 'blocked' ? 'is blocked' : made === 'short' ? 'is short' : 'is no good'}`
    if (made === 'blocked') {
      const blocker = this.pick(d.defense.filter((l) => l.defSlot === 'DL' || l.defSlot === 'EDGE'), (l) => l.cap.passRush)
      if (blocker) this.write(blocker, 'kicksBlocked', 1)
      this.turnover('missedFieldGoal', this.L - Math.max(1, this.ballOn - KICK_SETBACK))
    } else {
      const short = made === 'short' ? { carry: this.lastShortCarry, returnYards: this.b.PUNT_RETURN_EFFICIENCY * 0.6 } : null
      this.turnover('missedFieldGoal', missedFieldGoalSpot(this.r, this.L - this.ballOn, short))
    }
    this.finalizePlay(rec)
  }

  attemptKick(kicker: { l: Live; factor: number } | null, straight: number, lateral: number, kicking: Team, rushing: Team): 'good' | 'miss' | 'short' | 'blocked' {
    this.lastShortCarry = 0
    if (this.rng.next() < this.blockChance(this.b.KICK_BLOCK_RATE, kicking, rushing)) return 'blocked'
    if (!kicker) return 'miss'
    const g = kickGeometry(straight, lateral, this.r.goalpostWidthFeet)
    const power = this.draw(kicker.l, 'kickPower') * kicker.factor
    const accuracy = this.draw(kicker.l, 'kickAccuracy') * kicker.factor
    const k = kickChances(this.b, g.path, g.width, { power, accuracy }, { power: this.ref.kickPower, accuracy: this.ref.kickAccuracy }, this.input.weather)
    this.perfEvidence(kicker.l, (power + accuracy) / 2, ((this.expected(kicker.l, 'kickPower') + this.expected(kicker.l, 'kickAccuracy')) / 2) * kicker.factor, 0, 1)
    // One draw, as before: below aim × carry it's good; the next (1 − carry) of the range is a kick that falls short.
    const u = this.rng.next()
    const p = k.aim * k.carry
    if (u < p) return 'good'
    this.lastShortCarry = k.shortCarry
    return u - p < 1 - k.carry ? 'short' : 'miss'
  }

  doConversion() {
    const c = this.conversion!
    this.conversion = null
    const o = this.teams[c.team]
    const d = this.teams[(1 - c.team) as Side]
    this.poss = c.team
    const kicker = this.chooseKicker(o, 'place')
    // Unrestricted distance (1890): the kicker brings the ball out to the best distance for his angle.
    const straightFor = (yardLine: number) => yardLine + KICK_SETBACK + (this.r.goalpostAtEndLine ? this.r.endZoneDepth : 0)
    let straight: number
    let lateral: number
    if (this.r.kickConversionDistance === null) {
      lateral = c.lateral
      const view = kicker ? kicker.l.p.perceivedKicking * kicker.factor : 20
      let best = 5
      let bestP = -1
      for (let d2 = 5; d2 <= 45; d2++) {
        const g = kickGeometry(d2, lateral, this.r.goalpostWidthFeet)
        const p = kickSuccess(this.b, g.path, g.width, { power: view, accuracy: view }, { power: this.ref.kickPower, accuracy: this.ref.kickAccuracy }, this.input.weather)
        if (p > bestP) { bestP = p; best = d2 }
      }
      straight = best
    } else {
      straight = straightFor(this.r.kickConversionDistance)
      lateral = this.lateralSpot()
    }
    const view = kicker ? kicker.l.p.perceivedKicking * kicker.factor : 20
    const g = kickGeometry(straight, lateral, this.r.goalpostWidthFeet)
    const pKick = this.r.points.kickConversion > 0 ? kickSuccess(this.b, g.path, g.width, { power: view, accuracy: view }, { power: this.ref.kickPower, accuracy: this.ref.kickAccuracy }, this.input.weather) * (1 - this.b.KICK_BLOCK_RATE) : 0
    const pPlay = this.r.points.playConversion > 0 ? this.conversionChance(this.r.playConversionDistance, 1, true) : 0
    if (playForConversion(this.r, this.leadOf(o.idx), this.gameSecondsLeft(), pKick, pPlay)) {
      this.ballOn = this.L - this.r.playConversionDistance
      this.down = 1
      this.target = this.L
      const rec = this.record('conversionPlay', 0, '')
      if (this.r.forwardPass && this.rng.next() < 0.45) this.passPlay(rec, true)
      else this.rushPlay(rec, true)
      return
    }
    const rec = this.record('conversionKick', 0, '')
    this.participate(o.offense, 'st')
    this.participate(d.defense, 'st')
    const result = this.attemptKick(kicker, straight, lateral, o, d)
    if (kicker) {
      this.st(kicker.l, 'convKickAtt', 1)
      if (result === 'good') this.st(kicker.l, 'convKickMade', 1)
    }
    this.commit()
    this.stoppage(this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.kick)
    rec.text = `${this.name(kicker?.l)} conversion kick from ${Math.round(straight)} yards ${result === 'good' ? 'is good' : result === 'blocked' ? 'is blocked' : 'is no good'}`
    if (result === 'good') {
      rec.score = { team: o.idx, points: this.r.points.kickConversion, kind: 'conversion' }
      this.addScore(o.idx, this.r.points.kickConversion)
    }
    this.finalizePlay(rec)
  }

  /** Punt (or free kick after a safety): block, distance and placement, then the dead-ball or return outcome. */
  puntPlay(free: boolean) {
    const o = this.offenseTeam
    const d = this.defenseTeam
    const punter = this.chooseKicker(o, 'punt')
    const rec = this.record('punt', 0, '')
    this.participate(o.offense, 'st')
    this.participate(d.defense, 'st')
    const injured = this.exposure([...o.offense, ...d.defense], RETURN_INJURY_FACTOR * 0.8, rec.index)
    if (injured.length) rec.injuries = injured
    const wasLastDown = this.down >= this.r.downs
    if (!free && this.rng.next() < this.blockChance(this.b.PUNT_BLOCK_RATE, o, d)) {
      this.runPlay(this.b.PLAY_DURATION, this.poss)
      const spot = Math.max(1, this.ballOn - 8)
      if (punter) {
        this.st(punter.l, 'punts', 1)
        this.st(punter.l, 'puntsBlocked', 1)
      }
      const blocker = this.pick(d.defense.filter((l) => l.defSlot === 'DL' || l.defSlot === 'EDGE'), (l) => l.cap.passRush)
      if (blocker) this.st(blocker, 'kicksBlocked', 1)
      this.commit()
      rec.text = `${this.name(punter?.l)} punt is blocked`
      if (this.rng.next() < 0.55) {
        rec.turnover = 'puntRecovery'
        if (spot <= 3 && this.rng.next() < 0.5) {
          rec.text += ' and recovered in the end zone for a touchdown!'
          rec.score = { team: d.idx, points: this.r.points.touchdown, kind: 'touchdown' }
          this.lastTurnoverResult = 'punt'
          this.touchdown(d.idx, this.lateralSpot(true))
        } else this.turnover('punt', this.L - spot)
      } else {
        this.ballOn = spot
        if (wasLastDown) {
          rec.turnover = 'downs'
          this.turnover('downs', this.L - spot)
        } else this.down++
      }
      return this.finalizePlay(rec)
    }
    const w = this.input.weather
    const power = punter ? (this.draw(punter.l, 'kickPower') * punter.factor - this.ref.kickPower) * 0.25 : -6
    let aim = this.b.PUNT_DISTANCE + power - (w.indoors ? 0 : w.windMph * 0.1)
    const pin = this.ballOn + aim > this.L - 10
    if (pin) aim = Math.max(10, this.L - this.ballOn - 8)
    const gross = Math.max(5, Math.round(this.rng.normal(aim, pin ? PUNT_SD * 0.6 : PUNT_SD)))
    const landing = this.ballOn + gross
    this.runPlay(this.b.PLAY_DURATION * PLAY_DURATION_BY_TYPE.kick, this.poss)
    let text = `${this.name(punter?.l)} ${free ? 'free kicks' : 'punts'} ${gross} yards`
    const P = punter?.l ?? null
    const credit = (net: number, extra: Partial<Record<StatKey, number>> = {}) => {
      if (!P) return
      this.st(P, 'punts', 1)
      this.st(P, 'puntGross', gross)
      this.st(P, 'puntNet', net)
      this.st(P, 'puntLong', gross)
      for (const [k, v] of Object.entries(extra)) this.st(P, k as StatKey, v)
    }
    if (landing >= this.L) {
      credit(gross - (landing - (this.L - this.r.touchbackLocation)), { puntTouchbacks: 1 })
      this.commit()
      rec.text = `${text}; touchback`
      this.turnover('punt', this.r.touchbackLocation)
      return this.finalizePlay(rec)
    }
    const theirs = this.L - landing
    const inside20 = theirs <= 20 ? { puntsInside20: 1 } : {}
    const u = this.rng.next()
    const onside = this.r.puntFormat === 'onside' ? PUNT_OUTCOMES.onsideRecovery : 0
    const fair = Math.min(0.6, PUNT_OUTCOMES.fairCatch * this.adj.fairCatch) * (pin ? 1.3 : 1)
    const oob = PUNT_OUTCOMES.outOfBounds * (pin ? 2 : 1)
    const downed = PUNT_OUTCOMES.downed * (pin ? 2 : 1)
    if (u < onside) {
      credit(gross, { puntRecoveries: 1 })
      this.commit()
      rec.text = `${text}; recovered by the kicking team at the ${this.spot(landing)}!`
      rec.turnover = undefined
      this.closeDrive(null)
      this.openDrive(o.idx, clamp(landing, 1, this.L - 1))
      return this.finalizePlay(rec)
    }
    if (u < onside + fair + oob + downed) {
      const how = u < onside + fair ? 'fair catch' : u < onside + fair + oob ? 'out of bounds' : 'downed'
      const returner = d.returner
      if (how === 'fair catch' && returner) this.st(returner, 'fairCatches', 1)
      credit(gross, inside20)
      this.commit()
      rec.text = `${text}; ${how} at the ${this.spot(landing)}`
      this.turnover('punt', theirs)
      return this.finalizePlay(rec)
    }
    const returner = d.returner ?? this.chooseReturner(d)
    const ret = this.returnPlay(returner, d.idx, o.offense, this.b.PUNT_RETURN_EFFICIENCY, theirs, 'puntReturn', 'pr')
    credit(gross - ret.yards, theirs + ret.yards <= 20 ? inside20 : {})
    this.runPlay(PLAY_SECONDS_PER_YARD * ret.yards, this.poss)
    this.commit()
    text += `; ${this.name(returner)} returns ${ret.yards}`
    if (ret.fumbleLost) {
      rec.text = `${text}, fumbles; recovered by ${o.input.abbreviation}`
      rec.turnover = 'puntRecovery'
      d.giveaways++
      this.closeDrive(null)
      this.openDrive(o.idx, clamp(landing - ret.yards, 1, this.L - 1))
      return this.finalizePlay(rec)
    }
    if (theirs + ret.yards >= this.L) {
      rec.text = `${text} for a touchdown!`
      rec.score = { team: d.idx, points: this.r.points.touchdown, kind: 'touchdown' }
      this.lastTurnoverResult = 'punt'
      this.touchdown(d.idx, this.lateralSpot(true))
      return this.finalizePlay(rec)
    }
    rec.text = text
    this.turnover('punt', theirs + ret.yards)
    this.finalizePlay(rec)
  }

  /** Return opportunity is decided by the caller; this resolves execution: speed, agility, carrying versus tackling. */
  returnPlay(returner: Live | null, team: Side, coverage: Live[], mean: number, start: number, context: 'kickoffReturn' | 'puntReturn', prefix: 'kr' | 'pr') {
    if (!returner) return { yards: 0, fumbleLost: false }
    const retDraw = this.draw(returner, 'returner')
    const cov = coverage.length ? coverage.reduce((t, l) => t + this.draw(l, 'tackle'), 0) / coverage.length : this.ref.tackle
    const factor = 2 ** ((retDraw - cov - (this.ref.returner - this.ref.tackle)) / RETURN_SPREAD.doubling) * this.adj.returnYards
    // The long ones are part of the average, not on top of it.
    const usual = mean * factor - RETURN_SPREAD.breakaway * RETURN_SPREAD.breakawayMean
    let yards = Math.round(this.rng.normal(usual, mean * RETURN_SD_SHARE))
    if (this.rng.next() < RETURN_SPREAD.breakaway) yards += Math.round(-Math.log(1 - this.rng.next()) * RETURN_SPREAD.breakawayMean)
    yards = clamp(yards, -3, this.L - start)
    yards = this.returnFoul(team, coverage, start, yards)
    this.participate([returner], 'st')
    const exposed = this.exposure([returner], RETURN_INJURY_FACTOR * this.adj.returnerInjury * (context === 'kickoffReturn' ? this.adj.kickoffInjury : 1), this.plays.length - 1)
    if (exposed.length) {
      const rec = this.plays[this.plays.length - 1]
      if (rec) rec.injuries = [...(rec.injuries ?? []), ...exposed]
    }
    this.st(returner, prefix, 1)
    this.st(returner, `${prefix}Yds` as StatKey, yards)
    this.st(returner, `${prefix}Long` as StatKey, yards)
    if (start + yards >= this.L) this.st(returner, `${prefix}Td` as StatKey, 1)
    const tackler = start + yards < this.L ? this.pick(coverage, (l) => l.cap.tackle) : null
    if (tackler) this.st(tackler, 'stTackles', 1)
    this.perfEvidence(returner, retDraw, this.expected(returner, 'returner'), (yards - mean) / 5, 1)
    const secDraw = returner.cap.security + (retDraw - returner.cap.returner * this.perf(returner))
    const f = this.fumbleCheck(returner, secDraw, FUMBLE_CONTEXT[context], FUMBLE_RETAIN.return, yards, coverage)
    void team
    if (f) {
      this.st(returner, 'fumbles', 1)
      if (f.lost) this.st(returner, 'fumblesLost', 1)
      if (f.lost && f.recoverer) this.st(f.recoverer, 'fumbleRec', 1)
      if (f.lost) return { yards: f.spot, fumbleLost: true }
    }
    return { yards, fumbleLost: false }
  }

  /**
   * Live special-teams fouls on a return (SPECIAL_TEAMS_INFRACTION_RATE, per participating team,
   * its live share; the pre-snap share is in preSnapFoul). A return-team foul (holding, block in
   * the back) is enforced from about midway through the return and wipes out a touchdown; a
   * coverage foul adds its yards to the end of the return. Both are always accepted (a coverage
   * foul on a touchdown is declined). Returns the return's yards after enforcement.
   */
  returnFoul(team: Side, coverage: Live[], start: number, yards: number): number {
    const liveShare = INFRACTION_SHARES.competitive + INFRACTION_SHARES.safety + INFRACTION_SHARES.procedural * (1 - PRE_SNAP_SHARE)
    const returning = this.teams[team]
    const covering = this.teams[(1 - team) as Side]
    const call = (t: Team, unit: Live[]) => {
      if (this.rng.next() >= this.foulChance(t, unit, this.b.SPECIAL_TEAMS_INFRACTION_RATE * liveShare, false)) return null
      const category: 'competitive' | 'safety' = this.rng.next() < INFRACTION_SHARES.safety / liveShare ? 'safety' : 'competitive'
      return { culprit: this.culprit(unit), ...this.penaltyYards(category) }
    }
    const byReturn = call(returning, returning.defense)
    const byCoverage = call(covering, coverage)
    if (byReturn && byCoverage) return yards // offsetting
    const rec = this.plays[this.plays.length - 1]
    const note = (t: Team, f: { culprit: Live | null; yards: number }, pen: number, what: string) => {
      this.chargePenalty(t, f.culprit, pen)
      this.stoppage(this.b.PENALTY_ADMINISTRATION_DURATION)
      if (rec) {
        rec.text += `; ${what}, ${t.input.abbreviation}${f.culprit ? ` (${this.name(f.culprit)})` : ''}, ${pen} yards`
        rec.penalty ??= { team: t.idx, yards: pen, accepted: true, category: 'competitive', nullified: false, playerId: f.culprit?.p.id }
      }
    }
    if (byReturn) {
      const spot = Math.max(0, Math.round(yards / 2))
      const pen = Math.min(byReturn.yards, Math.floor((start + spot) / 2))
      note(returning, byReturn, pen, 'holding on the return')
      return spot - pen
    }
    if (byCoverage && start + yards < this.L) {
      const pen = Math.min(byCoverage.yards, Math.floor((this.L - start - yards) / 2))
      note(covering, byCoverage, pen, 'personal foul on the coverage')
      return yards + pen
    }
    return yards
  }

  // ------------------------------------------------------------------ finish

  finish(): GameResult {
    this.closeDrive(null)
    const [h, a] = [this.teams[0].score, this.teams[1].score]
    let winner: Side | null = h > a ? 0 : a > h ? 1 : null
    if (winner === null && this.input.elimination) {
      winner = this.rng.next() < 0.5 ? 0 : 1
      this.decidedByLot = true
    }
    const team = this.teams.map((t) => this.totals(t)) as [TeamTotals, TeamTotals]
    team[0].rushYdsAllowed = team[1].rushYds
    team[1].rushYdsAllowed = team[0].rushYds
    team[0].passYdsAllowed = team[1].passYds
    team[1].passYdsAllowed = team[0].passYds
    team[0].takeaways = team[1].giveaways
    team[1].takeaways = team[0].giveaways
    for (const t of this.teams) for (const l of t.players) {
      if (l.snaps > 0) this.write(l, 'gp', 1)
      if (l.started) this.write(l, 'gs', 1)
    }
    // Commercial breaks beyond the start year's: more (or less) dead time, no effect on play.
    const commercials = Math.max(this.live - this.elapsed, this.adj.commercialSeconds)
    this.elapsed += commercials
    this.interruption += commercials
    const highlights = selectHighlights(this.plays, this.injuries, this.input, this.L)
    for (const [i, tag] of highlights) this.plays[i]!.highlight = tag
    const winnerWp = winner === null ? 0.5 : winner === 0 ? this.pregameWp : 1 - this.pregameWp
    const drama = {
      leadChanges: this.leadChanges, lateLeadChanges: this.lateLeadChanges, uncertainty: Math.round(this.uncertainty * 100) / 100,
      comeback: winner === null ? 0 : this.maxDeficit[winner], winnerPregameWp: Math.round(winnerWp * 1000) / 1000, decisiveMoments: this.decisive,
    }
    if (winner !== null && winnerWp < 0.3) this.events.push({ kind: 'upset', teamId: this.teams[winner].input.id, detail: `${this.teams[winner].input.name} upset ${this.teams[(1 - winner) as Side].input.name}` })
    if (winner !== null && drama.comeback >= this.r.points.touchdown * 2) {
      const at = this.maxDeficitAt[winner]!
      const [us, them] = winner === 0 ? at.score : [at.score[1], at.score[0]]
      this.events.push({
        kind: 'comeback', teamId: this.teams[winner].input.id, detail: `${this.teams[winner].input.name} came back from ${drama.comeback} points down`,
        data: { deficit: drama.comeback, trailingFor: us, trailingAgainst: them, period: at.period, periods: this.r.periods },
      })
    }
    for (const s of [0, 1] as Side[]) if (this.teams[s].score === 0 && this.teams[(1 - s) as Side].score > 0) this.events.push({ kind: 'shutout', teamId: this.teams[(1 - s) as Side].input.id, detail: `${this.teams[(1 - s) as Side].input.name} shut out ${this.teams[s].input.name}` })
    const types = Object.values(this.playCounts)
    const total = types.reduce((t, x) => t + x, 0) || 1
    const variety = types.length > 1 ? -types.reduce((t, x) => t + (x / total) * Math.log(x / total), 0) / Math.log(types.length) : 0
    const condition = this.teams.flatMap((t) => t.players.map((l) => ({
      playerId: l.p.id, teamId: t.input.id, snaps: l.snaps, shortTermFatigue: Math.round(this.shortTerm(l)),
      accumulatedFatigue: Math.round(Math.min(100, l.p.fatigue + l.snaps * ACCUMULATED_PER_SNAP)),
    })))
    const playerStats: Record<string, StatLine> = {}
    for (const [id, line] of this.stats) {
      const clean: StatLine = {}
      for (const [k, v] of Object.entries(line)) if (v !== 0 && Number.isFinite(v)) clean[k as StatKey] = Math.round(v * 100) / 100
      playerStats[id] = clean
    }
    return {
      engineVersion: ENGINE_VERSION, gameId: this.input.gameId, seed: this.input.seed, homeId: this.input.home.id, awayId: this.input.away.id,
      score: [this.teams[0].score, this.teams[1].score], periodScores: [this.teams[0].periodPoints, this.teams[1].periodPoints], overtimePeriods: this.ot.periods,
      winner, decidedByLot: this.decidedByLot, plays: this.plays, drives: this.drives, playerStats,
      starters: this.teams.map((t) => t.players.filter((l) => l.started).map((l) => l.p.id)) as [string[], string[]],
      team, injuries: this.injuries, condition,
      enjoyment: {
        scoringPlays: this.plays.filter((p) => p.score).length, scoringOpportunities: team[0].scoringOpportunities + team[1].scoringOpportunities,
        variety: Math.round(variety * 1000) / 1000, explosivePlays: this.explosive, elapsedSeconds: Math.round(this.elapsed), liveSeconds: Math.round(this.live),
        interruptionSeconds: Math.round(this.interruption), calledPenalties: this.calledPenalties, badCalls: this.badCalls, physicality: Math.round(this.physicality),
        injuries: this.injuries.length, seriousInjuries: this.injuries.filter((i) => i.severity === 'serious' || i.severity === 'major').length,
        catastrophic: this.injuries.filter((i) => i.catastrophic).length, drama,
      },
      events: this.events, pregameWp: Math.round(this.pregameWp * 1000) / 1000, weather: this.input.weather, attendance: this.input.attendance,
      diagnostics: {
        lateGamePerformance: Math.round((this.perfSamples.late / Math.max(1, this.perfSamples.lateN)) * 1000) / 1000,
        averagePerformance: Math.round((this.perfSamples.all / Math.max(1, this.perfSamples.allN)) * 1000) / 1000,
      },
    }
  }

  totals(t: Team): TeamTotals {
    const out = emptyTotals(this.r.periods)
    out.points = t.score
    out.periodPoints = t.periodPoints
    for (const l of t.players) {
      const s = this.stats.get(l.p.id)
      if (!s) continue
      out.rushAtt += s.rushAtt ?? 0
      out.rushYds += s.rushYds ?? 0
      out.passAtt += s.passAtt ?? 0
      out.passComp += s.passComp ?? 0
      out.passYds += (s.passYds ?? 0) - (s.sackYdsLost ?? 0)
      out.sacksTaken += s.sacksTaken ?? 0
      out.fumbles += s.fumbles ?? 0
      out.firstDowns += (s.rushFirstDowns ?? 0) + (s.recFirstDowns ?? 0)
      out.punts += s.punts ?? 0
      out.fga += s.fga ?? 0
      out.fgm += s.fgm ?? 0
    }
    out.firstDowns += t.penaltyFirstDowns
    out.plays = this.plays.filter((p) => p.offense === t.idx && (p.type === 'rush' || p.type === 'pass' || p.type === 'sack' || p.type === 'kneel')).length
    out.giveaways = t.giveaways
    out.penalties = t.penalties
    out.penaltyYds = t.penaltyYds
    out.possessionSeconds = Math.round(t.possessionSeconds)
    out.drives = t.drives
    out.scoringOpportunities = t.scoringOpportunities
    return out
  }
}

function erf(x: number): number {
  // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x)
  const a = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * a)
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)
  return s * y
}

/** Simulate one game. Same inputs, seed and ENGINE_VERSION always produce the same result. */
export function simulateGame(input: GameInput): GameResult {
  return new Game(input).run()
}
