import { EVENT_CATALOG } from '@/data/events'
import { DEFAULT_EFFECTS, EXPOSURE, MAX_SELECTION_ATTEMPTS, PHASE_MULTIPLIERS, TARGET_WEIGHTS } from '@/data/news'
import type { EventInstance, NewsGenerationProfile, NewsStoryDefinition, TargetType } from '@/types/events'
import { PHASES, type GameState } from '@/types/game'
import { dateWithin, monthsIn, phasePeriod } from '../calendar/periods'
import { daysBetween } from '../calendar/dates'
import { dependsOnTarget, render, type EventContext } from './context'
import { meets, runActions } from './functions'
import { newsExposure } from './innovations'
import { resolveVariables } from './variables'

// Random News (Events & News §17-§23). Profiles decide how many incidents happen; stories
// decide what happened and to whom; presentation (in the engine) decides what the owner sees.
// Adding stories adds variety, never frequency. Effects apply whether or not the story is shown,
// and every franchise is treated alike (§36.4).

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

interface Candidate {
  id: string
  weight: number
  fame: number
  teamId: string | null
}

const headCoachDiscipline = (s: GameState, teamId: string | null) =>
  s.coaches.find((c) => c.teamId === teamId && c.role === 'HC')?.ratings.disciplinarian ?? 50

function negativeWeight(character: number, discipline: number): number {
  const w = TARGET_WEIGHTS.negative
  return (1.5 - character / 100) ** 2 * (w.disciplineMax - (discipline / 100) * w.disciplineRange)
}

/** Who could be in the story, and how likely each is (§20.5). Only people with a team. */
function candidates(s: GameState, type: TargetType, direction: NewsGenerationProfile['effectDirection']): Candidate[] {
  if (type === 'Player') {
    return s.players
      .filter((p) => p.teamId)
      .map((p) => {
        const w =
          direction === 'Positive'
            ? (TARGET_WEIGHTS.positive.floor + p.character / 100) * (1 + p.fame / TARGET_WEIGHTS.positive.fameScale)
            : direction === 'Negative'
              ? negativeWeight(p.character, headCoachDiscipline(s, p.teamId))
              : 1 + p.fame / TARGET_WEIGHTS.neutral.fameScale
        return { id: p.id, weight: w, fame: p.fame, teamId: p.teamId }
      })
  }
  if (type === 'Coach') {
    return s.coaches
      .filter((c) => c.teamId)
      .map((c) => ({ id: c.id, weight: direction === 'Negative' ? negativeWeight(50, c.ratings.disciplinarian) : 1, fame: 0, teamId: c.teamId }))
  }
  if (type === 'Franchise') return s.franchises.map((t) => ({ id: t.id, weight: 1, fame: 0, teamId: t.id }))
  return []
}

/**
 * Character and coaching discipline change how many negative incidents happen, not just who is
 * involved, so good discipline reduces incidents instead of moving them elsewhere (§18.4, §18.5).
 */
function behaviorModifier(profile: NewsGenerationProfile, pool: Candidate[]): number {
  if (profile.effectDirection !== 'Negative' || profile.targetType === 'Franchise' || !pool.length) return 1
  return pool.reduce((t, c) => t + c.weight, 0) / pool.length / negativeWeight(50, 50)
}

/** Average phase multiplier over the year, by days, so the multipliers redistribute rather than add. */
function averageMultiplier(s: GameState): number {
  let total = 0
  let days = 0
  for (const p of PHASES) {
    if (s.yearPlan?.phases[p].skipped) continue
    const span = phasePeriod(s, p)
    const d = daysBetween(span.from, span.to)
    total += PHASE_MULTIPLIERS[p] * d
    days += d
  }
  return days ? total / days : 1
}

const CATEGORY = { Player: 'player', Coach: 'coach', Franchise: 'franchise' } as const

function overlaps(a: [number, number], b: [number, number]): [number, number] | null {
  const lo = Math.max(a[0], b[0])
  const hi = Math.min(a[1], b[1])
  return lo <= hi ? [lo, hi] : null
}

function applyDefaultEffects(ctx: EventContext, story: NewsStoryDefinition, severity: number, exposure: number) {
  const s = ctx.s
  const t = ctx.target!
  const sign = story.effectDirection === 'Positive' ? 1 : story.effectDirection === 'Negative' ? -1 : 0
  if (!sign) return
  if (t.type === 'Player') {
    const p = s.players.find((x) => x.id === t.id)
    if (!p) return
    const f = DEFAULT_EFFECTS.fame
    p.fame = Math.round(clamp(p.fame + sign * (f.base + f.perSeverity * severity) * exposure ** EXPOSURE.fameExponent, 0, 100))
  } else if (t.type === 'Coach') {
    const c = s.coaches.find((x) => x.id === t.id)
    if (!c) return
    if (sign > 0) {
      c.ratings.motivator = Math.round(clamp(c.ratings.motivator + DEFAULT_EFFECTS.coachPositive.motivationPerSeverity * severity, 1, 100))
    } else {
      const n = DEFAULT_EFFECTS.coachNegative
      c.ratings.motivator = Math.round(clamp(c.ratings.motivator - n.motivationPerSeverity * severity, 1, 100))
      c.ratings.disciplinarian = Math.round(clamp(c.ratings.disciplinarian - n.disciplinePerSeverity * severity, 1, 100))
      if (severity >= 50) ctx.consequences.push("Players' respect for him has been badly damaged.")
    }
  } else if (t.type === 'Franchise') {
    const team = s.franchises.find((x) => x.id === t.id)
    if (!team) return
    const factor = 1 + sign * DEFAULT_EFFECTS.franchiseFans * (severity / 100)
    team.fans.metro.casualFanPct *= factor
    team.fans.market.casualFanPct *= factor
  }
}

/** Kept through the League Year for Man of the Year (Jeff, Dec 29), whether or not the owner saw the story. */
function noteDeed(s: GameState, id: string, severity: number, headline: string) {
  const deeds = (s.events.deeds ??= {})
  const d = deeds[id] ?? { points: 0, best: 0 }
  deeds[id] = { ...d, points: d.points + severity, ...(severity > d.best ? { best: severity, headline } : {}) }
}

type MakeInstance = (ctx: EventContext, date: string) => EventInstance

function storyMonths(story: NewsStoryDefinition, ctx: EventContext): number[] | undefined {
  const months = story.requirementsList?.find((r) => r.checkFunction === 'isMonthInRange')?.parameterList[0] as number[] | undefined
  const inPeriod = months?.filter((m) => monthsIn(ctx.period).includes(m))
  return inPeriod?.length ? inPeriod : undefined
}

/** One incident: a story, a target, its details and its consequences (§17.6). */
function incident(ctx: EventContext, profile: NewsGenerationProfile, pool: Candidate[], exposure: number, make: MakeInstance) {
  const fits = EVENT_CATALOG.stories.filter(
    (st) =>
      st.targetType === profile.targetType &&
      st.effectDirection === profile.effectDirection &&
      overlaps(st.severityRange, profile.severityRange) &&
      (!st.phaseAllowed?.length || st.phaseAllowed.includes(ctx.phase)),
  )
  ctx.target = undefined
  ctx.instance = undefined
  const pre = fits.filter((st) => meets(ctx, st.requirementsList, (r) => !dependsOnTarget(r.parameterList)))
  for (let attempt = 0; attempt < MAX_SELECTION_ATTEMPTS && pre.length; attempt++) {
    const story = ctx.rng.pickWeighted(pre.map((st) => [st, st.selectionWeight ?? 1] as const))
    const target = ctx.rng.pickWeighted(pool.map((c) => [c, c.weight] as const))
    ctx.target = { type: profile.targetType, id: target.id }
    const inst = make(ctx, dateWithin(ctx.period, ctx.rng.next(), storyMonths(story, ctx)))
    if (!meets(ctx, story.requirementsList, (r) => dependsOnTarget(r.parameterList)) || !resolveVariables(ctx, story.variableList)) continue

    const range = overlaps(story.severityRange, profile.severityRange)!
    const severity = ctx.rng.int(range[0], range[1])
    inst.severity = severity
    runActions(ctx, story.actionList)
    if (story.applyDefaultEffects !== false) applyDefaultEffects(ctx, story, severity, exposure)

    const consequence = [story.consequenceDescription ? render(ctx, story.consequenceDescription) : '', ...ctx.consequences].filter(Boolean).join(' ')
    const headline = render(ctx, ctx.rng.pick(story.headlines), true)
    if (profile.targetType === 'Player' && story.effectDirection !== 'Neutral') noteDeed(ctx.s, target.id, story.effectDirection === 'Positive' ? severity : -severity, headline)
    ctx.news.push({
      date: inst.startDate,
      instanceId: inst.id,
      definitionId: story.id,
      headline,
      description: render(ctx, ctx.rng.pick(story.descriptions)),
      consequence: consequence || undefined,
      historicalComment: story.historicalComment,
      category: CATEGORY[profile.targetType as keyof typeof CATEGORY] ?? 'league',
      importance: story.importance,
      teamId: target.teamId ?? undefined,
      severity,
      random: true,
      fame: target.fame,
    })
    return
  }
  // No fitting story: skip rather than tell an inappropriate one (§17.6).
}

/** Every profile, over the period just completed. */
export function generateNews(ctx: EventContext, make: MakeInstance) {
  const s = ctx.s
  const share = Math.max(0, daysBetween(ctx.period.from, ctx.period.to)) / 365
  if (share <= 0) return
  const exposure = newsExposure(s)
  const average = averageMultiplier(s)
  for (const profile of EVENT_CATALOG.profiles) {
    if (profile.phaseAllowed?.length && !profile.phaseAllowed.includes(ctx.phase)) continue
    ctx.target = undefined
    ctx.instance = undefined
    if (!meets(ctx, profile.requirementsList)) continue
    const pool = candidates(s, profile.targetType, profile.effectDirection)
    if (!pool.length) continue
    const phaseFactor = profile.usePhaseMultipliers ? PHASE_MULTIPLIERS[ctx.phase] / average : 1
    const modifiers = (profile.frequencyModifiers ?? []).reduce((m, f) => (meets(ctx, f.requirementsList) ? m * f.multiplier : m), 1)
    // STUB: rule-based deterrence (§18.6) multiplies here once Rules expose their modifiers.
    const lambda =
      profile.frequencyPerYear * share * phaseFactor * (pool.length / profile.referencePopulation) * exposure * modifiers * behaviorModifier(profile, pool)
    const count = poisson(lambda, ctx)
    for (let i = 0; i < count; i++) incident(ctx, profile, pool, exposure, make)
  }
}

function poisson(lambda: number, ctx: EventContext): number {
  if (lambda <= 0) return 0
  // Normal approximation for big leagues, so a modern season doesn't loop a hundred times per draw.
  if (lambda > 30) return Math.max(0, Math.round(ctx.rng.normal(lambda, Math.sqrt(lambda))))
  const limit = Math.exp(-lambda)
  let k = 0
  let p = ctx.rng.next()
  while (p > limit) {
    k++
    p *= ctx.rng.next()
  }
  return k
}
