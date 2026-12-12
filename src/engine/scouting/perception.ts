import { CAPABILITY_WEIGHTS, defenseRole, offenseRole } from '@/data/players'
import { optionRule } from '../rules/rules'
import { EVIDENCE, GAME_EVIDENCE, MEDICAL, ORG_VALUE, SCOUTING, SCOUTING_TECH, STAFF_VIEWS, STARTERS, STARTERS_TWO_PLATOON } from '@/data/scouting'
import type { GameState } from '@/types/game'
import type { Player, PlayerAttributes } from '@/types/people'
import type { Evaluator, FirstLook, OrganizationView, Perception, ScoutingState } from '@/types/scouting'
import { philosophyLocked } from '../league/teamSettings'
import { capabilities } from '../league/universe/ratings'
import { ageThresholds } from '../talent/thresholds'
import { createRng, type Rng } from '../util/rng'

// Perceptions (Player Attributes & Perceptions §4-§7). Actual attributes drive gameplay; these
// opinions drive personnel decisions, for AI franchises and the owner alike. Every look is the
// truth plus the evaluator's persistent bias plus limited-information noise; GM and Coach start
// from the scout's report (correlated errors on purpose) and add their own judgment.

const clamp = (v: number, lo = 1, hi = 100) => Math.min(hi, Math.max(lo, v))
const tenth = (v: number) => Math.round(v * 10) / 10
const roundBias = (b: Perception['bias']) => ({ pass: tenth(b.pass), run: tenth(b.run), character: tenth(b.character) })
const lerp = ([a, b]: [number, number], t: number) => a + (b - a) * Math.min(1, Math.max(0, t))
const today = (s: GameState) => s.clock.date

/** Deterministic randomness per look, so a view never depends on what else was evaluated first. */
export function lookRng(...parts: (string | number)[]): Rng {
  let h = 2166136261
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return createRng(h >>> 0)
}

/** Actual Pass and Run: offense and defense together while football is one-platoon (§3). */
export function actualPassRun(p: Pick<Player, 'position' | 'secondaryPosition' | 'attributes'>) {
  const c = capabilities(p)
  return { pass: (c.offensePass + c.defensePass) / 2, run: (c.offenseRun + c.defenseRun) / 2 }
}

const hasTech = (s: GameState, id: string) => !!s.events.completed[id]
const techFactor = <K extends keyof typeof SCOUTING_TECH, F extends keyof (typeof SCOUTING_TECH)[K]>(s: GameState, id: K, field: F) =>
  hasTech(s, id) ? (SCOUTING_TECH[id][field] as number) : 1

const headCoach = (s: GameState, teamId: string) => s.coaches.find((c) => c.teamId === teamId && c.role === 'HC')
const generalManager = (s: GameState, teamId: string) => s.gms.find((g) => g.teamId === teamId)

/** Who forms opinions at a franchise: the abstract scouting department always; GM and Coach when hired. */
export function evaluatorsOf(s: GameState, teamId: string): Evaluator[] {
  return ['scout', ...(generalManager(s, teamId) ? (['gm'] as const) : []), ...(headCoach(s, teamId) ? (['coach'] as const) : [])]
}

/** The view that drives roster decisions: the GM's, else the coach's, else the scouts'. */
export const deciderOf = (s: GameState, teamId: string): Evaluator =>
  generalManager(s, teamId) ? 'gm' : headCoach(s, teamId) ? 'coach' : 'scout'

const scoutingBudget = (s: GameState, teamId: string) => s.franchises.find((f) => f.id === teamId)?.settings.scoutingBudget ?? 0

/** 0-100 judgment of each evaluator. Coach from Development and Tactics (Jeff, Dec 9; until Coaching & GM). */
export function skillOf(s: GameState, teamId: string, who: Evaluator): number {
  if (who === 'scout') return SCOUTING.skill.low + SCOUTING.skill.range * Math.sqrt(scoutingBudget(s, teamId) / 100)
  if (who === 'gm') {
    const g = generalManager(s, teamId)
    return g ? (g.ratings.playerEvaluation + g.ratings.talentIdentification) / 2 : 40
  }
  const c = headCoach(s, teamId)
  return c ? (c.ratings.development + c.ratings.tactics) / 2 : 40
}

const accuracy = (s: GameState) => s.options.scoutingAccuracy || 1

const baseError = (certainty: number) => SCOUTING.errorBase + SCOUTING.errorRange * (1 - certainty / 100) ** 2

export function errorSd(s: GameState, certainty: number, preliminary = false): number {
  return (baseError(certainty) * (preliminary ? techFactor(s, 'SCOUT_STANDARD', 'preliminaryError') : 1)) / accuracy(s)
}

const biasSd = (s: GameState, skill: number) =>
  ((SCOUTING.biasBase + SCOUTING.biasRange * (1 - skill / 100)) * techFactor(s, 'ANALYTICS', 'bias')) / accuracy(s)

/** Attributes that matter for the player's roles, for reports (position relevance, §8). */
function relevantAttributes(p: Pick<Player, 'position' | 'secondaryPosition'>): (keyof PlayerAttributes)[] {
  const W = CAPABILITY_WEIGHTS
  const o = offenseRole(p)
  const d = defenseRole(p)
  const keys = new Set<keyof PlayerAttributes>()
  for (const w of [W.offenseRun[o], W.offensePass[o], W.defenseRun[d], W.defensePass[d]]) for (const k of Object.keys(w)) keys.add(k as keyof PlayerAttributes)
  return [...keys]
}

/** Relative strengths as the evaluator sees them, cached with the assessment (§8). */
function readStrengths(p: Player, sd: number, rng: Rng): Pick<Perception, 'strengths' | 'weakness'> {
  const keys = relevantAttributes(p)
  const seen = keys.map((k) => ({ k, v: p.attributes[k] + rng.normal(0, sd / 2) })).sort((a, b) => b.v - a.v)
  return { strengths: seen.slice(0, 2).map((x) => x.k), weakness: seen.at(-1)?.k ?? null }
}

function certaintyFor(level: number, p: Player, s: GameState, rng: Rng): number {
  const [lo, hi] = SCOUTING.levelCertainty[level]!
  const young = s.clock.leagueYear - p.birthYear < SCOUTING.youngAge ? SCOUTING.youngCertaintyPenalty : 0
  return Math.round(clamp(lo + rng.next() * (hi - lo) - young, 5, 95))
}

/** First-look inputs as they stand right now. */
export function currentFirstLook(s: GameState, teamId: string): FirstLook {
  const f = facilities(s, teamId) / 100
  return {
    date: today(s),
    scoutBiasSd: biasSd(s, skillOf(s, teamId, 'scout')),
    preliminaryErrorFactor: techFactor(s, 'SCOUT_STANDARD', 'preliminaryError') / accuracy(s),
    medicalSd: lerp(MEDICAL.error, f) * medicalTech(s),
    medicalCertainty: Math.round(clamp(lerp(MEDICAL.certainty, f) + MEDICAL.techCertainty * medicalTechCount(s), 5, 95)),
  }
}

/** This year's first-look inputs: frozen at the scouting year's start, or current before then. */
export function firstLook(s: GameState, teamId: string): FirstLook {
  const c = s.scouting.capacity[teamId]
  return c?.look && c.year === s.clock.leagueYear ? c.look : currentFirstLook(s, teamId)
}

/** The scouting department's first look: highly uncertain, never a default 50 (§4-§5). */
export function preliminaryScout(s: GameState, teamId: string, p: Player, look: FirstLook = firstLook(s, teamId)): Perception {
  const rng = lookRng(p.id, teamId, 'scout', 0)
  const sdBias = look.scoutBiasSd
  const bias = { pass: rng.normal(0, sdBias), run: rng.normal(0, sdBias), character: rng.normal(0, sdBias * SCOUTING.characterErrorScale) }
  const certainty = certaintyFor(0, p, s, rng)
  const sd = baseError(certainty) * look.preliminaryErrorFactor
  const truth = actualPassRun(p)
  return {
    pass: Math.round(clamp(truth.pass + bias.pass + rng.normal(0, sd))),
    run: Math.round(clamp(truth.run + bias.run + rng.normal(0, sd))),
    character: Math.round(clamp(p.character + bias.character + rng.normal(0, sd * SCOUTING.characterErrorScale))),
    certainty,
    level: 0,
    bias: roundBias(bias),
    date: look.date,
    ...readStrengths(p, sd, rng),
  }
}

/** A deeper look: a new observation combined with what was known, weighted by precision. Bias stays. */
export function deepen(s: GameState, teamId: string, p: Player, v: Perception): Perception {
  const level = Math.min(SCOUTING.levelCost.length - 1, v.level + 1)
  if (level === v.level) return v
  const rng = lookRng(p.id, teamId, 'scout', level, s.clock.leagueYear)
  const certainty = Math.max(v.certainty, certaintyFor(level, p, s, rng))
  const sdNew = errorSd(s, certainty)
  const sdOld = errorSd(s, v.certainty)
  const w = sdOld ** 2 / (sdOld ** 2 + sdNew ** 2)
  const truth = actualPassRun(p)
  const look = (old: number, actual: number, bias: number, scale = 1) => Math.round(clamp(old + w * (actual + bias + rng.normal(0, sdNew * scale) - old)))
  return {
    ...v,
    pass: look(v.pass, truth.pass, v.bias.pass),
    run: look(v.run, truth.run, v.bias.run),
    character: look(v.character, p.character, v.bias.character, SCOUTING.characterErrorScale),
    certainty,
    level,
    date: today(s),
    ...readStrengths(p, sdNew, rng),
  }
}

/** GM or Coach: the scouting report plus their own imperfect judgment, a little less sure (§6). */
export function staffView(s: GameState, teamId: string, p: Player, scout: Perception, who: 'gm' | 'coach'): Perception {
  const rng = lookRng(p.id, teamId, who)
  const sd = STAFF_VIEWS.ownBiasBase + STAFF_VIEWS.ownBiasRange * (1 - skillOf(s, teamId, who) / 100)
  const own = { pass: rng.normal(0, sd), run: rng.normal(0, sd), character: rng.normal(0, sd * SCOUTING.characterErrorScale) }
  return {
    ...scout,
    pass: Math.round(clamp(scout.pass + own.pass)),
    run: Math.round(clamp(scout.run + own.run)),
    character: Math.round(clamp(scout.character + own.character)),
    certainty: Math.round(scout.certainty * STAFF_VIEWS.certaintyShare),
    bias: roundBias({ pass: scout.bias.pass + own.pass, run: scout.bias.run + own.run, character: scout.bias.character + own.character }),
  }
}

const facilities = (s: GameState, teamId: string) => s.finances[teamId]?.policies.stadiumFacilities ?? 50
const medicalTech = (s: GameState) => Object.entries(MEDICAL.tech).reduce((t, [id, f]) => (hasTech(s, id) ? t * f : t), 1)
const medicalTechCount = (s: GameState) => Object.keys(MEDICAL.tech).filter((id) => hasTech(s, id)).length

/**
 * The shared medical view of Durability (§7): facilities and medical technology improve it. The
 * first look (salt 0) uses the year's frozen inputs; later check-ups use today's.
 */
export function medicalLook(s: GameState, teamId: string, p: Player, salt: string | number = 0) {
  const rng = lookRng(p.id, teamId, 'medical', salt)
  const look = salt === 0 ? firstLook(s, teamId) : currentFirstLook(s, teamId)
  return {
    durability: Math.round(clamp(p.attributes.durability + rng.normal(0, look.medicalSd))),
    medicalCertainty: look.medicalCertainty,
  }
}

/**
 * A first look that can be regenerated exactly instead of saved: an unsigned player's bare
 * preliminary report, with no deeper scouting and no staff opinion (Jeff, Dec 12: 13 of a 2026
 * league's 17 MB). Deeper reports and staff views carry information a regeneration wouldn't.
 */
export const isRegenerable = (v: OrganizationView, p: Pick<Player, 'teamId'>) =>
  p.teamId === null && !v.gm && !v.coach && (v.scout?.level ?? 0) === 0

/** A franchise's view of a player, creating the preliminary scout report and staff views it needs. */
export function viewFor(s: GameState, views: Record<string, OrganizationView>, teamId: string, p: Player, staff = false): OrganizationView {
  let v = views[p.id]
  if (!v) v = { scout: preliminaryScout(s, teamId, p), ...medicalLook(s, teamId, p) }
  if (!v.scout) v = { ...v, scout: preliminaryScout(s, teamId, p) }
  if (staff) {
    if (!v.gm && generalManager(s, teamId)) v = { ...v, gm: staffView(s, teamId, p, v.scout!, 'gm') }
    if (!v.coach && headCoach(s, teamId)) v = { ...v, coach: staffView(s, teamId, p, v.scout!, 'coach') }
  }
  return v
}

/** The perception to use for an evaluator, falling back to the scouting report. */
export const perceptionOf = (v: OrganizationView, who: Evaluator): Perception => v[who] ?? v.gm ?? v.coach ?? v.scout!

/** Weight of passing in this franchise's priorities: roster philosophy, nothing while passing is illegal. */
export function passWeight(s: GameState, teamId: string): number {
  if (philosophyLocked(s)) return 0
  const t = s.franchises.find((f) => f.id === teamId)?.settings
  if (!t) return 0.4
  return lerp(ORG_VALUE.passWeight, (t.offensivePhilosophy + t.defensivePhilosophy) / 200)
}

/** Perceived football capability under the franchise's pass/run priorities. */
export const perceivedCapability = (perc: Perception, pw: number) => perc.run * (1 - pw) + perc.pass * pw

/** Starters per position under the substitution rule in force: two platoons once substitution is unlimited. */
export const startersFor = (s: GameState) =>
  optionRule(s, 'SUBSTITUTION_RULE', 'No Re-entry') === 'Unlimited' ? STARTERS_TWO_PLATOON : STARTERS

/**
 * Organizational Value (§3): marginal usefulness to this franchise, from the evaluator's
 * perceptions, priorities, positional importance, depth, age, durability, Character and Fame.
 * Not ability, not salary. `depth` is his rank at the position (0 = best) when known.
 */
export function organizationalValue(s: GameState, teamId: string, p: Player, v: OrganizationView, who: Evaluator, depth?: number): number {
  const O = ORG_VALUE
  const perc = perceptionOf(v, who)
  let value = perceivedCapability(perc, passWeight(s, teamId)) * O.importance[p.position]
  const starters = startersFor(s)[p.position]
  if (depth !== undefined) value += depth < starters ? 0 : depth < starters * 2 ? O.backup : O.deep
  const age = s.clock.leagueYear - p.birthYear
  const th = ageThresholds(s, p.position)
  const future = ((s.franchises.find((f) => f.id === teamId)?.settings.winNowVsFuture ?? 50) - 50) / 50
  if (age < th.peak) value += (th.peak - age) * O.youthPerYear * future
  if (age > th.decline) value += (age - th.decline) * O.agePerYear
  value += (v.durability - O.durabilityNeutral) * O.durabilityPerPoint
  value += (perc.character - O.characterNeutral) * O.characterPerPoint
  value += p.fame * O.famePerPoint
  return value
}

/** Value of every player at a position on a roster, with depth, best first. Recalculated on demand (§3). */
export function rosterValues(s: GameState, teamId: string, players: Player[], views: Record<string, OrganizationView>, who: Evaluator) {
  const rough = players.map((p) => ({ p, base: organizationalValue(s, teamId, p, viewFor(s, views, teamId, p), who) })).sort((a, b) => b.base - a.base)
  return rough.map((x, i) => ({ p: x.p, value: organizationalValue(s, teamId, x.p, viewFor(s, views, teamId, x.p), who, i) }))
}

/** Season totals of realized execution from the game engine (StatLine perf* keys). */
export interface GameEvidence {
  perfOpp?: number
  perfExec?: number
  perfExp?: number
}

/**
 * End-of-season evidence on own players (§6; Jeff, Dec 11). Practice evidence reaches every
 * rostered player, independently of game participation. Game evidence comes from actual play
 * opportunities and realized performance: the more he played, the more it counts, and what the
 * staff see is his ability through that season's realized execution (good or bad luck included),
 * read imperfectly. Weights are PROVISIONAL (EVIDENCE, GAME_EVIDENCE in data/scouting.ts); the
 * displayed performance grade is a separate, unfinished design.
 */
export function seasonEvidence(s: GameState, teamId: string, p: Player, v: OrganizationView, game?: GameEvidence): OrganizationView {
  const rng = lookRng(p.id, teamId, 'evidence', s.clock.leagueYear)
  const truth = actualPassRun(p)
  const sd = EVIDENCE.sd * techFactor(s, 'FILM', 'evidence')
  const update = (perc: Perception | undefined, toward: { pass: number; run: number; character: number }, share: number, extra = 0): Perception | undefined => {
    if (!perc || share <= 0) return perc
    const w = (EVIDENCE.weightBase + EVIDENCE.weightRange * (1 - perc.certainty / 100) + extra) * share
    // Interpreted, not seen directly: half the evaluator's bias colors the evidence.
    const move = (old: number, x: number, b: number) => Math.round(clamp(old + w * (x + b / 2 - old)))
    return {
      ...perc,
      pass: move(perc.pass, toward.pass, perc.bias.pass),
      run: move(perc.run, toward.run, perc.bias.run),
      character: move(perc.character, toward.character, perc.bias.character),
      certainty: Math.min(EVIDENCE.certaintyCap, Math.round(perc.certainty + EVIDENCE.certaintyGain * share)),
      date: today(s),
    }
  }
  const practice = { pass: truth.pass + rng.normal(0, sd), run: truth.run + rng.normal(0, sd), character: p.character + rng.normal(0, sd) }
  let coach = update(v.coach, practice, GAME_EVIDENCE.practiceShare)
  const opps = game?.perfOpp ?? 0
  if (opps > 0) {
    const luck = ((game!.perfExec ?? 0) - (game!.perfExp ?? 0)) / opps
    const exposure = opps / (opps + GAME_EVIDENCE.halfExposure)
    const seen = { pass: truth.pass + luck + rng.normal(0, sd), run: truth.run + luck + rng.normal(0, sd), character: p.character + rng.normal(0, sd) }
    coach = update(coach, seen, exposure)
  }
  const gmToward = coach ? { pass: coach.pass, run: coach.run, character: coach.character } : practice
  const gm = update(v.gm, gmToward, 1, coach ? EVIDENCE.gmFromCoach - EVIDENCE.weightBase : 0)
  const med = medicalLook(s, teamId, p, s.clock.leagueYear)
  return {
    ...v,
    ...(coach ? { coach } : {}),
    ...(gm ? { gm } : {}),
    durability: Math.round(v.durability + MEDICAL.checkup * (med.durability - v.durability)),
    medicalCertainty: Math.max(v.medicalCertainty, med.medicalCertainty),
  }
}

/**
 * After an injury, recovery or setback (§7): the shared medical view updates in proportion (not a
 * reroll); football opinions stay put but lose certainty by how serious it could be, so later
 * evidence can revise them more readily. Medical clearance doesn't restore it. Ready for the sim.
 */
export function reassessAfterInjury(s: GameState, teamId: string, p: Player, v: OrganizationView, severity: number): OrganizationView {
  const med = medicalLook(s, teamId, p, `injury-${today(s)}`)
  const lose = (perc?: Perception) => (perc ? { ...perc, certainty: Math.max(5, Math.round(perc.certainty - MEDICAL.injuryCertaintyLoss * severity)) } : perc)
  return {
    ...v,
    scout: lose(v.scout),
    gm: lose(v.gm),
    coach: lose(v.coach),
    durability: Math.round(v.durability + 0.5 * (med.durability - v.durability)),
  }
}

export const emptyScouting = (): ScoutingState => ({ views: {}, capacity: {} })

/**
 * Keep views sparse (storage grows with the league): drop people who left the game, bare
 * preliminary reports on other franchises' players, which nothing relies on, and bare first looks
 * at unsigned players, which regenerate exactly from the year's frozen inputs (`isRegenerable`).
 * Deeper evaluations, staff opinions and the franchise's own players are kept.
 */
export function pruneViews(s: GameState, views: ScoutingState['views']): ScoutingState['views'] {
  const team = new Map(s.players.map((p) => [p.id, p]))
  const out: ScoutingState['views'] = {}
  for (const f of s.franchises) {
    const mine = views[f.id] ?? {}
    out[f.id] = Object.fromEntries(
      Object.entries(mine).filter(([id, v]) => {
        const p = team.get(id)
        if (!p) return false
        if (p.teamId === f.id) return true
        if (p.teamId === null) return !isRegenerable(v, p)
        return !!v.gm || !!v.coach || (v.scout?.level ?? 0) > 0
      }),
    )
  }
  return out
}
