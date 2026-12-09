import { EVENT_ADJUSTMENT_LIMITS, FICTIONAL_EVENTS } from '@/data/economy'
import type { EventSource } from '@/types/game'
import type { EconomicAdjustment, EventShape, InterestAdjustment, WorldEvent, WorldEventsData, WorldEventTypeData } from '@/types/world'
import type { Rng } from '../util/rng'

// World Events: one structure and one processing path for historical and fictional events.
// The whole schedule, future included, is decided ahead of time and kept in the save, so a
// game replays the same way and later data updates never rewrite a game in progress.

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))
const round = (v: number) => Math.round(v * 10000) / 10000

/** Weight of each year of an event, peak = 1. */
function weights(shape: EventShape, duration: number): number[] {
  return Array.from({ length: duration }, (_, i) => {
    if (shape === 'front') return 1 - i / duration // worst first, then easing
    if (shape === 'hump') return Math.sin((Math.PI * (i + 0.5)) / duration) // builds, then fades
    return duration > 1 && i === duration - 1 ? 0.5 : 1 // flat, tapering in the final year
  })
}

export function buildProfile(type: WorldEventTypeData, duration: number, severity: number): EconomicAdjustment[] {
  return weights(type.shape, duration).map((w) => ({
    growth: round(type.impact.growth * severity * w),
    inflation: round(type.impact.inflation * severity * w),
    rate: round(type.impact.rate * severity * w),
  }))
}

/** Yearly interest effects and the lasting shift, for event types that have them. */
function interestParts(type: WorldEventTypeData, duration: number, severity: number): Pick<WorldEvent, 'interest' | 'persistent'> {
  const out: Pick<WorldEvent, 'interest' | 'persistent'> = {}
  if (type.interest) {
    const i = type.interest
    out.interest = weights(type.shape, duration).map((w) => ({ sports: round(i.sports * severity * w), footballShare: round(i.footballShare * severity * w) }))
  }
  if (type.persistent) out.persistent = { sports: round(type.persistent.sports * severity), footballShare: round(type.persistent.footballShare * severity) }
  return out
}

export const isMajor = (type: WorldEventTypeData | undefined) => type?.major !== false

/** Combined Sports & Cultural effect this year: the temporary push, and the lasting shift so far. */
export function interestFor(events: WorldEvent[], year: number): { temporary: InterestAdjustment; persistent: InterestAdjustment } {
  const temporary = { sports: 0, footballShare: 0 }
  const persistent = { sports: 0, footballShare: 0 }
  for (const e of events) {
    if (e.startYear > year) continue
    if (e.interest && isActive(e, year)) {
      const a = e.interest[year - e.startYear]!
      temporary.sports += a.sports
      temporary.footballShare += a.footballShare
    }
    if (e.persistent) {
      // Phased in evenly over the event, then kept.
      const phased = Math.min(1, (year - e.startYear + 1) / e.profile.length)
      persistent.sports += e.persistent.sports * phased
      persistent.footballShare += e.persistent.footballShare * phased
    }
  }
  return { temporary, persistent }
}

export const eventEnds = (e: WorldEvent) => e.startYear + e.profile.length - 1
export const isActive = (e: WorldEvent, year: number) => e.startYear <= year && eventEnds(e) >= year
export const activeEvents = (events: WorldEvent[], year: number) => events.filter((e) => isActive(e, year))

/** Combined adjustment of every active event, kept within reasonable limits. */
export function adjustmentFor(events: WorldEvent[], year: number): EconomicAdjustment {
  const total = { growth: 0, inflation: 0, rate: 0 }
  for (const e of activeEvents(events, year)) {
    const a = e.profile[year - e.startYear]!
    total.growth += a.growth
    total.inflation += a.inflation
    total.rate += a.rate
  }
  return {
    growth: clamp(total.growth, EVENT_ADJUSTMENT_LIMITS.growth),
    inflation: clamp(total.inflation, EVENT_ADJUSTMENT_LIMITS.inflation),
    rate: clamp(total.rate, EVENT_ADJUSTMENT_LIMITS.rate),
  }
}

/** Real Events: the catalog's events still running at, or starting after, the game's start. */
function historicalSchedule(catalog: WorldEventsData, startYear: number, majorEvents: boolean): WorldEvent[] {
  const types = new Map(catalog.types.map((t) => [t.id, t]))
  return catalog.historical.events
    .filter((e) => e.startYear + e.duration - 1 >= startYear && (majorEvents || !isMajor(types.get(e.type))))
    .map((e) => {
      const type = types.get(e.type)!
      return {
        id: e.id,
        type: e.type,
        name: e.name,
        description: e.description,
        source: 'historical' as const,
        startYear: e.startYear,
        popup: e.popup ?? type.popup ?? false,
        profile: e.profile ?? buildProfile(type, e.duration, e.severity),
        ...interestParts(type, e.duration, e.severity),
      }
    })
}

function fictionalName(type: WorldEventTypeData, year: number, rng: Rng): string {
  return rng.pick(type.names).replace('{year}', String(year)).replace('{decade}', String(Math.floor(year / 10) * 10))
}

/** Roll fictional events for each year from `from` through `through`, one type at a time. */
function generateFictional(existing: WorldEvent[], catalog: WorldEventsData, from: number, through: number, majorEvents: boolean, rng: Rng): WorldEvent[] {
  const events = [...existing]
  const types = catalog.types.filter((t) => majorEvents || !isMajor(t))
  for (let year = from; year <= through; year++) {
    for (const type of types) {
      if (activeEvents(events, year).length >= FICTIONAL_EVENTS.maxConcurrent) break
      if (events.some((e) => e.type === type.id && isActive(e, year))) continue // one of each at a time
      if (rng.next() >= type.fictional.annualChance) continue
      const [dMin, dMax] = type.fictional.duration
      const [sMin, sMax] = type.fictional.severity
      const duration = rng.int(dMin, dMax)
      const severity = sMin + rng.next() * (sMax - sMin)
      events.push({
        id: `event-${type.id}-${year}`,
        type: type.id,
        name: fictionalName(type, year, rng),
        description: type.description,
        source: 'fictional',
        startYear: year,
        popup: type.popup ?? false,
        profile: buildProfile(type, duration, severity),
        ...interestParts(type, duration, severity),
      })
    }
  }
  return events
}

/**
 * First year fictional events may start under this setting. No Major Events only turns off
 * the major ones: sports and cultural shifts still follow the real timeline, then are made up.
 */
export function fictionalFrom(source: EventSource, catalog: WorldEventsData, startYear: number): number {
  if (source === 'made-up') return startYear
  return Math.max(startYear, catalog.historical.timelineEnd + 1)
}

/** The schedule a new game starts with: historical events, then fictional ones up to the horizon. */
export function initialSchedule(
  source: EventSource,
  catalog: WorldEventsData,
  startYear: number,
  rng: Rng,
): { events: WorldEvent[]; scheduledThrough: number } {
  const majorEvents = source !== 'none'
  const events = source === 'made-up' ? [] : historicalSchedule(catalog, startYear, majorEvents)
  return extendSchedule(events, fictionalFrom(source, catalog, startYear) - 1, catalog, startYear, majorEvents, rng)
}

/** Keep the fictional schedule generated through `year` + horizon. */
export function extendSchedule(
  events: WorldEvent[],
  scheduledThrough: number,
  catalog: WorldEventsData,
  year: number,
  majorEvents: boolean,
  rng: Rng,
): { events: WorldEvent[]; scheduledThrough: number } {
  const target = year + FICTIONAL_EVENTS.horizon
  if (scheduledThrough >= target) return { events, scheduledThrough }
  return { events: generateFictional(events, catalog, scheduledThrough + 1, target, majorEvents, rng), scheduledThrough: target }
}
