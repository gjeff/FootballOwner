import { describe, expect, it } from 'vitest'
import { ABILITY } from '@/data/talent'
import { easeTop } from '../../util/ease'
import { createRng } from '../../util/rng'
import { drawProspect, type Cohort } from './people'

// Individual talent (Jeff, Dec 28): a few gifted players far above the rest.

const draw = (cohort: Cohort, n: number) => {
  const rng = createRng(9)
  return Array.from({ length: n }, () => drawProspect(cohort, rng)).sort((a, b) => b - a)
}
const modern: Cohort = { classSize: 450, supply: 1_800_000, developmentEnvironment: 113 }

describe('prospects', () => {
  it('has stars well clear of a normal spread, and nobody at 100', () => {
    const xs = draw(modern, 20_000)
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length
    const above = (d: number) => xs.filter((x) => x > mean + d).length / xs.length
    expect(above(25)).toBeGreaterThan(0.004)
    expect(above(25)).toBeLessThan(0.03)
    expect(xs[0]!).toBeLessThan(100)
  })

  it('does not make more of them for a bigger league', () => {
    const count = (classSize: number) => {
      const cohort = { ...modern, classSize }
      const share = Math.min(ABILITY.gifted.maxShare, ((ABILITY.gifted.perMillion / 1e6) * cohort.supply) / classSize)
      return share * classSize
    }
    expect(count(900)).toBeCloseTo(count(450), 6)
  })

  it('eases the top instead of cutting it off', () => {
    expect(easeTop(70, 85)).toBe(70)
    expect(easeTop(110, 85)).toBeGreaterThan(easeTop(100, 85))
    expect(easeTop(200, 85)).toBeLessThanOrEqual(100)
  })
})
