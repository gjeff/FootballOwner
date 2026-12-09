import type { GameState, Phase } from '@/types/game'
import { addDays, addDuration, daysBetween, isoDate, monthOf, yearOf } from './dates'
import { phaseEnd } from './plan'

// Spans of simulated time, for anything that happens "during" a phase (events, news).

export interface Period {
  from: string
  /** Exclusive. */
  to: string
}

type CalendarView = Pick<GameState, 'clock' | 'yearPlan'>

/** The span of a phase this League Year: from its start to the next phase in use. */
export function phasePeriod(s: CalendarView, phase: Phase = s.clock.phase): Period {
  const plan = s.yearPlan
  if (!plan) throw new Error('No calendar for the current League Year.')
  return { from: plan.phases[phase].start, to: phaseEnd(plan, phase) }
}

/** Today. */
export const simulationDate = (s: CalendarView) => s.clock.date

/** The months a period touches, in order (1-12). */
export function monthsIn(p: Period): number[] {
  const out: number[] = []
  let d = p.from.slice(0, 7) + '-01'
  while (d < p.to) {
    out.push(monthOf(d))
    d = addDuration(d, 1, 'Months')
  }
  return out
}

/** Whether a MM-DD window (which may cross New Year, e.g. 12-15 to 01-05) overlaps a period. */
export function periodTouchesWindow(p: Period, start: string, end: string): boolean {
  for (let y = yearOf(p.from) - 1; y <= yearOf(p.to); y++) {
    const from = isoDate(y, start)
    const to = start <= end ? isoDate(y, end) : isoDate(y + 1, end)
    if (from < p.to && to >= p.from) return true
  }
  return false
}

/**
 * A date inside the period for something that happened during it, restricted to the given
 * months when possible (a Christmas story is dated in December). `u` is a uniform draw in [0, 1).
 */
export function dateWithin(p: Period, u: number, months?: number[]): string {
  const days = Math.max(1, daysBetween(p.from, p.to))
  const candidates: string[] = []
  for (let i = 0; i < days; i++) {
    const d = addDays(p.from, i)
    if (!months || months.includes(monthOf(d))) candidates.push(d)
  }
  const list = candidates.length ? candidates : [p.from]
  return list[Math.min(list.length - 1, Math.floor(u * list.length))]!
}
