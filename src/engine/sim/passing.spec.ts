import { describe, expect, it } from 'vitest'
import { BASELINES_2026 } from '@/data/gameplayBaselines'
import { PASS_MATCHUP_SD } from '@/data/sim'
import { simRules } from './rules'
import { basePassShare, isLongYardage, matchupLogistic, matchupMultiplier, neutralPass } from './strategy'
import { createRng } from '../util/rng'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'

// Passing in the engine and the coach's value table (Dec 12 calibration).
const s = createNewGame({ startYear: 2026, cityId: 'green-bay-wi', teamLocationName: 'Home', leagueName: 'L', teamCount: 32, options: buildOptions('normal', getEra(2026)) }, 3)
const r = simRules(s)

describe('passing situations', () => {
  it('a fresh first-and-10 is not long yardage; later downs with most of it to go are', () => {
    expect(isLongYardage(r, 1, 10)).toBe(false)
    expect(isLongYardage(r, 1, 15)).toBe(true)
    expect(isLongYardage(r, 3, 8)).toBe(true)
    expect(isLongYardage(r, 2, 4)).toBe(false)
    expect(basePassShare(r, 3, 9)).toBeGreaterThan(basePassShare(r, 1, 10))
    expect(basePassShare(r, 3, 1)).toBeLessThan(basePassShare(r, 1, 10))
  })

  it('matchup links keep the average at the baseline', () => {
    const rng = createRng(5)
    let comp = 0
    let mult = 0
    const n = 40000
    for (let i = 0; i < n; i++) {
      const shift = rng.normal(0, 0.8 * PASS_MATCHUP_SD)
      comp += matchupLogistic(0.65, shift, 0.8 * PASS_MATCHUP_SD)
      mult += matchupMultiplier(shift, 0.8 * PASS_MATCHUP_SD)
    }
    expect(comp / n).toBeCloseTo(0.65, 2)
    expect(mult / n).toBeCloseTo(1, 1)
  })

  it('the coach sees modern passes about as the baselines describe them', () => {
    const np = neutralPass(BASELINES_2026, false)
    let thrown = np.interception
    let comp = 0
    for (const [g, p] of np.gains) {
      if (g < 0) continue
      thrown += p
      if (g > 0) comp += p
    }
    expect(comp / thrown).toBeGreaterThan(0.6)
    expect(comp / thrown).toBeLessThan(0.72)
    expect(np.interception / thrown).toBeLessThan(0.03)
  })
})
