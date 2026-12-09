import { EVENT_CATALOG } from '@/data/events'
import { EXPOSURE } from '@/data/news'
import { REACH_BASE, type FanLevel } from '@/data/popularity'
import type { GameState } from '@/types/game'
import { hasRule, type RulesView } from '../rules/rules'

// Innovations as background factors (Events & News §14). An innovation exists once its event
// has occurred; its effects then spread along an S-curve over its adoption years, so reach
// doesn't jump the year television is invented.

export type EventsView = { clock: Pick<GameState['clock'], 'leagueYear'> } & Partial<RulesView> & {
  events?: Pick<GameState['events'], 'completed'>
}

export const hasInnovation = (s: EventsView, id: string): boolean => !!s.events?.completed[id]

/** 0 before the innovation, rising to 1 over its adoption years. */
export function adoption(s: EventsView, id: string, year: number = s.clock.leagueYear): number {
  const rec = s.events?.completed[id]
  if (!rec) return 0
  const def = EVENT_CATALOG.definitions.find((d) => d.id === id)
  const years = def?.innovationData?.adoptionYears ?? 0
  if (years <= 0) return year >= rec.firstOccurrenceYear ? 1 : 0
  const t = Math.min(1, Math.max(0, (year - rec.firstOccurrenceYear) / years))
  return t * t * (3 - 2 * t)
}

const spreading = EVENT_CATALOG.definitions.filter((d) => d.innovationData?.reach || d.innovationData?.exposure)

/** How far each fan level can be reached this year (Popularity §14.3): the base plus media and transport. */
export function reachIn(s: EventsView, year: number = s.clock.leagueYear): Record<FanLevel, number> {
  const out = { ...REACH_BASE }
  for (const d of spreading) {
    const r = d.innovationData?.reach
    if (!r) continue
    const a = adoption(s, d.id, year)
    out.market += (r.market ?? 0) * a
    out.national += (r.national ?? 0) * a
  }
  return { metro: Math.min(1, out.metro), market: Math.min(1, out.market), national: Math.min(1, out.national) }
}

/** How readily off-field incidents become public (§18.7). */
export function newsExposure(s: EventsView): number {
  let e = EXPOSURE.base
  for (const d of spreading) e += (d.innovationData?.exposure ?? 0) * adoption(s, d.id)
  return Math.min(EXPOSURE.limits[1], Math.max(EXPOSURE.limits[0], e))
}

/** What a setting or capability needs before it matters. Empty = always available. */
export interface Gate {
  innovation?: string
  rule?: string
}

export const isGateOpen = (s: EventsView, gate: Gate | undefined): boolean =>
  !gate || ((!gate.innovation || hasInnovation(s, gate.innovation)) && (!gate.rule || (!!s.rules && hasRule({ rules: s.rules, events: s.events }, gate.rule))))
