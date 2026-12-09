import { getEventDefinition } from '@/data/events'
import type { ActionDefinition, RequirementDefinition } from '@/types/events'
import type { Player, UnavailabilityType } from '@/types/people'
import { addDuration, type DurationUnit } from '../calendar/dates'
import { monthsIn, periodTouchesWindow, simulationDate } from '../calendar/periods'
import { hasRule } from '../rules/rules'
import { getRef, resolveParams, setRef, targetEntity, type EventContext } from './context'
import { hasInnovation } from './innovations'

// Requirement and Action Functions (Events & News §8, §10), referenced by name from the JSON
// catalog. Unknown names are reported by validation, never silently ignored. Domain changes
// go through the subsystems' own data (Fame, ratings, availability) rather than new logic here.

type Requirement = (ctx: EventContext, params: unknown[]) => boolean
type Action = (ctx: EventContext, raw: unknown[], resolved: unknown[]) => void

const num = (v: unknown) => (typeof v === 'number' ? v : Number.NaN)
const clamp = (v: number, lo?: unknown, hi?: unknown) =>
  Math.min(typeof hi === 'number' ? hi : Infinity, Math.max(typeof lo === 'number' ? lo : -Infinity, v))

/** Today, for expiration checks: the end of the period being processed. */
const now = (ctx: EventContext) => ctx.period.to

export const REQUIREMENTS: Record<string, Requirement> = {
  checkProperty: (_c, [value, op, expected]) => {
    switch (op) {
      case '==': return value === expected
      case '!=': return value !== expected
      case '>': return num(value) > num(expected)
      case '>=': return num(value) >= num(expected)
      case '<': return num(value) < num(expected)
      case '<=': return num(value) <= num(expected)
    }
    return false
  },
  isGreaterThan: (_c, [a, b]) => num(a) > num(b),
  isLessThan: (_c, [a, b]) => num(a) < num(b),
  isBetween: (_c, [v, lo, hi]) => num(v) >= num(lo) && num(v) <= num(hi),
  isInList: (_c, [v, list]) => Array.isArray(list) && list.includes(v),
  hasInnovation: (c, [id, expected = true]) => hasInnovation(c.s, String(id)) === expected,
  hasRule: (c, [id, expected = true]) => hasRule(c.s, String(id)) === expected,
  /** Active instance of a definition or of a family. */
  hasActiveEvent: (c, [idOrFamily, expected = true]) =>
    c.s.events.active.some((i) => i.definitionId === idOrFamily || getEventDefinition(i.definitionId)?.eventFamily === idOrFamily) === expected,
  hasCompletedEvent: (c, [id, expected = true]) => !!c.s.events.completed[String(id)] === expected,
  isNotExpired: (c, [date]) => typeof date !== 'string' || now(c) <= date,
  isMonthInRange: (c, [months]) => Array.isArray(months) && monthsIn(c.period).some((m) => months.includes(m)),
  isDateInRange: (c, [start, end]) => periodTouchesWindow(c.period, String(start), String(end)),
  hasEligibleTarget: (c) => !!targetEntity(c),
}

/** All requirements hold. An empty or missing list imposes nothing. */
export function meets(ctx: EventContext, list: RequirementDefinition[] | undefined, filter?: (r: RequirementDefinition) => boolean): boolean {
  for (const r of list ?? []) {
    if (filter && !filter(r)) continue
    const fn = REQUIREMENTS[r.checkFunction]
    if (!fn) throw new Error(`Unknown requirement function: ${r.checkFunction}`)
    if (!fn(ctx, resolveParams(ctx, r.parameterList ?? []))) return false
  }
  return true
}

function player(ctx: EventContext): Player | undefined {
  return ctx.target?.type === 'Player' ? ctx.s.players.find((p) => p.id === ctx.target!.id) : undefined
}

export const ACTIONS: Record<string, Action> = {
  setProperty: (c, [ref, value]) => setRef(c, String(ref), value),
  /** [ref, amount, min?, max?] */
  addPropertyValue: (c, [ref], [, amount, lo, hi]) => setRef(c, String(ref), clamp((num(getRef(c, String(ref))) || 0) + num(amount), lo, hi)),
  /** [ref, low, high, min?, max?]: adds a uniform random amount between low and high. */
  addPropertyValueRandom: (c, [ref], [, low, high, lo, hi]) => {
    const amount = num(low) + c.rng.next() * (num(high) - num(low))
    setRef(c, String(ref), clamp((num(getRef(c, String(ref))) || 0) + amount, lo, hi))
  },
  /** [ref, factor, min?, max?] */
  multiplyPropertyValue: (c, [ref], [, factor, lo, hi]) => setRef(c, String(ref), clamp(num(getRef(c, String(ref))) * num(factor), lo, hi)),
  /** [ref, min, max, unit]: a date min..max units from today. */
  setRandomExpiration: (c, [ref], [, min, max, unit]) =>
    setRef(c, String(ref), addDuration(simulationDate(c.s), c.rng.int(num(min), num(max)), unit as DurationUnit)),
  /** Marks an innovation as available without its own event (e.g. from a combined development). */
  unlockInnovation: (c, [id]) => {
    const key = String(id)
    if (!c.s.events.completed[key]) c.s.events.completed[key] = { occurrenceCount: 1, firstOccurrenceYear: c.s.clock.leagueYear, lastOccurrenceYear: c.s.clock.leagueYear }
  },
  triggerEvent: (c, [id], [, context]) => c.queue.push({ definitionId: String(id), context: (context as Record<string, unknown>) ?? {} }),
  publishTriggerSignal: (c, [signal], [, context]) => c.signals.push({ signal: String(signal), context: (context as Record<string, unknown>) ?? {} }),
  /** Targeted recalculation hook. Nothing needs it yet: everything recalculates at its own step. */
  recalculateFactors: () => {},
  /** [type, min, max, unit] on the target player (§4.5). */
  createUnavailability: (c, _raw, [type, min, max, unit]) => {
    const p = player(c)
    if (!p) throw new Error('createUnavailability needs a player target')
    const amount = c.rng.int(num(min), num(max))
    const start = c.instance?.startDate ?? simulationDate(c.s)
    p.unavailability = [...p.unavailability, { type: type as UnavailabilityType, startDate: start, expirationDate: addDuration(start, amount, unit as DurationUnit), sourceId: c.instance?.id }]
    const label = String(unit).toLowerCase()
    c.consequences.push(`${p.firstName} ${p.lastName} is expected to be unavailable for about ${amount} ${amount === 1 ? label.slice(0, -1) : label}.`)
  },
  /** [amount] Fame change on the target player, kept within 0-100. */
  changeFame: (c, _raw, [amount]) => {
    const p = player(c)
    if (p) p.fame = Math.round(clamp(p.fame + num(amount), 0, 100))
  },
}

export function runActions(ctx: EventContext, list: ActionDefinition[] | undefined): void {
  for (const a of list ?? []) {
    const fn = ACTIONS[a.actionFunction]
    if (!fn) throw new Error(`Unknown action function: ${a.actionFunction}`)
    const raw = a.parameterList ?? []
    fn(ctx, raw, resolveParams(ctx, raw))
  }
}
