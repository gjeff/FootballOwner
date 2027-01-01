import { describe, expect, it } from 'vitest'
import { BASE } from '@/data/finance'
import { GAME_WEEK_STEPS } from '../phases/hooks'
import { applyChanges, changeList, KNOBS, runFinanceLab, type FinanceLabConfig } from './financeLab'
import { METRICS, seriesOf } from './financeMetrics'

const cfg: FinanceLabConfig = { startYear: 1890, leagueType: 'new', years: 3, seed: 5, quickGames: true, acceptRules: 0.3, changes: {} }

describe('Financial Simulation', () => {
  const plain = [...runFinanceLab(cfg)]

  it('notes every year, and each team\'s parts add up to its totals', () => {
    expect(plain.map((y) => y.year)).toEqual([1890, 1891, 1892])
    for (const y of plain) {
      for (const t of y.teams) {
        expect(t.tickets + t.media + t.league + t.other).toBe(t.revenue)
        expect(t.players + t.staff + t.facilities + t.otherCosts).toBe(t.costs)
        expect(t.revenue - t.costs).toBe(t.profit)
        expect(t.attendance).toBeGreaterThan(0)
      }
      expect(y.teams.some((t) => t.wins > 0)).toBe(true)
    }
    for (const m of METRICS) expect(seriesOf([plain], m, true).every((p) => Number.isFinite(p.value))).toBe(true)
  })

  it('gives the same league the same money every time', () => {
    expect([...runFinanceLab(cfg)]).toEqual(plain)
  })

  it('uses a changed number for the run only, and puts everything back', () => {
    const [price, steps] = [BASE.ticketPrice, [...GAME_WEEK_STEPS]]
    const dear = [...runFinanceLab({ ...cfg, years: 1, changes: { ticketPrice: price * 2 } })]
    expect(dear[0]!.teams[0]!.price).toBeCloseTo(plain[0]!.teams[0]!.price * 2, 1)
    expect(BASE.ticketPrice).toBe(price)
    expect(GAME_WEEK_STEPS).toEqual(steps)
  })

  it('can start an existing league\'s players at a share of its revenue', () => {
    const old = { ...cfg, startYear: 1933, leagueType: 'existing' as const, years: 1 }
    const fixed = [...runFinanceLab(old)][0]!
    const shared = [...runFinanceLab({ ...old, changes: { startingShare: 0.45 } })][0]!
    expect(fixed.league.playerShare).toBeLessThan(0.15)
    expect(shared.league.playerShare).toBeGreaterThan(0.3)
    expect(shared.league.expectedShare).toBeCloseTo(0.45, 1)
  })

  it('can change and restore every number it offers', () => {
    const all = Object.fromEntries(KNOBS.filter((k) => k.now !== null).map((k) => [k.id, k.now! * 2]))
    const before = JSON.stringify(BASE)
    applyChanges(all)
    expect(JSON.stringify(BASE)).not.toBe(before)
    applyChanges({})
    expect(JSON.stringify(BASE)).toBe(before)
    expect(changeList({ ticketPrice: 60 })).toContain('52 -> 60')
  })
})
