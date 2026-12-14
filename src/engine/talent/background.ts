import { ABILITY, ATHLETIC_BASELINE, CAREER, PARTICIPATION, SUPPLY } from '@/data/talent'
import type { GameState } from '@/types/game'
import type { TalentMeasures, TalentRecord, TalentState } from '@/types/talent'
import { averagePlayerSalary, playerSalary } from '../finance/salaries'
import { nationPopulation } from '../world/fans'
import { interpolate } from '../util/interpolate'
import { tailMean } from '../util/normal'
import { createRng } from '../util/rng'
import { talentEffects } from './thresholds'

// Talent Pool background (see "Detail - Talent Pool" §3-§10). Two values evolve on their own:
// the Overall Athletic Baseline and Football Participation. Everything else is calculated
// from them and the rest of the simulation each Start of League Year, and kept as history.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const r2 = (v: number) => Math.round(v * 100) / 100

export const expectedBaseline = (year: number) => interpolate(ATHLETIC_BASELINE.anchors, year)
export const expectedParticipation = (year: number) => interpolate(PARTICIPATION.anchors, year)

const nationalPopulation = (s: Pick<GameState, 'world'>) =>
  Object.keys(s.world.nations).reduce((t, id) => t + nationPopulation(s.world, id), 0)

/** Normal compensated roster spots across the league. */
export const rosterSpots = (s: Pick<GameState, 'league' | 'franchises'>) =>
  s.franchises.length * Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0)

/**
 * Typical obtainable pay (§6.3): the median contracted player at his own franchise's pay
 * philosophy, so a few stars don't drag it up and an underpaying league is seen for what it is.
 */
function footballPay(s: GameState, compensation?: number): number {
  const year = s.clock.leagueYear
  const pay = s.players
    .filter((p) => p.teamId)
    // Contracts in force (Player Acquisition §3); the pay-level stand-in for anyone between contracts.
    .map((p) => (compensation === undefined && p.contract && p.contract.startYear <= year && year <= p.contract.endYear
      ? p.contract.salary
      : playerSalary(s, p, compensation ?? s.finances[p.teamId!]?.policies.playerCompensation ?? 50)))
    .sort((a, b) => a - b)
  if (!pay.length) return averagePlayerSalary(s)
  const mid = Math.floor(pay.length / 2)
  return pay.length % 2 ? pay[mid]! : (pay[mid - 1]! + pay[mid]!) / 2
}

/** Seasons in a professional career: the era's default, giving way to the league's own history (§6.4). */
function careerLength(s: GameState): number {
  const prior = interpolate(CAREER.defaultLength, s.clock.leagueYear)
  const recent = s.retired.filter((r) => r.kind === 'player' && (r.seasons ?? 0) > 0 && r.retiredYear >= s.clock.leagueYear - CAREER.lookback)
  if (!recent.length) return prior
  const observed = recent.reduce((t, r) => t + r.seasons!, 0) / recent.length
  const w = recent.length / (recent.length + CAREER.priorWeight)
  return prior * (1 - w) + observed * w
}

/**
 * Expected ability of a class of `classSize` drawn from a cohort of `supply` capable athletes:
 * the mean of the top of the distribution, moved by the development environment (§9, §10).
 */
export function classAbility(classSize: number, supply: number, developmentEnvironment: number): number {
  const z = tailMean(classSize / Math.max(1, supply))
  return ABILITY.reference + ABILITY.depthScale * (z - ABILITY.zReference) + ABILITY.devScale * (developmentEnvironment - 100)
}

/** Every calculated measurement for the current year (§28.2). */
export function computeMeasures(s: GameState, athleticBaseline: number, participation: number): TalentMeasures {
  const effects = talentEffects(s)
  const earnings = s.economy.nationalEarnings
  const pay = footballPay(s)
  const length = careerLength(s)
  const injuryPenalty = Math.max(CAREER.injuryFloor, CAREER.injuryPenalty - effects.injury)

  // Lifetime earnings against ordinary work (§6.5). While football pays less than a job, players
  // keep part of one; afterwards they work, less what football cost them (§6.6, §6.7).
  const W = CAREER.workingYears
  const L = Math.min(W, length)
  const ratioAt = (salary: number) => {
    const dayJob = CAREER.dayJob * Math.max(0, 1 - salary / Math.max(1, earnings))
    const lifetime = L * (salary + earnings * dayJob) + (W - L) * earnings * (1 - CAREER.opportunityCost - injuryPenalty)
    return lifetime / Math.max(1, W * earnings)
  }
  const attractivenessOf = (ratio: number) => 100 / (1 + ratio ** -CAREER.steepness)
  const lifetimeRatio = ratioAt(pay)
  const careerAttractiveness = attractivenessOf(lifetimeRatio)
  const normalAttractiveness = attractivenessOf(ratioAt(footballPay(s, 50)))
  const [plo, phi] = CAREER.professionalization
  const professionalization = clamp((careerAttractiveness - plo) / (phi - plo), 0, 1)

  // General development follows the athletic baseline; football-specific improvements add to it (§7).
  const developmentEnvironment = athleticBaseline + effects.development

  const pursuit = clamp((careerAttractiveness / 50) ** SUPPLY.pursuitExponent, ...SUPPLY.pursuitLimits)
  const qualitySupply = nationalPopulation(s) * SUPPLY.cohortShare * (participation / 100) * pursuit
  const annualDemand = rosterSpots(s) / Math.max(1, length)
  const rookieQuality = classAbility(annualDemand, qualitySupply, developmentEnvironment)

  return {
    footballPay: Math.round(pay),
    careerLength: r2(length),
    injuryPenalty: r2(injuryPenalty),
    lifetimeRatio: r2(lifetimeRatio),
    careerAttractiveness: r2(careerAttractiveness),
    normalAttractiveness: r2(normalAttractiveness),
    professionalization: r2(professionalization),
    developmentEnvironment: r2(developmentEnvironment),
    qualitySupply: Math.round(qualitySupply),
    annualDemand: r2(annualDemand),
    rookieQuality: r2(rookieQuality),
  }
}

function recordFor(s: GameState, t: Omit<TalentState, 'history'>): TalentRecord {
  return {
    year: t.year,
    athleticBaseline: t.athleticBaseline,
    participation: t.participation,
    nationalEarnings: s.economy.nationalEarnings,
    ...t.measures,
    rookies: 0,
    averageRookie: 0,
    averageActive: 0,
    emergencyPlayers: 0,
    playerRetirements: 0,
    averageRetirementAge: 0,
    coaches: 0,
    gms: 0,
  }
}

/** New game: the start year's values from the era tables, before any players exist. Needs the economy and world. */
export function foundTalent(state: GameState): GameState {
  const athleticBaseline = r2(expectedBaseline(state.clock.leagueYear))
  const participation = r2(expectedParticipation(state.clock.leagueYear))
  const base = { year: state.clock.leagueYear, athleticBaseline, participation, measures: computeMeasures(state, athleticBaseline, participation) }
  return { ...state, talent: { ...base, history: [recordFor(state, base)] } }
}

/**
 * Start of League Year (§26.2 steps 1-9), after the world and the year's events. The baseline
 * follows its long-run trend with diminishing returns built into the table; participation
 * follows its table, pushed off it by how attractive the league has made a football career.
 * Safe to run twice.
 */
export function startTalentYear(state: GameState): GameState {
  const t = state.talent
  if (t.year >= state.clock.leagueYear) return state
  const rng = createRng(state.rngState)
  const year = state.clock.leagueYear

  const trend = expectedBaseline(year) - expectedBaseline(t.year)
  const athleticBaseline = r2(
    Math.max(1, t.athleticBaseline + trend + ATHLETIC_BASELINE.reversion * (expectedBaseline(year) - t.athleticBaseline) + rng.normal(0, ATHLETIC_BASELINE.noise)),
  )

  // Last year's attractiveness, against the same career at normal pay, sets where participation is heading.
  const P = PARTICIPATION
  const table = expectedParticipation(year)
  const pull = P.attractivenessEffect * (t.measures.careerAttractiveness - t.measures.normalAttractiveness)
  const target = clamp(table + pull, table * P.targetRange[0], table * P.targetRange[1])
  const participation = r2(clamp(
    t.participation + (table - expectedParticipation(t.year)) + P.reversion * (target - t.participation) + rng.normal(0, P.noise),
    0,
    100,
  ))

  const next = { year, athleticBaseline, participation, measures: computeMeasures(state, athleticBaseline, participation) }
  return { ...state, talent: { ...next, history: [...t.history, recordFor(state, next)] }, rngState: rng.state() }
}

/** Update the current year's history record with the outcome of people processing. */
export function updateTalentRecord(state: GameState, update: (r: TalentRecord) => Partial<TalentRecord>): GameState {
  const history = state.talent.history
  const last = history[history.length - 1]
  if (!last || last.year !== state.clock.leagueYear) return state
  return { ...state, talent: { ...state.talent, history: [...history.slice(0, -1), { ...last, ...update(last) }] } }
}
