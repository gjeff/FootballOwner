import { EVENT_CATALOG, followersOf, getEventDefinition } from '@/data/events'
import { NEWS_UI, RELEVANCE, LIGHT_SEVERITY } from '@/data/news'
import { getWorldEvents } from '@/data/world'
import type { EventDefinition, EventInstance, EventsState, Importance, NewsItem } from '@/types/events'
import { PHASES, type GameState, type Phase } from '@/types/game'
import type { WorldEvent } from '@/types/world'
import { daysBetween } from '../calendar/dates'
import { dateWithin, monthsIn, phasePeriod, type Period } from '../calendar/periods'
import { nextPhase } from '../calendar/plan'
import { createRng, type Rng } from '../util/rng'
import { eventEnds, isMajor } from '../world/events'
import { render, type EventContext, type ExplicitRequest, type NewsDraft } from './context'
import { meets, REQUIREMENTS, runActions } from './functions'
import { generateNews } from './news'
import { resolveVariables } from './variables'

// The Event Engine (Events & News §2, §31). Processing points:
//   - Start of League Year, before the economy is rolled (`startYearEvents`): annual
//     developments (innovations, league events) restricted to that phase.
//   - The end of every phase (`endPhaseEvents`): everything else, over the simulated time the
//     phase covered. News published then appears in the next phase, so an incident is reported
//     only after it happened.
//   - `fireEvent`, for a subsystem announcing something right now.
// World and cultural events keep their own pre-generated schedule (Economy §9.5); the engine
// only reports them as they begin and end.

const MAX_CHAIN = 20

export function emptyEvents(): EventsState {
  return {
    scheduledYears: {},
    active: [],
    completed: {},
    pending: [],
    news: [],
    dialogQueue: [],
    suggestionCooldowns: {},
    innovationHistory: [],
    requests: [],
    processed: [],
    nextId: 1,
  }
}

export const phaseKey = (year: number, phase: Phase) => `${year}:${phase}`

/** Where news published at the end of this phase is presented: the next phase in use. */
function nextPhaseKey(s: GameState): string {
  const next = s.yearPlan ? nextPhase(s.yearPlan, s.clock.phase) : null
  return next ? phaseKey(s.clock.leagueYear, next) : phaseKey(s.clock.leagueYear + 1, PHASES[0])
}

// ---- New game ----

/** Under Made-Up Events, a scheduled development lands within ± its jitter of the real year (Q7). */
function scheduledYear(def: EventDefinition, startYear: number, madeUp: boolean, rng: Rng): number {
  const base = def.historicalYear ?? startYear
  const j = madeUp ? (def.madeUpJitter ?? 0) : 0
  return Math.max(startYear, base + (j ? rng.int(-j, j) : 0))
}

/**
 * A new game's events: everything that already exists by the start year, without replaying its
 * consequences or news (§14.4). The World Events schedule is founded with the world.
 */
/**
 * The discoveries already made when a game starts in `start`: what foundEvents records as
 * completed. Pure, so New Game can show which rules a new league may start with.
 */
export function eventsCompletedBy(start: number, source: GameState['options']['events']): string[] {
  return EVENT_CATALOG.definitions
    .filter((def) => def.triggerType !== 'Explicit' && allowedByMode(def, source, start) && def.historicalYear !== undefined && def.historicalYear < start)
    .map((def) => def.id)
}

export function foundEvents(state: GameState): GameState {
  const rng = createRng(state.rngState)
  const start = state.clock.leagueYear
  const source = state.options.events
  const events = emptyEvents()
  for (const def of EVENT_CATALOG.definitions) {
    if (def.triggerType === 'Explicit' || !allowedByMode(def, source, start)) continue
    if (def.historicalYear !== undefined && def.historicalYear < start) {
      events.completed[def.id] = { occurrenceCount: 1, firstOccurrenceYear: def.historicalYear, lastOccurrenceYear: def.historicalYear }
      if (def.historyData?.includeInInnovationHistory) events.innovationHistory.push(historyEntry(def, def.historicalYear))
    } else if (def.triggerType === 'Scheduled') {
      events.scheduledYears[def.id] = scheduledYear(def, start, source === 'made-up', rng)
    }
  }
  for (const def of EVENT_CATALOG.definitions) {
    const after = def.triggerData?.triggerEventId
    const done = after ? events.completed[after] : undefined
    if (done && !events.completed[def.id]) events.pending.push({ definitionId: def.id, activatedYear: done.firstOccurrenceYear, context: {} })
  }
  events.innovationHistory.sort((a, b) => b.year - a.year)
  return { ...state, events, rngState: rng.state() }
}

/** Controlled World Economic Events follow the Events setting; everything else always happens (§13). */
function allowedByMode(def: EventDefinition, source: GameState['options']['events'], year: number): boolean {
  const mode = def.worldEventMode ?? 'Unrestricted'
  if (mode === 'Unrestricted') return true
  if (source === 'none') return false
  const timelineEnd = getWorldEvents().historical.timelineEnd
  if (mode === 'Historical') return source === 'real' && year <= timelineEnd
  return source === 'made-up' || year > timelineEnd
}

// ---- Processing ----

type Stage = 'enter' | 'exit'

/** Definitions evaluated at this point. Start-of-year ones run on entry, the rest on exit. */
function inStage(phaseAllowed: Phase[] | undefined, stage: Stage, phase: Phase): boolean {
  const atYearStart = !!phaseAllowed?.includes('StartOfLeagueYear')
  if (stage === 'enter') return atYearStart
  if (!phaseAllowed?.length) return true
  return phaseAllowed.includes(phase) && !(phase === 'StartOfLeagueYear' && atYearStart)
}

function newContext(s: GameState, rng: Rng, period: Period): EventContext {
  return { s, rng, period, phase: s.clock.phase, consequences: [], queue: [], signals: [], news: [] }
}

/**
 * A private copy of the parts events may change: their own state, people, teams, labor and the
 * economy's current values. Histories are shared, never written. Cheaper than cloning the save.
 */
function draftOf(state: GameState): GameState {
  return {
    ...state,
    events: structuredClone(state.events),
    players: structuredClone(state.players),
    coaches: structuredClone(state.coaches),
    franchises: structuredClone(state.franchises),
    economy: { ...state.economy },
    leagueFinances: state.leagueFinances ? { ...state.leagueFinances, labor: { ...state.leagueFinances.labor } } : state.leagueFinances,
  }
}

/** Run one processing point on a private copy; the original is returned unchanged if it was already run. */
function run(state: GameState, stage: Stage | 'fire', work: (ctx: EventContext) => void, presentedIn: string): GameState {
  const key = `${phaseKey(state.clock.leagueYear, state.clock.phase)}:${stage}`
  if (stage !== 'fire' && state.events.processed.includes(key)) return state
  const s = draftOf(state)
  const rng = createRng(s.rngState)
  const period = phasePeriod(s)
  const ctx = newContext(s, rng, stage === 'enter' ? { from: period.from, to: period.from } : period)
  ctx.queue.push(...s.events.requests)
  s.events.requests = []
  work(ctx)
  drain(ctx)
  publish(ctx, presentedIn)
  if (stage !== 'fire') s.events.processed = [...s.events.processed.filter((k) => k.startsWith(`${s.clock.leagueYear}:`)), key]
  s.rngState = rng.state()
  return s
}

/** Start of League Year background step, after the economy and world have rolled forward. */
export function startYearEvents(state: GameState): GameState {
  return run(state, 'enter', (ctx) => {
    reportWorldEvents(ctx)
    continueActive(ctx, 'enter')
    evaluateDefinitions(ctx, 'enter')
  }, phaseKey(state.clock.leagueYear, state.clock.phase))
}

/** After a phase's results: events and news over the time the phase covered. */
export function endPhaseEvents(state: GameState): GameState {
  return run(state, 'exit', (ctx) => {
    continueActive(ctx, 'exit')
    evaluateDefinitions(ctx, 'exit')
    generateNews(ctx, instantiateStory)
  }, nextPhaseKey(state))
}

/** Another subsystem announcing something now, e.g. a league media deal (§6.8). */
export function fireEvent(state: GameState, definitionId: string, context: Record<string, unknown> = {}): GameState {
  return run(state, 'fire', (ctx) => ctx.queue.push({ definitionId, context }), phaseKey(state.clock.leagueYear, state.clock.phase))
}

/** Queue an Explicit event for the next processing point, for steps that run inside phase processing. */
export function requestEvent(state: GameState, definitionId: string, context: Record<string, unknown> = {}): GameState {
  return { ...state, events: { ...state.events, requests: [...state.events.requests, { definitionId, context }] } }
}

/** The player has read a dialog. */
export function acknowledgeNews(state: GameState, newsId: string): GameState {
  if (!state.events.dialogQueue.includes(newsId)) return state
  return { ...state, events: { ...state.events, dialogQueue: state.events.dialogQueue.filter((id) => id !== newsId) } }
}

// ---- World events: reported, not processed (their effects come from the schedule) ----

function worldConsequence(e: WorldEvent): string | undefined {
  const peak = e.profile.reduce((a, p) => (Math.abs(p.growth) > Math.abs(a.growth) ? p : a), e.profile[0]!)
  if (peak.growth <= -0.01) return 'Economic growth will suffer while it lasts. Football seasons will continue as scheduled.'
  if (peak.growth >= 0.01) return 'The economy should grow faster than usual while it lasts.'
  if (peak.inflation >= 0.02) return 'Prices and interest rates are expected to rise.'
  if (e.interest?.some((i) => i.footballShare < 0)) return "Football's share of sports fans may shrink for a while."
  if (e.interest?.some((i) => i.footballShare > 0)) return 'Interest in football should grow.'
  if (e.interest?.some((i) => i.sports < 0)) return 'Interest in sports in general may soften.'
  return undefined
}

function reportWorldEvents(ctx: EventContext) {
  const types = new Map(getWorldEvents().types.map((t) => [t.id, t]))
  const year = ctx.s.clock.leagueYear
  for (const e of ctx.s.worldEvents.schedule) {
    const major = isMajor(types.get(e.type))
    // Wars, depressions and pandemics open a dialog; other world news is Breaking News.
    const popup = e.popup ?? types.get(e.type)?.popup ?? false
    // News-only events (no economic or interest effect) are informational.
    const info = e.profile.every((p) => !p.growth && !p.inflation && !p.rate) && !e.interest
    const tone = info ? ('info' as const) : undefined
    const fromRealLife = e.source === 'historical'
    if (e.startYear === year) {
      draftNews(ctx, {
        definitionId: `world:${e.type}`, instanceId: e.id, headline: e.name, description: e.description,
        consequence: worldConsequence(e), category: 'world', tone, fromRealLife,
        importance: popup ? 'Dialog' : info ? 'Normal' : 'Alert', severity: 70, random: false, fame: 0,
      })
    } else if (eventEnds(e) === year - 1 && e.profile.length > 1) {
      draftNews(ctx, {
        definitionId: `world:${e.type}`, instanceId: `${e.id}-end`, headline: `${e.name} Comes to an End`,
        description: `After ${e.profile.length} years, ${e.name.replace(/^The /, 'the ')} is over.`,
        category: 'world', tone, fromRealLife, importance: major && !info ? 'Minor' : 'Normal', severity: 40, random: false, fame: 0,
      })
    }
  }
}

// ---- Definitions ----

const definitionsFor = (stage: Stage, phase: Phase) =>
  EVENT_CATALOG.definitions.filter((d) => d.triggerType !== 'Explicit' && inStage(d.phaseAllowed, stage, phase))

function occurrences(s: GameState, def: EventDefinition): number {
  return (s.events.completed[def.id]?.occurrenceCount ?? 0) + s.events.active.filter((i) => i.definitionId === def.id).length
}

function restricted(s: GameState, def: EventDefinition): boolean {
  if (def.maxOccurrences !== undefined && occurrences(s, def) >= def.maxOccurrences) return true
  const last = s.events.completed[def.id]?.lastOccurrenceYear
  if (def.cooldown && last !== undefined && s.clock.leagueYear - last < def.cooldown) return true
  if (def.eventFamily && s.events.active.some((i) => getEventDefinition(i.definitionId)?.eventFamily === def.eventFamily)) return true
  return false
}

/** Knuth's method; fine for the small means used here. */
function poisson(lambda: number, rng: Rng): number {
  if (lambda <= 0) return 0
  const limit = Math.exp(-lambda)
  let k = 0
  let p = rng.next()
  while (p > limit && k < 1000) {
    k++
    p *= rng.next()
  }
  return k
}

export function frequencyModifier(ctx: EventContext, mods: EventDefinition['frequencyModifiers']): number {
  return (mods ?? []).reduce((m, f) => (meets(ctx, f.requirementsList) ? m * f.multiplier : m), 1)
}

/** Share of a year this processing point covers. Start-of-year definitions get the whole year (§7.2). */
const yearShare = (ctx: EventContext, stage: Stage) => (stage === 'enter' ? 1 : Math.max(0, daysBetween(ctx.period.from, ctx.period.to)) / 365)

function evaluateDefinitions(ctx: EventContext, stage: Stage) {
  const s = ctx.s
  for (const def of definitionsFor(stage, ctx.phase)) {
    if (!allowedByMode(def, s.options.events, s.clock.leagueYear) || restricted(s, def)) continue
    ctx.instance = undefined
    ctx.target = undefined

    if (def.triggerType === 'Scheduled') {
      const when = s.events.scheduledYears[def.id]
      if (when === undefined || when > s.clock.leagueYear || !meets(ctx, def.requirementsList)) continue
      instantiate(ctx, def, {})
      delete s.events.scheduledYears[def.id]
      continue
    }

    let context: Record<string, unknown> = {}
    let forced = false
    if (def.triggerType === 'Triggered') {
      const pending = s.events.pending.find((p) => p.definitionId === def.id)
      if (!pending) continue
      const t = def.triggerData ?? {}
      const opens = pending.activatedYear + (t.minimumDelay ?? 0)
      const closes = t.maximumDelay !== undefined ? pending.activatedYear + t.maximumDelay : Infinity
      if (s.clock.leagueYear < opens) continue
      if (s.clock.leagueYear > closes) {
        s.events.pending = s.events.pending.filter((p) => p !== pending)
        continue
      }
      forced = !!t.guaranteedByDeadline && s.clock.leagueYear === closes && (stage === 'enter' || ctx.phase === 'EndOfLeagueYear')
      context = pending.context
    }
    if (!meets(ctx, def.requirementsList)) continue

    const lambda = forced || def.frequencyPerYear === undefined ? Infinity : def.frequencyPerYear * yearShare(ctx, stage) * frequencyModifier(ctx, def.frequencyModifiers)
    const remaining = def.maxOccurrences !== undefined ? def.maxOccurrences - occurrences(s, def) : Infinity
    const count = Math.min(remaining, lambda === Infinity ? 1 : poisson(lambda, ctx.rng))
    for (let i = 0; i < count; i++) instantiate(ctx, def, context)
    if (def.triggerType === 'Triggered' && occurrences(s, def) > 0 && def.maxOccurrences === 1) {
      s.events.pending = s.events.pending.filter((p) => p.definitionId !== def.id)
    }
  }
}

function newInstance(ctx: EventContext, definitionId: string, context: Record<string, unknown>, date: string): EventInstance {
  const s = ctx.s
  return {
    id: `EVT-${s.events.nextId++}`,
    definitionId,
    startYear: s.clock.leagueYear,
    startPhase: s.clock.phase,
    startDate: date,
    vars: {},
    data: { context },
  }
}

/** When something during a phase happened, kept within the months its requirements allow. */
function occurrenceDate(ctx: EventContext, months?: number[]): string {
  if (ctx.period.from === ctx.period.to) return ctx.period.from
  const allowed = months?.filter((m) => monthsIn(ctx.period).includes(m))
  return dateWithin(ctx.period, ctx.rng.next(), allowed?.length ? allowed : undefined)
}

const monthRequirement = (list: EventDefinition['requirementsList']) =>
  list?.find((r) => r.checkFunction === 'isMonthInRange')?.parameterList[0] as number[] | undefined

function historyEntry(def: EventDefinition, year: number) {
  return { definitionId: def.id, year, headline: def.headlines?.[0] ?? def.id, historicalImportance: def.historyData?.historicalImportance ?? 0 }
}

/** Create and process one occurrence of a definition (§12.1). */
function instantiate(ctx: EventContext, def: EventDefinition, context: Record<string, unknown>) {
  const s = ctx.s
  const inst = newInstance(ctx, def.id, context, typeof context.date === 'string' ? context.date : occurrenceDate(ctx, monthRequirement(def.requirementsList)))
  ctx.instance = inst
  ctx.consequences = []
  resolveVariables(ctx, def.variableList)
  runActions(ctx, def.actionList)

  const continues = !!(def.continuingActionList?.length || def.continuationRequirementsList?.length)
  if (continues) {
    s.events.active.push(inst)
    runContinuingBlocks(ctx, inst, def, ctx.phase === 'StartOfLeagueYear' && ctx.period.from === ctx.period.to ? 'enter' : 'exit')
  } else {
    runActions(ctx, def.conclusionActionList)
  }
  complete(ctx, def)
  if (def.headlines?.length && !def.newsData?.silent && def.importance !== 'Invisible') {
    draftNews(ctx, {
      definitionId: def.id,
      instanceId: inst.id,
      date: inst.startDate,
      headline: render(ctx, ctx.rng.pick(def.headlines), true),
      description: def.descriptions?.length ? render(ctx, ctx.rng.pick(def.descriptions)) : '',
      consequence: [def.consequenceDescription ? render(ctx, def.consequenceDescription) : '', ...ctx.consequences].filter(Boolean).join(' ') || undefined,
      historicalComment: def.historicalComment,
      category: def.newsData?.category ?? (def.eventType === 'Innovation' ? 'innovation' : 'league'),
      // Rule discoveries are gameplay developments, like innovations (Draft 14 ticker).
      tone: def.eventType === 'Rule' ? 'development' : undefined,
      importance: def.importance,
      teamId: typeof context.teamId === 'string' ? context.teamId : undefined,
      severity: 60,
      random: false,
      fame: 0,
    })
  }
}

/** Record the occurrence, start follow-up eligibility and add history (§12.4, §6.5). */
function complete(ctx: EventContext, def: EventDefinition) {
  const s = ctx.s
  const rec = s.events.completed[def.id]
  s.events.completed[def.id] = rec
    ? { ...rec, occurrenceCount: rec.occurrenceCount + 1, lastOccurrenceYear: s.clock.leagueYear }
    : { occurrenceCount: 1, firstOccurrenceYear: s.clock.leagueYear, lastOccurrenceYear: s.clock.leagueYear }
  for (const f of followersOf(def.id)) {
    if (!s.events.completed[f.id] && !s.events.pending.some((p) => p.definitionId === f.id)) {
      s.events.pending.push({ definitionId: f.id, activatedYear: s.clock.leagueYear, context: {} })
    }
  }
  if (def.historyData?.includeInInnovationHistory && !rec) s.events.innovationHistory.unshift(historyEntry(def, s.clock.leagueYear))
}

/** A news story's ephemeral instance (§17.6 steps 7-13). Not kept once its effects are applied. */
function instantiateStory(ctx: EventContext, date: string): EventInstance {
  const inst = newInstance(ctx, 'story', {}, date)
  ctx.instance = inst
  ctx.consequences = []
  return inst
}

// ---- Continuing events (§11) ----

function runContinuingBlocks(ctx: EventContext, inst: EventInstance, def: EventDefinition, stage: Stage) {
  const key = `${phaseKey(ctx.s.clock.leagueYear, ctx.phase)}:${stage}`
  if (inst.lastContinued === key) return
  inst.lastContinued = key
  for (const block of def.continuingActionList ?? []) {
    if (!inStage(block.phaseAllowed, stage, ctx.phase) || !meets(ctx, block.requirementsList)) continue
    runActions(ctx, block.actionList)
  }
}

function continueActive(ctx: EventContext, stage: Stage) {
  const s = ctx.s
  for (const inst of s.events.active) {
    const def = getEventDefinition(inst.definitionId)
    if (!def) {
      s.events.active = s.events.active.filter((i) => i !== inst) // definition withdrawn from the catalog
      continue
    }
    ctx.instance = inst
    ctx.target = inst.targetId && inst.targetType ? { type: inst.targetType, id: inst.targetId } : undefined
    if (meets(ctx, def.continuationRequirementsList)) {
      runContinuingBlocks(ctx, inst, def, stage)
    } else {
      runActions(ctx, def.conclusionActionList)
      s.events.active = s.events.active.filter((i) => i !== inst)
    }
  }
}

// ---- Explicit follow-ups ----

function drain(ctx: EventContext) {
  const signalled = ctx.signals.splice(0)
  for (const { signal, context } of signalled) {
    for (const def of EVENT_CATALOG.definitions) {
      if (def.triggerData?.triggerSignal === signal && !ctx.s.events.pending.some((p) => p.definitionId === def.id)) {
        ctx.s.events.pending.push({ definitionId: def.id, activatedYear: ctx.s.clock.leagueYear, context })
      }
    }
  }
  for (let n = 0; ctx.queue.length && n < MAX_CHAIN; n++) {
    const req = ctx.queue.shift() as ExplicitRequest
    const def = getEventDefinition(req.definitionId)
    if (!def) throw new Error(`Unknown event: ${req.definitionId}`)
    ctx.target = undefined
    instantiate(ctx, def, req.context)
  }
  ctx.queue.length = 0 // anything beyond the chain limit is dropped, never looped (§31.5)
}

// ---- News presentation (§24) ----

export function draftNews(ctx: EventContext, d: NewsDraft) {
  ctx.news.push(d)
}

function defaultImportance(severity: number): Importance {
  if (severity >= 80) return 'Major'
  if (severity >= 50) return 'Minor'
  return 'Normal'
}

function displayFor(importance: Importance, ownStory: boolean): NewsItem['display'] | null {
  switch (importance) {
    case 'Dialog': return 'dialog'
    case 'Alert': return 'breaking'
    case 'Major': return ownStory ? 'dialog' : 'breaking'
    case 'Minor': return ownStory ? 'breaking' : 'normal'
    case 'Normal': return 'normal'
    default: return null
  }
}

/** Changes to football and world events go on the ticker, the rest on the review screen (Jeff, Dec 15). */
function tickerOf(d: NewsDraft): Pick<NewsItem, 'ticker'> {
  if (d.category === 'world' || getEventDefinition(d.definitionId)?.eventType === 'Cultural') return { ticker: 'world' }
  return d.category === 'innovation' || d.tone === 'development' ? { ticker: 'changes' } : {}
}

function publish(ctx: EventContext, presentedIn: string) {
  const s = ctx.s
  const scored = ctx.news.map((d) => {
    const importance = (d.importance as Importance | undefined) ?? defaultImportance(d.severity)
    // League-wide and world news is judged on its overall significance, as if it were ours.
    const own = !d.teamId || d.teamId === s.userFranchiseId
    const relevance = d.severity + (d.teamId === s.userFranchiseId ? RELEVANCE.userTeam : 0) + d.fame * RELEVANCE.famePoints + RELEVANCE.importance[importance]
    return { d, importance, display: displayFor(importance, own), relevance }
  })
  const always = scored.filter((x) => x.display && (!x.d.random || x.relevance >= NEWS_UI.alwaysDisplayRelevance))
  const routine = scored
    .filter((x) => x.display && x.d.random && x.relevance < NEWS_UI.alwaysDisplayRelevance)
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, NEWS_UI.routinePerRun)
  // Processing on a single day (the start of the year) has no span to date stories in, and no
  // catalog event carries a specific date, so those stories get a day within their phase.
  const pointInTime = ctx.period.from === ctx.period.to
  const span = pointInTime && s.yearPlan ? phasePeriod(s, ctx.phase) : ctx.period
  const dateOf = (d: NewsDraft) => (!pointInTime && d.date) || dateWithin(span, ctx.rng.next())
  const items: NewsItem[] = [...always, ...routine].map((x, i) => ({
    id: `news-${x.d.instanceId}-${i}`,
    headline: x.d.headline,
    description: x.d.description,
    consequence: x.d.consequence,
    historicalComment: x.d.historicalComment,
    category: x.d.category,
    tone: x.d.tone ?? (x.d.category === 'innovation' ? 'development' : undefined),
    fromRealLife: x.d.fromRealLife,
    // When it happened, not when it is shown.
    year: s.clock.leagueYear,
    phase: ctx.phase,
    date: dateOf(x.d),
    display: x.display!,
    presentedIn,
    teamId: x.d.teamId,
    relevance: Math.round(x.relevance),
    kind: x.d.definitionId,
    ...(x.d.random && x.d.severity < LIGHT_SEVERITY ? { light: true } : {}),
    ...tickerOf(x.d),
    // Game stories belong to the week just played.
    ...(x.d.definitionId.startsWith('GAME_') && s.season?.lastWeek ? { week: s.season.lastWeek.key } : {}),
  }))
  if (!items.length) return
  s.events.dialogQueue = [...s.events.dialogQueue, ...items.filter((i) => i.display === 'dialog').map((i) => i.id)]
  const queued = new Set(s.events.dialogQueue)
  const all = [...items.slice().reverse(), ...s.events.news]
  s.events.news = all.filter((n, i) => i < NEWS_UI.recentRetention || queued.has(n.id))
}

/** For validation: every name a definition may reference. */
export const REQUIREMENT_NAMES = Object.keys(REQUIREMENTS)
