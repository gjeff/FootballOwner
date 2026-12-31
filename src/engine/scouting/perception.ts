import { CAPABILITY_WEIGHTS, DEFENSE_ROLE_OF, OFFENSE_ROLE_OF } from '@/data/players'
import { optionRule } from '../rules/rules'
import { EVIDENCE, EXPOSURE, MEDICAL, NOT_REPORTED, ORG_VALUE, SCOUTING, SCOUTING_TECH, STARTERS, STARTERS_TWO_PLATOON } from '@/data/scouting'
import { GM_EFFECTS, STAFF_LOOK } from '@/data/staff'
import { keyedRng, sideFactor, sideOfPosition } from '../staff/staff'
import { isOnePlatoon } from '../league/positions'
import { TEAM_SETTINGS_DEFAULTS } from '@/data/teamSettings'
import { unitSkill } from '../staff/effects'
import type { GameState } from '@/types/game'
import type { Player, PlayerAttributes } from '@/types/people'
import type { Evaluator, FirstLook, OrganizationView, Perception, ScoutingState } from '@/types/scouting'
import { baselineTeamSettings } from '../league/defaults'
import { philosophyLocked } from '../league/teamSettings'
import { capabilities } from '../league/universe/ratings'
import { expectedGrowth, learningLeft } from '../league/universe/development'
import { ageThresholds } from '../talent/thresholds'
import { easeTop } from '../util/ease'
import type { StatLine } from '../sim/types'
import { createRng, type Rng } from '../util/rng'

// Perceptions (Player Attributes & Perceptions §4-§7). Actual attributes drive gameplay; these
// opinions drive personnel decisions, for AI franchises and the owner alike. Every look is the
// truth plus the evaluator's persistent bias plus limited-information noise. The coaches form
// their own view of their players in practice; the GM combines his own look with the scouting
// and coaching reports he reads (General Management & Coaching §4.1, §5.1): each keeps his own
// bias, so combining them never converges on the truth.

const clamp = (v: number, lo = 1, hi = 100) => Math.min(hi, Math.max(lo, v))
/** A perceived rating: eased toward 100 at the top, so uncertain looks at the best players don't all read 100. */
const seen = (v: number) => clamp(easeTop(v, SCOUTING.easeAbove))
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

/**
 * 0-100 judgment of each evaluator: the scouting department from its budget; the GM's Player
 * Evaluation and the coaching staff's combined Player Evaluation (§4.1, §5.1, §6), each tilted by
 * specialty toward the player's side of the ball when a player is given.
 */
export function skillOf(s: GameState, teamId: string, who: Evaluator, p?: Pick<Player, 'position'>): number {
  if (who === 'scout') return SCOUTING.skill.low + SCOUTING.skill.range * Math.sqrt(scoutingBudget(s, teamId) / 100)
  const side = p ? sideOfPosition(p.position) : null
  if (who === 'gm') {
    const g = generalManager(s, teamId)
    return g ? Math.min(100, g.ratings.evaluation * sideFactor(g.specialty, side)) : 40
  }
  return headCoach(s, teamId) ? Math.min(100, unitSkill(s, teamId, 'evaluation', side)) : 40
}

const accuracy = (s: GameState) => s.options.scoutingAccuracy || 1

const baseError = (certainty: number) => SCOUTING.errorBase + SCOUTING.errorRange * (1 - certainty / 100) ** 2

/** The certainty that goes with an error, the other way round. */
const certaintyAt = (sd: number) => Math.round(clamp(100 * (1 - Math.sqrt(Math.max(0, sd - SCOUTING.errorBase) / SCOUTING.errorRange)), 5, 95))

/** Two independent readings together: how sure, and how much the new one counts. */
const combine = (sd: number, seen: number) => { const w = sd ** 2 / (sd ** 2 + seen ** 2); return { sd: Math.sqrt(1 - w) * sd, w } }
/** Another year on, he may have changed. */
const yearOn = (sd: number) => Math.hypot(sd, EVIDENCE.change)

/** How much of a player a season showed, 0 to 1. */
function exposure(line: { regular: StatLine; post: StatLine }, position: Player['position']): number {
  const n = (k: keyof StatLine) => (line.regular[k] ?? 0) + (line.post[k] ?? 0)
  const kicks = position === 'K' ? n('fga') + n('convKickAtt') : position === 'P' ? n('punts') : 0
  if (kicks) return kicks / (kicks + EXPOSURE.halfKicks)
  const plays = n('perfOpp')
  return plays / (plays + EXPOSURE.half)
}

const outsideSd = (s: GameState, share: number) => (EVIDENCE.outside * techFactor(s, 'FILM', 'evidence')) / Math.sqrt(share)

/**
 * How far off anyone in football could be about him, starting from a first look, after the seasons
 * he has played (Jeff, Dec 31): a ten-year starter's play is there for every club to see, and a
 * career backup stays a mystery. This year's play counts once the year is over.
 */
function afterCareer(s: GameState, p: Player, first: number): number {
  const lines = (s.stats.players[p.id] ?? []).filter((x) => x.year < s.clock.leagueYear)
  let sd = first
  for (let i = lines.length; i < p.seasons; i++) sd = combine(yearOn(sd), outsideSd(s, EXPOSURE.unrecorded)).sd
  for (const x of lines) {
    const share = exposure(x, p.position)
    sd = share > 0 ? combine(yearOn(sd), outsideSd(s, share)).sd : yearOn(sd)
  }
  return Math.min(first, sd)
}

/** The part of an evaluator's bias left once a player is this well known. */
const biasLeft = (sd: number) => Math.min(1, sd / SCOUTING.biasFullAt)

export function errorSd(s: GameState, certainty: number, preliminary = false): number {
  return (baseError(certainty) * (preliminary ? techFactor(s, 'SCOUT_STANDARD', 'preliminaryError') : 1)) / accuracy(s)
}

const biasSd = (s: GameState, skill: number) =>
  ((SCOUTING.biasBase + SCOUTING.biasRange * (1 - skill / 100)) * techFactor(s, 'ANALYTICS', 'bias')) / accuracy(s)

/**
 * Attributes a report on him may mention (position relevance, §8): only the jobs he really has.
 * The fallback role a one-way player gets on the other side is left out, or a cornerback is
 * marked down for his pass blocking and a quarterback for his tackling (Jeff, Dec 28).
 */
function relevantAttributes(p: Pick<Player, 'position' | 'secondaryPosition'>): (keyof PlayerAttributes)[] {
  const W = CAPABILITY_WEIGHTS
  const keys = new Set<keyof PlayerAttributes>()
  for (const position of [p.position, p.secondaryPosition]) {
    if (!position) continue
    const o = OFFENSE_ROLE_OF[position]
    const d = DEFENSE_ROLE_OF[position]
    const sets = [...(o ? [W.offenseRun[o], W.offensePass[o]] : []), ...(d ? [W.defenseRun[d], W.defensePass[d]] : [])]
    for (const w of sets) for (const k of Object.keys(w) as (keyof PlayerAttributes)[]) if (!NOT_REPORTED[position]?.includes(k)) keys.add(k)
  }
  return [...keys]
}

/** Relative strengths as the evaluator sees them, cached with the assessment (§8). */
function readStrengths(p: Player, sd: number, rng: Rng): Pick<Perception, 'strengths' | 'weakness'> {
  const keys = relevantAttributes(p)
  const seen = keys.map((k) => ({ k, v: p.attributes[k] + rng.normal(0, sd / 2) })).sort((a, b) => b.v - a.v)
  // A kicker has only two skills to talk about: one is his strength, the other his weakness.
  return { strengths: seen.slice(0, Math.min(2, seen.length - 1)).map((x) => x.k), weakness: seen.at(-1)?.k ?? null }
}

/**
 * What to say about him in the job(s) given. The strengths kept with an assessment are used when
 * they all belong to those jobs; otherwise (an older save, or one side of a two-way player) they
 * are read again, with a draw that stays the same however often the screen is opened.
 */
export function reportedSkills(s: GameState, teamId: string, who: Evaluator, p: Player, perc: Perception): Perception {
  const keys = relevantAttributes(p)
  if ([...perc.strengths, ...(perc.weakness ? [perc.weakness] : [])].every((k) => keys.includes(k)) && !(perc.weakness && perc.strengths.includes(perc.weakness))) return perc
  return { ...perc, ...readStrengths(p, errorSd(s, perc.certainty), lookRng(p.id, teamId, `report-${who}-${p.position}`, s.clock.leagueYear)) }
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
  const first = certaintyFor(0, p, s, lookRng(p.id, teamId, 'scout-certainty', 0))
  const known = afterCareer(s, p, baseError(first))
  const certainty = certaintyAt(known)
  const sdBias = look.scoutBiasSd * biasLeft(known)
  const bias = { pass: rng.normal(0, sdBias), run: rng.normal(0, sdBias), character: rng.normal(0, sdBias * SCOUTING.characterErrorScale) }
  const sd = baseError(certainty) * look.preliminaryErrorFactor
  const truth = actualPassRun(p)
  return {
    pass: Math.round(seen(truth.pass + bias.pass + rng.normal(0, sd))),
    run: Math.round(seen(truth.run + bias.run + rng.normal(0, sd))),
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
  const look = (old: number, actual: number, bias: number, scale = 1) => {
    const now = actual + bias + rng.normal(0, sdNew * scale)
    return Math.round(clamp(old + w * ((scale === 1 ? easeTop(now, SCOUTING.easeAbove) : now) - old)))
  }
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

/** Persistent bias of a GM's or coaching staff's own look, by skill. Large enough to matter over a season (Jeff, Dec 13). */
const staffBiasSd = (s: GameState, skill: number) =>
  ((STAFF_LOOK.biasBase + STAFF_LOOK.biasRange * (1 - skill / 100)) * techFactor(s, 'ANALYTICS', 'bias')) / accuracy(s)

/** One evaluator's own look: the truth, his persistent bias for this player, and limited-information noise. */
function ownLook(s: GameState, teamId: string, p: Player, who: 'gm' | 'coach', evaluatorId: string, band: [number, number]): Perception {
  const rng = lookRng(p.id, teamId, who, evaluatorId)
  // He has seen the man play before he ever coached or signed him.
  const known = afterCareer(s, p, baseError(lerp(band, lookRng(p.id, teamId, `${who}-certainty`, evaluatorId).next())))
  const certainty = certaintyAt(known)
  const sdBias = staffBiasSd(s, skillOf(s, teamId, who, p)) * biasLeft(known)
  const bias = { pass: rng.normal(0, sdBias), run: rng.normal(0, sdBias), character: rng.normal(0, sdBias * SCOUTING.characterErrorScale) }
  const sd = errorSd(s, certainty)
  const truth = actualPassRun(p)
  return {
    pass: Math.round(seen(truth.pass + bias.pass + rng.normal(0, sd))),
    run: Math.round(seen(truth.run + bias.run + rng.normal(0, sd))),
    character: Math.round(clamp(p.character + bias.character + rng.normal(0, sd * SCOUTING.characterErrorScale))),
    certainty,
    level: 0,
    bias: roundBias(bias),
    date: today(s),
    ...readStrengths(p, sd, rng),
  }
}

/**
 * The coaching staff's view of one of their own players (§5.1): from practice and games, not the
 * scouting report, so it doesn't depend on the scouting budget. A new head coach sees with fresh eyes.
 */
export function coachLook(s: GameState, teamId: string, p: Player): Perception {
  return ownLook(s, teamId, p, 'coach', headCoach(s, teamId)?.id ?? '', STAFF_LOOK.coachCertainty)
}

/**
 * The GM's view (§4.1): his own look combined with the scouting report and, for his own players,
 * the coaches' view, without simply adopting either. Every bias carries into the result.
 */
export function gmLook(s: GameState, teamId: string, p: Player, scout: Perception, coach?: Perception): Perception {
  const own = ownLook(s, teamId, p, 'gm', generalManager(s, teamId)?.id ?? '', STAFF_LOOK.gmCertainty)
  const W = STAFF_LOOK.gmOwn
  const parts: [Perception, number][] = coach
    ? [[own, W.withCoach], [coach, W.coach], [scout, W.scout]]
    : [[own, W.external], [scout, 1 - W.external]]
  const mix = (f: (x: Perception) => number) => parts.reduce((t, [x, w]) => t + w * f(x), 0)
  return {
    ...own,
    pass: Math.round(clamp(mix((x) => x.pass))),
    run: Math.round(clamp(mix((x) => x.run))),
    character: Math.round(clamp(mix((x) => x.character))),
    certainty: Math.round(mix((x) => x.certainty)),
    level: scout.level,
    bias: roundBias({ pass: mix((x) => x.bias.pass), run: mix((x) => x.bias.run), character: mix((x) => x.bias.character) }),
  }
}

/** The GM or coaching staff's view for a player, as it would be formed now. */
export function staffView(s: GameState, teamId: string, p: Player, scout: Perception, who: 'gm' | 'coach', coach?: Perception): Perception {
  return who === 'coach' ? coachLook(s, teamId, p) : gmLook(s, teamId, p, scout, coach)
}

/**
 * A new GM or head coach has his own opinions (§3): the franchise's views from that evaluator
 * are dropped and formed again, for its own players and (the GM) anyone scouted past a first look.
 */
export function rebuildStaffViews(s: GameState, teamId: string, who: 'gm' | 'coach'): GameState {
  const mine = s.scouting.views[teamId]
  if (!mine) return s
  const out: Record<string, OrganizationView> = {}
  const byId = new Map(s.players.map((p) => [p.id, p]))
  for (const [id, v] of Object.entries(mine)) {
    const rest = { ...v }
    delete rest[who]
    if (who === 'coach') delete rest.gm // the GM's view read the old coaches' reports
    const p = byId.get(id)
    out[id] = !p ? rest : p.teamId === teamId ? viewFor(s, { [id]: rest }, teamId, p, true) : withExternalGm(s, teamId, p, rest)
  }
  return { ...s, scouting: { ...s.scouting, views: { ...s.scouting.views, [teamId]: out } } }
}

/** The GM's view of another club's or an unsigned player once the scouts have looked past the first report (Jeff, Dec 13). */
function withExternalGm(s: GameState, teamId: string, p: Player, v: OrganizationView): OrganizationView {
  if (!v.scout || v.scout.level < 1 || !generalManager(s, teamId)) return v
  return { ...v, gm: gmLook(s, teamId, p, v.scout) }
}

/** After the scouts look deeper, the GM reads the new report (his own look and bias stay). */
export const refreshExternalGm = (s: GameState, teamId: string, p: Player, v: OrganizationView) => withExternalGm(s, teamId, p, v)

/** Facilities Quality (training and medical facilities included): the combined quality supplies this input (Stadium & Facilities §7). */
const facilities = (s: GameState, teamId: string) => s.finances[teamId]?.stadium.quality ?? 50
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
    if (!v.coach && headCoach(s, teamId)) v = { ...v, coach: coachLook(s, teamId, p) }
    if (!v.gm && generalManager(s, teamId)) v = { ...v, gm: gmLook(s, teamId, p, v.scout!, v.coach) }
  } else if (!v.gm) {
    v = withExternalGm(s, teamId, p, v)
  }
  return v
}

/** The perception to use for an evaluator, falling back to the scouting report. */
export const perceptionOf = (v: OrganizationView, who: Evaluator): Perception => v[who] ?? v.gm ?? v.coach ?? v.scout!

/**
 * How far each position's ratings sit from the rest (Jeff, Dec 29: the draft lists were all
 * quarterbacks, backs and receivers). Pass and Run read different skills at each position, so equally good
 * starters at two positions could rate 10 points apart, and every list that compares positions
 * took that for ability. This is what to add so that an average starter is worth the same
 * anywhere; what a position means to winning is counted on its own.
 *
 * It also keeps a philosophy to its own side of the ball: a pass-first owner rates receivers above
 * backs, but his offense as a whole isn't worth more than his defense for it (that is Team
 * Philosophy's job). Before, the more he leaned to the pass, the fewer defenders he was offered.
 *
 * Formed once per League Year from everyone in football, like the priors below, so signings don't
 * move it.
 */
interface Levels { all: number; starters: Map<Player['position'], { n: number; pass: number; run: number }> }
const levels = new WeakMap<object, Map<number, Levels>>()
const blend = (x: { pass: number; run: number }, pw: number) => x.run * (1 - pw) + x.pass * pw
/** The pass weight a league-default owner would have this year. */
const usualPassWeight = (s: GameState) => (philosophyLocked(s) ? 0 : lerp(ORG_VALUE.passWeight, baselineTeamSettings(s.clock.leagueYear).offensivePhilosophy / 100))

function leagueLevels(s: GameState): Levels {
  const byYear = levels.get(s.league) ?? new Map<number, Levels>()
  levels.set(s.league, byYear)
  const hit = byYear.get(s.clock.leagueYear)
  if (hit) return hit
  const pw = usualPassWeight(s)
  const seenAt = new Map<Player['position'], { pass: number; run: number }[]>()
  for (const p of s.players) seenAt.set(p.position, [...(seenAt.get(p.position) ?? []), actualPassRun(p)])
  const count = startersFor(s)
  const starters: Levels['starters'] = new Map()
  for (const [pos, xs] of seenAt) {
    const best = xs.sort((a, b) => blend(b, pw) - blend(a, pw)).slice(0, count[pos] * s.franchises.length)
    if (best.length) starters.set(pos, { n: count[pos], pass: best.reduce((t, x) => t + x.pass, 0) / best.length, run: best.reduce((t, x) => t + x.run, 0) / best.length })
  }
  const xs = [...starters.values()]
  const out = { all: xs.reduce((t, x) => t + x.n * blend(x, pw), 0) / Math.max(1, xs.reduce((t, x) => t + x.n, 0)), starters }
  byYear.set(s.clock.leagueYear, out)
  return out
}

export function positionLevel(s: GameState, teamId: string, position: Player['position']): number {
  // One-platoon players all play both ways, so their ratings already read the same skills.
  if (isOnePlatoon(s)) return 0
  const { all, starters } = leagueLevels(s)
  const own = starters.get(position)
  if (!own) return 0
  const [usual, pw] = [usualPassWeight(s), passWeight(s, teamId, position)]
  const unit = [...starters].filter(([pos]) => sideOfPosition(pos) === sideOfPosition(position)).map(([, x]) => x)
  const drift = unit.reduce((t, x) => t + x.n * (blend(x, pw) - blend(x, usual)), 0) / unit.reduce((t, x) => t + x.n, 0)
  return all - blend(own, usual) - drift
}

/**
 * Weight of passing in this franchise's priorities: roster philosophy, nothing while passing is
 * illegal. Each side has its own (Jeff, Dec 18): an offensive player by the offensive philosophy,
 * a defender by the defensive one. Kickers, one-platoon players and the scouting department's
 * overall priorities (no position) use both.
 */
export function passWeight(s: GameState, teamId: string, position?: Player['position']): number {
  if (philosophyLocked(s)) return 0
  const t = s.franchises.find((f) => f.id === teamId)?.settings
  if (!t) return 0.4
  const side = position && !isOnePlatoon(s) ? sideOfPosition(position) : null
  const lean = side === 'offense' ? t.offensivePhilosophy : side === 'defense' ? t.defensivePhilosophy : (t.offensivePhilosophy + t.defensivePhilosophy) / 2
  return lerp(ORG_VALUE.passWeight, lean / 100)
}

/**
 * Team Philosophy (Offense / Defense / Special Teams) as a strong soft priority (Jeff, Dec 18;
 * Player Acquisition §2): a multiplier on a player's football value by his unit's share against
 * the league default. One-platoon players play both ways, so only kickers are weighed then.
 */
export function unitWeight(s: GameState, teamId: string, position: Player['position']): number {
  const t = s.franchises.find((f) => f.id === teamId)?.settings
  if (!t) return 1
  const side = sideOfPosition(position)
  if (side && isOnePlatoon(s)) return 1
  const key = side === 'offense' ? 'offense' : side === 'defense' ? 'defense' : 'specialTeams'
  const share = t.allocation[key]
  const base = TEAM_SETTINGS_DEFAULTS.allocation[key]
  const { min, max } = ORG_VALUE.unitWeight
  return share <= base ? lerp([min, 1], base > 0 ? share / base : 1) : lerp([1, max], (share - base) / Math.max(1, 100 - base))
}

/**
 * The typical player at each position (mean and spread of actual Pass and Run): a statistical
 * prior, nobody's rating. This year's rookies have their own (Jeff, Dec 28: measured against
 * veterans, every unknown rookie looked like a solid professional). Formed once per League Year (cached on the league, which outlives the
 * many player arrays a market run makes); a year's signings don't change what is typical.
 */
const isRookie = (s: GameState, p: Player) => p.entryYear === s.clock.leagueYear
const PRIOR_MINIMUM = 3
const priors = new WeakMap<object, Map<string, { pass: number; run: number; sd: number }>>()
function positionPrior(s: GameState, position: Player['position'], rookies: boolean) {
  const byPos = priors.get(s.league) ?? new Map<string, { pass: number; run: number; sd: number }>()
  priors.set(s.league, byPos)
  const key = `${s.clock.leagueYear}:${position}:${rookies}`
  const hit = byPos.get(key)
  if (hit) return hit
  const group = s.players.filter((p) => p.position === position && isRookie(s, p) === rookies)
  // Too few of them to say what is typical: everyone at the position.
  const xs = (group.length >= PRIOR_MINIMUM ? group : s.players.filter((p) => p.position === position)).map(actualPassRun)
  const n = Math.max(1, xs.length)
  const pass = xs.reduce((t, x) => t + x.pass, 0) / n
  const run = xs.reduce((t, x) => t + x.run, 0) / n
  const variance = xs.reduce((t, x) => t + ((x.pass - pass) ** 2 + (x.run - run) ** 2) / 2, 0) / n
  const out = { pass, run, sd: Math.max(1, Math.sqrt(variance)) }
  byPos.set(key, out)
  return out
}

/**
 * What the evaluator expects of a player (Player Acquisition §2: expected outcomes): his
 * perception pulled toward the typical player at the position by how unsure it is. Uncertain
 * players above the norm come down and those below it come up; well-known players barely move.
 */
export function expectedPerception(s: GameState, p: Player, perc: Perception): { pass: number; run: number; weight: number } {
  const prior = positionPrior(s, p.position, isRookie(s, p))
  const err = errorSd(s, perc.certainty)
  const weight = Math.max(ORG_VALUE.shrinkMinWeight, prior.sd ** 2 / (prior.sd ** 2 + err ** 2))
  return { pass: prior.pass + weight * (perc.pass - prior.pass), run: prior.run + weight * (perc.run - prior.run), weight }
}

/** Perceived football capability under the franchise's pass/run priorities. */
export const perceivedCapability = (perc: Perception, pw: number) => perc.run * (1 - pw) + perc.pass * pw

/** Starters per position under the substitution rule in force: two platoons once substitution is unlimited. */
export const startersFor = (s: GameState) =>
  optionRule(s, 'SUBSTITUTION_RULE', 'No Re-entry') === 'Unlimited' ? STARTERS_TWO_PLATOON : STARTERS

/**
 * STAND-IN for Roster Management (General Management & Coaching §4.4) until Player Acquisition:
 * each GM's hidden positional valuations err from the league's positional importance, less with
 * better Roster Management. Fixed per GM for now; rule-change adaptation comes with that design.
 */
export function gmPositionalView(s: GameState, teamId: string, position: Player['position']): number {
  const g = generalManager(s, teamId)
  if (!g) return 1
  const sd = GM_EFFECTS.positionalErrorSd * (1 - g.ratings.rosterManagement / 100)
  return 1 + keyedRng(g.id, 'positional', position).normal(0, sd)
}

/**
 * Organizational Value (§3): marginal usefulness to this franchise, from the evaluator's
 * perceptions, priorities, positional importance, depth, age, durability, Character and Fame.
 * Not ability, not salary. `depth` is his rank at the position (0 = best) when known.
 */
export function organizationalValue(s: GameState, teamId: string, p: Player, v: OrganizationView, who: Evaluator, depth?: number): number {
  return valueParts(s, teamId, p, v, who, depth).total
}

/** Organizational Value taken apart, for the Roster Lab (dev): every term that goes into it, and their sum. */
export interface ValueParts {
  pass: number
  run: number
  certainty: number
  /** Share of the perception kept after pulling it toward the typical player (1 = taken as seen). */
  expect: number
  /** Weight of Pass in the capability blend. */
  passWeight: number
  /** Expected capability under that blend, on the scale all positions share (positionLevel). */
  capability: number
  /** League positional importance × the GM's own positional view. */
  position: number
  /** Team Philosophy weight for his unit. */
  unit: number
  /** capability × position × unit. */
  football: number
  depth: number
  age: number
  durability: number
  character: number
  fame: number
  total: number
}

/** How much of a young player's likely growth counts for this franchise, by Win Now/Future. */
function growthShare(s: GameState, teamId: string): number {
  const [now, even, future] = ORG_VALUE.growthShare
  const t = (s.franchises.find((f) => f.id === teamId)?.settings.winNowVsFuture ?? 50) / 50
  return t <= 1 ? lerp([now, even], t) : lerp([even, future], t - 1)
}

export function valueParts(s: GameState, teamId: string, p: Player, v: OrganizationView, who: Evaluator, depth?: number): ValueParts {
  const O = ORG_VALUE
  const perc = perceptionOf(v, who)
  const pw = passWeight(s, teamId, p.position)
  const expected = expectedPerception(s, p, perc)
  const capability = perceivedCapability({ ...perc, pass: expected.pass, run: expected.run }, pw)
  const position = O.importance[p.position] * (who === 'gm' ? gmPositionalView(s, teamId, p.position) : 1)
  const unit = unitWeight(s, teamId, p.position)
  const level = positionLevel(s, teamId, p.position)
  const football = (capability + level) * position * unit
  const starters = startersFor(s)[p.position]
  const depthAdj = depth === undefined ? 0 : depth < starters ? 0 : depth < starters * 2 ? O.backup : O.deep
  const years = s.clock.leagueYear - p.birthYear
  const th = ageThresholds(s, p.position)
  const growing = Math.min(O.growthYears, Math.max(th.peak - years, learningLeft(p)))
  const youth = growing > 0 ? expectedGrowth(capability, perc.character, growing) * growthShare(s, teamId) : 0
  const old = years > th.decline ? (years - th.decline) * O.agePerYear : 0
  const durability = (v.durability - O.durabilityNeutral) * O.durabilityPerPoint
  const character = (perc.character - O.characterNeutral) * O.characterPerPoint
  const fame = p.fame * O.famePerPoint
  // Summed in the original order, so values are unchanged to the last bit.
  let total = football
  if (depth !== undefined) total += depthAdj
  if (youth) total += youth
  if (old) total += old
  total += durability
  total += character
  total += fame
  return {
    pass: perc.pass, run: perc.run, certainty: perc.certainty, expect: expected.weight, passWeight: pw, capability: capability + level, position, unit, football,
    depth: depthAdj, age: youth + old, durability, character, fame, total,
  }
}

/** Value of every player at a position on a roster, with depth, best first. Recalculated on demand (§3). */
export function rosterValues(s: GameState, teamId: string, players: Player[], views: Record<string, OrganizationView>, who: Evaluator) {
  const rough = players.map((p) => ({ p, base: organizationalValue(s, teamId, p, viewFor(s, views, teamId, p), who) })).sort((a, b) => b.base - a.base)
  return rough.map((x, i) => ({ p: x.p, value: organizationalValue(s, teamId, x.p, viewFor(s, views, teamId, x.p), who, i) }))
}

/** An opinion after another year of watching him from `from` points away. What he sees is colored by what is left of his bias. */
function learn(perc: Perception, seen: { pass: number; run: number; character: number }, from: number): Perception {
  const before = yearOn(baseError(perc.certainty))
  const { sd, w } = combine(before, from)
  const left = Math.min(1, sd / baseError(perc.certainty))
  const bias = roundBias({ pass: perc.bias.pass * left, run: perc.bias.run * left, character: perc.bias.character * left })
  const move = (old: number, x: number, b: number) => Math.round(clamp(old + w * (x + b - old)))
  return { ...perc, pass: move(perc.pass, seen.pass, bias.pass), run: move(perc.run, seen.run, bias.run), character: move(perc.character, seen.character, bias.character), certainty: certaintyAt(sd), bias }
}

type SeasonPlay = { regular: StatLine; post: StatLine }

/** What a season's play showed someone who could be off by `sd`: his real ability through how he actually performed, luck included. */
function performance(p: Player, line: SeasonPlay | undefined, sd: number, rng: Rng) {
  const n = (k: keyof StatLine) => (line?.regular[k] ?? 0) + (line?.post[k] ?? 0)
  const luck = n('perfOpp') > 0 ? (n('perfExec') - n('perfExp')) / n('perfOpp') : 0
  const truth = actualPassRun(p)
  return { pass: truth.pass + luck + rng.normal(0, sd), run: truth.run + luck + rng.normal(0, sd), character: p.character + rng.normal(0, sd * SCOUTING.characterErrorScale) }
}

/**
 * The season as seen from outside (Jeff, Dec 31): other clubs' scouts, and a club's own scouting
 * department, learn from what a player did in games. One who didn't play is a year harder to place.
 */
export function outsideEvidence(s: GameState, teamId: string, p: Player, v: OrganizationView, line?: SeasonPlay): OrganizationView {
  if (!v.scout) return v
  const share = line ? exposure(line, p.position) : 0
  if (!share) return { ...v, scout: { ...v.scout, certainty: Math.min(v.scout.certainty, certaintyAt(yearOn(baseError(v.scout.certainty)))) } }
  const from = outsideSd(s, share)
  const scout = { ...learn(v.scout, performance(p, line, from / accuracy(s), lookRng(p.id, teamId, 'outside', s.clock.leagueYear)), from), date: today(s) }
  return p.teamId !== teamId && v.gm ? { ...v, scout, gm: gmLook(s, teamId, p, scout) } : { ...v, scout }
}

/**
 * End-of-season evidence on own players (§6; Jeff, Dec 11 and 31). Practice reaches every rostered
 * player; games count for as much as he played, and show his ability through how he actually did.
 * The coaches see both, the GM goes largely by his coaches, and the scouts watch the games. The
 * displayed performance grade is a separate, unfinished design.
 */
export function seasonEvidence(s: GameState, teamId: string, p: Player, v: OrganizationView, line?: SeasonPlay): OrganizationView {
  const rng = lookRng(p.id, teamId, 'evidence', s.clock.leagueYear)
  const film = techFactor(s, 'FILM', 'evidence')
  const practice = EVIDENCE.practice * film
  const share = line ? exposure(line, p.position) : 0
  const games = share ? (EVIDENCE.games * film) / Math.sqrt(share) : Infinity
  // Practice and games together, as one season's evidence.
  const from = share ? combine(practice, games).sd : practice
  const seen = performance(p, line, from / accuracy(s), rng)
  const coach = v.coach ? { ...learn(v.coach, seen, from), date: today(s) } : undefined
  const gm = v.gm ? { ...(coach ? learn(v.gm, coach, Math.hypot(baseError(coach.certainty), EVIDENCE.coachReport)) : learn(v.gm, seen, from)), date: today(s) } : undefined
  const med = medicalLook(s, teamId, p, s.clock.leagueYear)
  return {
    ...outsideEvidence(s, teamId, p, v, line),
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
  const doubt = (MEDICAL.injuryDoubt * Math.max(0, severity - MEDICAL.doubtFrom)) / (1 - MEDICAL.doubtFrom)
  const lose = (perc?: Perception) => (perc && doubt ? { ...perc, certainty: Math.min(perc.certainty, certaintyAt(Math.hypot(baseError(perc.certainty), doubt))) } : perc)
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
const keepsView = (teamId: string, p: Player, v: OrganizationView): boolean =>
  p.teamId === teamId || (p.teamId === null ? !isRegenerable(v, p) : !!v.gm || !!v.coach || (v.scout?.level ?? 0) > 0)

/** The same for one player who has just changed hands; nobody else's views are affected. */
export function pruneViewsOf(s: GameState, views: ScoutingState['views'], playerId: string): ScoutingState['views'] {
  const p = s.players.find((x) => x.id === playerId)
  const out = { ...views }
  for (const f of s.franchises) {
    const v = views[f.id]?.[playerId]
    if (!v || (p && keepsView(f.id, p, v))) continue
    const { [playerId]: _gone, ...rest } = views[f.id]!
    out[f.id] = rest
  }
  return out
}

export function pruneViews(s: GameState, views: ScoutingState['views']): ScoutingState['views'] {
  const team = new Map(s.players.map((p) => [p.id, p]))
  const out: ScoutingState['views'] = {}
  for (const f of s.franchises) {
    const mine = views[f.id] ?? {}
    out[f.id] = Object.fromEntries(
      Object.entries(mine).filter(([id, v]) => {
        const p = team.get(id)
        return !!p && keepsView(f.id, p, v)
      }),
    )
  }
  return out
}
