import { seasonPlayed } from '../ledger'
import { leagueMoney } from './preview'
import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { finishYear } from '../../testSupport'
import { buildOptions } from '../../league/difficulty'
import { createNewGame } from '../../league/newGame'
import { advance } from '../../phases/advance'
import { type GameState } from '@/types/game'
import type { LeagueFinances } from '@/types/league'
import { setPolicy } from '../edit'
import { projectFinances, sum } from '../projection'
import { closeFinancialYear } from '../yearEnd'
import { lockFinancialExpectations } from '../yearStart'
import { generateOpportunities } from '../media'
import { createRng } from '../../util/rng'
import { replaceFranchise, respondToLeagueMedia, setLeagueMarketing, shrinkLeague } from './edit'
import { projectLeague, zeroLeagueExpenses, zeroLeagueRevenue } from './projection'
import { allocate, computeShares, METHODS, settlementShares } from './shares'

const start = (seed = 42, fold = true) => {
  const options = { ...buildOptions('normal', getEra(1890)), allowTeamsToFold: fold }
  return createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options }, seed)
}


const withLeague = (s: GameState, patch: Partial<LeagueFinances>): GameState => ({ ...s, leagueFinances: { ...s.leagueFinances!, ...patch } })

describe('league founding', () => {
  it('opens the books with equal shares, no sharing and an unknown league', () => {
    const lf = start().leagueFinances!
    expect(Object.values(lf.shares)).toHaveLength(6)
    expect(sum(lf.shares)).toBeCloseTo(1)
    expect(lf.revenueSharing).toBe(0)
    expect(lf.distributionMethod).toBe('equal')
    expect(lf.marketing).toBe(50)
  })

  it('raises no failure decisions in a healthy league', () => {
    expect(start().decisions.filter((d) => d.kind === 'franchiseFailure')).toEqual([])
  })
})

describe('settlement', () => {
  it('splits the whole league result among the franchises and returns the league to zero', () => {
    const s0 = start()
    const projected = projectLeague(s0)!
    const s1 = finishYear(s0)
    const rec = s1.leagueFinances!.history[0]!
    // Fans move every Game Week now (Popularity §24.4), so the league's audience-based revenue ends
    // the year a little off the March projection.
    expect(Math.abs(rec.net - projected.totals.net)).toBeLessThanOrEqual(Math.max(5, Math.abs(projected.totals.net) * 0.02))
    expect(sum(rec.distributions)).toBe(rec.net)
    expect(s1.leagueFinances!.cash).toBe(0)
    // Each franchise's League line is exactly its distribution (no sharing yet).
    for (const [id, d] of Object.entries(rec.distributions)) expect(s1.finances[id]!.history[0]!.revenue.league).toBe(d)
  })

  it('books the assessment before interest, so a league deficit counts this year', () => {
    const s = start()
    const fin = s.finances[s.userFranchiseId]!
    const indebted = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...fin, cash: -50_000 } } }
    const closed = closeFinancialYear(lockFinancialExpectations(indebted))
    const rec = closed.finances[s.userFranchiseId]!.history[0]!
    expect(rec.revenue.league).toBeLessThan(0) // the early league runs a deficit
    expect(rec.interestExpense).toBe(Math.round(-(rec.endingCash + rec.interestExpense) * fin.borrowingRate))
  })

  it('takes revenue sharing as franchise revenue is earned, and pays it back out', () => {
    const s0 = withLeague(start(), { revenueSharing: 0.1 })
    const p = projectFinances(s0, s0.userFranchiseId)!
    expect(p.estimate.contributions).toBeGreaterThan(0)
    const s1 = closeFinancialYear(lockFinancialExpectations(s0))
    const rec = s1.leagueFinances!.history[0]!
    expect(rec.revenue.contributions).toBeGreaterThan(0)
    // Franchise League lines net out to the league's own (non-sharing) result.
    const franchiseLeagueLines = Object.keys(rec.distributions).reduce((t, id) => t + s1.finances[id]!.history[0]!.revenue.league, 0)
    expect(franchiseLeagueLines).toBe(rec.net - rec.revenue.contributions)
    // Sharing applies to gross operating revenue, and outside revenue is counted once.
    expect(rec.consolidatedRevenue).toBeGreaterThan(rec.revenue.contributions * 9)
  })

  it('allocates exactly, even with rounding', () => {
    const out = allocate(-1001, { a: 1 / 3, b: 1 / 3, c: 1 / 3 })
    expect(sum(out)).toBe(-1001)
  })

  it('closes once', () => {
    const once = closeFinancialYear(start())
    expect(closeFinancialYear(once).leagueFinances).toEqual(once.leagueFinances)
  })
})

describe('projections', () => {
  it('includes the projected distribution in the franchise League line and Expected Annual', () => {
    const s = start()
    const p = projectFinances(s, s.userFranchiseId)!
    expect(p.projectedDistribution).toBe(projectLeague(s)!.distributions[s.userFranchiseId])
    expect(p.revenue.league.projected).toBe(p.projectedDistribution)
    const locked = lockFinancialExpectations(s)
    expect(locked.finances[s.userFranchiseId]!.expected!.revenue.league).toBe(p.projectedDistribution)
  })

  it('moves with the league marketing budget', () => {
    const s = start()
    const base = projectLeague(s)!
    const heavy = projectLeague(setLeagueMarketing(s, 90))!
    expect(heavy.expenses.marketing.projected).toBeGreaterThan(base.expenses.marketing.projected)
    expect(heavy.distributions[s.userFranchiseId]!).toBeLessThan(base.distributions[s.userFranchiseId]!)
    expect(heavy.marketing.strength).toBeGreaterThan(1)
    expect(setLeagueMarketing({ ...s, clock: { ...s.clock, phase: 'RegularSeason' } }, 90).leagueFinances!.marketing).toBe(50)
  })

  it('counts franchise marketing as an Other expense, with diminishing returns', () => {
    const s = start()
    const low = projectFinances(setPolicy(s, s.userFranchiseId, 'marketing', 0), s.userFranchiseId)!.estimate.marketing
    const mid = projectFinances(s, s.userFranchiseId)!.estimate.marketing
    const high = projectFinances(setPolicy(s, s.userFranchiseId, 'marketing', 100), s.userFranchiseId)!.estimate.marketing
    expect(mid.strength).toBeCloseTo(1)
    expect(high.annualCost - mid.annualCost).toBeGreaterThan(mid.annualCost - low.annualCost)
    expect(high.strength - mid.strength).toBeLessThan(mid.strength - low.strength)
  })
})

describe('money so far (Jeff, Dec 29)', () => {
  it('builds up with the games played, without changing where the year is heading', () => {
    const s = start()
    const before = projectLeague(s)!
    expect(before.toDate).toEqual({ revenue: 0, expenses: 0, net: 0 })
    const game = (i: number) => ({ id: `g${i}`, phase: 'RegularSeason', played: i < 1 })
    const half = { ...s, season: { year: s.clock.leagueYear, games: [game(0), game(1)], box: {}, standings: {}, players: {}, payroll: {}, paidWeeks: 0 } } as unknown as GameState
    expect(seasonPlayed(half)).toBe(0.5)
    const p = projectLeague(half)!
    expect(p.toDate.expenses).toBeGreaterThan(p.totals.expenses * 0.49)
    expect(p.toDate.expenses).toBeLessThan(p.totals.expenses * 0.51)
    expect(sum(p.distributions)).toBe(p.totals.net)
  })
  it("moves a franchise's cash with the games played, and still ends the year in the same place", () => {
    const s = withLeague(start(), { revenueSharing: 0.1 })
    const id = s.userFranchiseId
    expect(projectFinances(s, id)!.cashToDate).toBe(s.finances[id]!.cash)
    const games = [0, 1].map((i) => ({ id: `g${i}`, phase: 'RegularSeason', played: i < 1 }))
    const half = { ...s, season: { year: s.clock.leagueYear, games, box: {}, standings: {}, players: {}, payroll: {}, paidWeeks: 0 } } as unknown as GameState
    const p = projectFinances(half, id)!
    const lines = [...Object.values(p.revenue), ...Object.values(p.expenses)]
    expect(lines.every((l) => l.actualYtd + l.forecastRemaining === l.projected)).toBe(true)
    expect(p.expenses.staff.actualYtd / p.expenses.staff.projected).toBeCloseTo(0.5, 1)
    expect(p.cashToDate - half.finances[id]!.cash).toBe(sum(Object.fromEntries(Object.entries(p.revenue).map(([k, l]) => [k, l.actualYtd]))) - sum(Object.fromEntries(Object.entries(p.expenses).map(([k, l]) => [k, l.actualYtd]))))
    expect(p.projectedCash).toBe(half.finances[id]!.cash + p.totals.profit)
  })
  it('says what sharing costs and returns, everyone together coming out even', () => {
    const s = start()
    const all = s.franchises.map((f) => leagueMoney(s, f.id).sharing(20, 'Equal'))
    const pays = all.reduce((t, x) => t + x.pays, 0)
    expect(pays).toBeGreaterThan(0)
    expect(all.reduce((t, x) => t + x.back, 0)).toBeCloseTo(pays, 3)
    expect(leagueMoney(s, s.userFranchiseId).sharing(0, 'Equal')).toEqual({ pays: 0, back: 0 })
  })
})

describe('shares', () => {
  it('gives a franchise with no history the average weight', () => {
    let s = finishYear(start())
    s = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...s.finances[s.userFranchiseId]!, history: [] } } }
    const shares = computeShares(s, 'value')
    const others = Object.entries(shares).filter(([id]) => id !== s.userFranchiseId).map(([, v]) => v)
    expect(sum(shares)).toBeCloseTo(1)
    expect(shares[s.userFranchiseId]).toBeCloseTo(others.reduce((a, b) => a + b, 0) / others.length)
  })

  it('Value favors the least valuable franchise, and charges the most valuable for a loss (Jeff, Dec 30)', () => {
    let s = finishYear(start())
    const [poor, rich] = s.franchises.map((f) => f.id)
    s = { ...s, finances: Object.fromEntries(Object.entries(s.finances).map(([id, f]) => [id, { ...f, history: f.history.map((h) => ({ ...h, franchiseValue: id === poor ? 100_000 : id === rich ? 900_000 : 400_000 })) }])) }
    const lf = { ...s.leagueFinances!, distributionMethod: METHODS.Value!, shares: computeShares(s, METHODS.Value!) }
    const gain = settlementShares(s, lf, 1000)
    const loss = settlementShares(s, lf, -1000)
    expect(sum(gain)).toBeCloseTo(1)
    expect(gain[poor!]).toBe(Math.max(...Object.values(gain)))
    expect(gain[rich!]).toBe(Math.min(...Object.values(gain)))
    expect(loss[rich!]).toBe(Math.max(...Object.values(loss)))
  })

  it('falls back to equal when the method has nothing to go on', () => {
    const s = start()
    expect(computeShares(s, 'wins')).toEqual(computeShares(s, 'equal'))
    expect(computeShares(s, 'revenue')).toEqual(computeShares(s, 'equal'))
  })
})

describe('Financial Assistance (Jeff, Dec 30)', () => {
  const assisted = () => {
    let s = finishYear(start())
    s = withLeague(s, { closed: false, cash: 0, distributionMethod: 'inverseRevenue', shares: computeShares(s, 'inverseRevenue') })
    const own = (id: string) => { const r = s.finances[id]!.history.at(-1)!.revenue; return sum(r) - r.league }
    const ids = s.franchises.map((f) => f.id).sort((a, b) => own(a) - own(b))
    return { s, lf: s.leagueFinances!, poorest: ids[0]!, richest: ids.at(-1)! }
  }
  it('gives a surplus mostly to the teams that earned least, and a loss mostly to those that earned most', () => {
    const { s, lf, poorest, richest } = assisted()
    const gain = allocate(100_000, settlementShares(s, lf, 100_000))
    const loss = allocate(-100_000, settlementShares(s, lf, -100_000))
    expect(gain[poorest]!).toBeGreaterThan(gain[richest]!)
    expect(loss[richest]!).toBeLessThan(loss[poorest]!)
    expect(sum(loss)).toBe(-100_000)
  })
  it('leaves every other method the same either way', () => {
    const { s, lf } = assisted()
    const byRevenue = { ...lf, distributionMethod: 'revenue' as const, shares: computeShares(s, 'revenue') }
    expect(settlementShares(s, byRevenue, -1)).toBe(byRevenue.shares)
  })
})

describe('player pensions (Jeff, Dec 30)', () => {
  const withPension = (s: GameState, percent: number): GameState => ({
    ...s,
    events: { ...s.events, completed: { ...s.events.completed, PLAYER_PENSION_DISCOVERY: {} as never } },
    rules: { ...s.rules, enacted: { ...s.rules.enacted, PLAYER_PENSION_CONTRIBUTION: percent } },
  })
  it('costs the league a share of last year\'s payroll, out of what the teams get', () => {
    const s = finishYear(start())
    const open = withLeague(s, { closed: false, gamesProcessed: 0, cash: 0, actual: { revenue: zeroLeagueRevenue(), expenses: zeroLeagueExpenses() } })
    const without = projectLeague(withPension(open, 0))!
    const p = projectLeague(withPension(open, 5))!
    const cost = Math.round(open.leagueFinances!.history.at(-1)!.playerSalaries * 0.05)
    expect(cost).toBeGreaterThan(0)
    expect(p.expenses.pensions.projected).toBe(cost)
    expect(without.totals.net - p.totals.net).toBe(cost)
    // Not pay: the players' share of revenue doesn't move.
    expect(p.labor).toEqual(without.labor)
  })
  it('is settled at year end, also in a save from before it existed', () => {
    const s = withPension(start(), 5)
    const { pensions: _, ...older } = zeroLeagueExpenses()
    const closed = closeFinancialYear(withLeague(s, { actual: { revenue: zeroLeagueRevenue(), expenses: older as ReturnType<typeof zeroLeagueExpenses> } }))
    const rec = closed.leagueFinances!.history[0]!
    expect(rec.expenses.pensions).toBeGreaterThan(0)
    expect(sum(rec.distributions)).toBe(rec.net)
  })
})

describe('media exclusivity', () => {
  const tvYear = (s: GameState): GameState => ({ ...s, clock: { ...s.clock, leagueYear: 1950 } })

  it('withdraws pending local offers of an exclusive type and stops new ones', () => {
    let s = tvYear(start())
    const lf = s.leagueFinances!
    s = withLeague(s, {
      media: {
        agreements: [],
        opportunities: [{ id: 'lm', category: 'television', year: 1950, headline: '', blurb: '', proposals: [{ id: 'lm-a', organization: 'Net', annualAmount: 1000, duration: 5, exclusive: true, popularity: 'high' }] }],
      },
    })
    const me = s.finances[s.userFranchiseId]!
    const localTv = { id: 'loc', category: 'television' as const, year: 1950, headline: '', blurb: '', offers: [] }
    const localRadio = { ...localTv, id: 'loc-r', category: 'radio' as const }
    s = { ...s, finances: { ...s.finances, [s.userFranchiseId]: { ...me, media: { agreements: [], opportunities: [localTv, localRadio] } } } }

    s = respondToLeagueMedia(s, 'lm', 'lm-a')
    expect(s.leagueFinances!.media.agreements).toHaveLength(1)
    expect(s.finances[s.userFranchiseId]!.media.opportunities.map((o) => o.id)).toEqual(['loc-r'])
    expect(lf.media.agreements).toHaveLength(0) // untouched original

    for (let seed = 1; seed < 20; seed++) {
      const fresh = { ...s.finances[s.userFranchiseId]!, media: { agreements: [], opportunities: [] } }
      const opps = generateOpportunities(s, s.userFranchiseId, fresh, createRng(seed))
      expect(opps.some((o) => o.category === 'television')).toBe(false)
    }
  })

  it('lets AI owners answer local offers only when the phase ends', () => {
    const s = start(7)
    const ai = Object.values(s.finances).filter((f) => f.owner)
    expect(ai.every((f) => f.media.agreements.length === 0)).toBe(true)
    const after = lockFinancialExpectations(s)
    expect(Object.values(after.finances).every((f) => f.media.opportunities.length === 0)).toBe(true)
  })
})

describe('franchise failure', () => {
  /** Run a year with one AI franchise drowning in debt. */
  function failOne(fold = true) {
    const s = start(42, fold)
    const victim = s.franchises.find((t) => t.id !== s.userFranchiseId)!.id
    const fin = s.finances[victim]!
    // Ratings fall one step a year, so start one step above failure.
    const broke = { ...s, finances: { ...s.finances, [victim]: { ...fin, cash: -10_000_000, creditRating: 'C' as const } } }
    return { s: finishYear(broke), victim }
  }

  it('asks the player to decide at the next Start of League Year', () => {
    const { s, victim } = failOne()
    expect(s.clock.phase).toBe('StartOfLeagueYear')
    expect(s.leagueFinances!.failures).toEqual([victim])
    // A mandatory decision: advancement won't move past it.
    // Other (optional) decisions such as media offers may also be waiting, depending on the seed.
    // The owner may also have a staff vacancy to fill at the same Start of League Year.
    const mandatory = s.decisions.filter((d) => d.mandatory && d.kind === 'franchiseFailure')
    expect(mandatory).toHaveLength(1)
    expect(mandatory[0]!.refs.franchiseId).toBe(victim)
    expect(advance(s, { kind: 'endOfPhase' }).state).toBe(s)
  })

  it('can shrink the league, freeing the people and re-splitting the shares', () => {
    const { s, victim } = failOne()
    const next = shrinkLeague(s, victim)
    expect(next.franchises.map((t) => t.id)).not.toContain(victim)
    expect(next.finances[victim]).toBeUndefined()
    expect(next.players.some((p) => p.teamId === victim)).toBe(false)
    expect(Object.keys(next.leagueFinances!.shares)).toHaveLength(5)
    expect(sum(next.leagueFinances!.shares)).toBeCloseTo(1)
    expect(next.decisions.filter((d) => d.kind === 'franchiseFailure')).toEqual([])
    expect(next.foldedFranchises.map((t) => t.id)).toContain(victim)
  })

  it('can find a new owner for the same market', () => {
    const { s, victim } = failOne()
    const next = replaceFranchise(s, victim)
    expect(next.franchises.map((t) => t.id)).toContain(victim)
    expect(next.finances[victim]!.cash).toBeGreaterThan(0)
    expect(next.finances[victim]!.history).toHaveLength(0)
    expect(next.leagueFinances!.failures).toHaveLength(0)
  })

  it('leaves failing AI teams at D when teams may not fold', () => {
    const { s, victim } = failOne(false)
    expect(s.leagueFinances!.failures).toHaveLength(0)
    expect(s.finances[victim]!.creditRating).toBe('D')
    expect(s.franchises.map((t) => t.id)).toContain(victim)
  })
})

describe('history', () => {
  it('records values, the price level and labor metrics each year', () => {
    let s = start()
    for (let i = 0; i < 3; i++) s = finishYear(s)
    const h = s.leagueFinances!.history
    expect(h.map((r) => r.year)).toEqual([1890, 1891, 1892])
    const r = h[2]!
    expect(r.combinedValue).toBe(Object.values(s.finances).reduce((t, f) => t + f.franchiseValue, 0))
    expect(r.priceLevel).toBeGreaterThan(0)
    expect(r.playerRevenueShare).toBeGreaterThan(0)
    expect(r.playerRevenueShare).toBeLessThan(1)
  })
})
