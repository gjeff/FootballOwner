import { describe, expect, it } from 'vitest'
import { KICK_SETBACK } from '@/data/sim'
import { initialRules } from '../rules/rules'
import { missedFieldGoalSpot } from './rules'

describe('missed field goal placement (MISSED_FG_POSSESSION)', () => {
  const r = (missedFieldGoal: 'touchback' | 'lineOfScrimmage' | 'spotOfKick') => ({ missedFieldGoal, touchbackLocation: 20 })

  it('places a wide miss by the rule', () => {
    expect(missedFieldGoalSpot(r('touchback'), 35)).toBe(20)
    expect(missedFieldGoalSpot(r('lineOfScrimmage'), 35)).toBe(35)
    expect(missedFieldGoalSpot(r('spotOfKick'), 35)).toBe(35 + KICK_SETBACK)
    // Inside the 20 the defense gets the touchback spot under every rule.
    expect(missedFieldGoalSpot(r('lineOfScrimmage'), 8)).toBe(20)
    expect(missedFieldGoalSpot(r('spotOfKick'), 8)).toBe(20)
  })

  it('fields a short miss where it lands under the Touchback rule only', () => {
    // From the 45: the kick spot is 52 yards out; a 40-yard carry lands at the 12, returned 5.
    expect(missedFieldGoalSpot(r('touchback'), 45, { carry: 40, returnYards: 5 })).toBe(17)
    // A short kick that still reaches the end zone is a touchback.
    expect(missedFieldGoalSpot(r('touchback'), 45, { carry: 60, returnYards: 5 })).toBe(20)
    expect(missedFieldGoalSpot(r('lineOfScrimmage'), 45, { carry: 40, returnYards: 5 })).toBe(45)
  })

  it('starts each era with its historical rule', () => {
    const at = (year?: number) => initialRules(year).enacted.MISSED_FG_POSSESSION
    expect(at()).toBe('Touchback')
    expect(at(1920)).toBe('Touchback')
    expect(at(1966)).toBe('Touchback')
    expect(at(1983)).toBe('Line of Scrimmage')
    expect(at(2026)).toBe('Spot of Kick')
  })
})
