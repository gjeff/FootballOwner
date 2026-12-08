import { describe, expect, it } from 'vitest'
import type { SeasonShape } from '@/types/calendar'
import { PHASES } from '@/types/game'
import { buildYearPlan, CalendarError, nextPhase, phaseEnd, weeksIn } from './plan'
import { daysBetween } from './dates'

const shape = (over: Partial<SeasonShape> = {}): SeasonShape => ({
  draftEnabled: false,
  preseasonWeeks: 0,
  regularSeasonWeeks: 6,
  playoffWeeks: 0,
  championshipGame: true,
  ...over,
})

describe('buildYearPlan', () => {
  it('opens Sep 1 at seven-day spacing when the season fits (1890 initial shape)', () => {
    const plan = buildYearPlan(1890, shape())
    expect(plan.phases.RegularSeason.start).toBe('1890-09-01')
    expect(plan.spacing.season).toBe(7)
    const regular = weeksIn(plan, 'RegularSeason')
    expect(regular).toHaveLength(6)
    expect(regular[5]!.date).toBe('1890-10-06')
    // No extra gap before the title game.
    expect(weeksIn(plan, 'Championship')[0]!.date).toBe('1890-10-13')
  })

  it('opens earlier, then compresses, as the season grows', () => {
    // 22 weeks from Sep 1 end Jan 26 and the final is Feb 23: fits.
    expect(buildYearPlan(2000, shape({ regularSeasonWeeks: 22, playoffWeeks: 3 })).phases.RegularSeason.start).toBe('2000-09-01')
    // 26 weeks + 4 postseason weeks no longer fits from Sep 1, but does from earlier.
    const earlier = buildYearPlan(2000, shape({ regularSeasonWeeks: 26, playoffWeeks: 3 }))
    expect(earlier.spacing.season).toBe(7)
    expect(earlier.phases.RegularSeason.start < '2000-09-01').toBe(true)
    expect(earlier.phases.RegularSeason.start >= '2000-08-01').toBe(true)
    // The maximum: 50 games + 5 byes from Aug 1 needs compression.
    const max = buildYearPlan(2000, shape({ regularSeasonWeeks: 55, playoffWeeks: 4 }))
    expect(max.phases.RegularSeason.start).toBe('2000-08-01')
    expect(max.spacing.season).toBeLessThan(7)
  })

  it('always respects the season bounds', () => {
    for (const regularSeasonWeeks of [2, 10, 17, 30, 45, 55]) {
      for (const playoffWeeks of [0, 2, 5]) {
        const plan = buildYearPlan(1950, shape({ regularSeasonWeeks, playoffWeeks, preseasonWeeks: 10 }))
        const regular = weeksIn(plan, 'RegularSeason')
        expect(regular.at(-1)!.date <= '1951-01-31').toBe(true)
        expect(weeksIn(plan, 'Championship')[0]!.date <= '1951-02-27').toBe(true)
        expect(weeksIn(plan, 'Preseason')[0]!.date >= '1950-07-02').toBe(true)
        expect(plan.phases.RegularSeason.start >= '1950-08-01').toBe(true)
      }
    }
  })

  it('places the preseason right before the opener, compressing only if needed', () => {
    const four = buildYearPlan(1978, shape({ preseasonWeeks: 4, regularSeasonWeeks: 16 }))
    const pre = weeksIn(four, 'Preseason')
    expect(four.spacing.preseason).toBe(7)
    expect(daysBetween(pre.at(-1)!.date, four.phases.RegularSeason.start)).toBe(7)
    // Ten preseason weeks don't fit between Jul 2 and Sep 1 at seven days.
    expect(buildYearPlan(1978, shape({ preseasonWeeks: 10 })).spacing.preseason).toBeLessThan(7)
  })

  it('keeps every Game Week in date order with phases in workflow order', () => {
    const plan = buildYearPlan(1990, shape({ draftEnabled: true, preseasonWeeks: 4, regularSeasonWeeks: 17, playoffWeeks: 3 }))
    const dates = plan.weeks.map((w) => w.date)
    expect([...dates].sort()).toEqual(dates)
    const active = PHASES.filter((p) => !plan.phases[p].skipped).map((p) => plan.phases[p].start)
    expect([...active].sort()).toEqual(active)
    expect(plan.phases.EndOfLeagueYear.start).toBe('1991-02-28')
    expect(plan.end).toBe('1991-03-01')
  })

  it('skips phases the shape has no use for', () => {
    const plan = buildYearPlan(1890, shape({ championshipGame: false }))
    expect(plan.phases.Draft.skipped).toBe(true)
    expect(plan.phases.Preseason.skipped).toBe(true)
    expect(plan.phases.Playoffs.skipped).toBe(true)
    expect(plan.phases.Championship.skipped).toBe(true)
    expect(nextPhase(plan, 'FreeAgency')).toBe('OffseasonWorkouts')
    expect(nextPhase(plan, 'TrainingCamp')).toBe('RegularSeason')
    expect(nextPhase(plan, 'RegularSeason')).toBe('EndOfLeagueYear')
    expect(nextPhase(plan, 'EndOfLeagueYear')).toBeNull()
    expect(phaseEnd(plan, 'RegularSeason')).toBe('1891-02-28')
    expect(phaseEnd(plan, 'EndOfLeagueYear')).toBe('1891-03-01')
  })

  it('rejects shapes that cannot fit', () => {
    expect(() => buildYearPlan(1890, shape({ regularSeasonWeeks: 0 }))).toThrow(CalendarError)
    expect(() => buildYearPlan(1890, shape({ regularSeasonWeeks: 200 }))).toThrow(CalendarError)
  })
})
