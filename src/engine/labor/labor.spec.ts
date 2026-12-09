import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { finishYear } from '../testSupport'
import { EXPECTED_SHARE } from '@/data/labor'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { type GameState } from '@/types/game'
import type { LaborState } from '@/types/league'
import type { Player } from '@/types/people'
import { setPolicy } from '../finance/edit'
import { closeFinancialYear } from '../finance/yearEnd'
import { availableRoster, isAvailable, removeUnavailabilityFrom } from '../league/availability'
import { createRng } from '../util/rng'
import { laborHistory, pooled } from './consolidated'
import { targetHappiness } from './happiness'
import { compensatedPlayers, marketContext } from './market'
import { evolveExpectedShare, targetRelations } from './relations'
import { closeLaborYear, foundLabor, refreshSalaryReference, startLaborYear } from './yearSteps'

const start = (seed = 42) => {
  const options = buildOptions('normal', getEra(1890))
  return createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options }, seed)
}


const labor = (s: GameState) => s.leagueFinances!.labor
const withLabor = (s: GameState, patch: Partial<LaborState>): GameState => ({
  ...s,
  leagueFinances: { ...s.leagueFinances!, labor: { ...labor(s), ...patch } },
})

describe('a new league', () => {
  it('starts from the era: provisional 45% expectations, almost no leverage, no organization', () => {
    const l = labor(start())
    expect(l.expectedShare).toBe(0.45)
    expect(l.bargainingPower).toBe(5)
    expect(l.collectiveAction).toBe(false)
  })

  it('interpolates expectations for start years between the reference years', () => {
    expect(foundLabor(1906, false).expectedShare).toBeCloseTo(0.45 + (0.05 * 16) / 135, 3)
  })

  it('begins with Labor Relations at its target and players at theirs, so nobody starts in trouble', () => {
    const s = start()
    expect(labor(s).relations).toBe(targetRelations(s).target)
    const ctx = marketContext(s)
    for (const p of s.players.filter((x) => x.teamId).slice(0, 10)) expect(p.happiness).toBe(Math.round(targetHappiness(s, p, ctx)))
  })

  it('sets the salary reference from projected revenue, expectations and normal roster spots', () => {
    const s = start()
    const ref = labor(s).salaryReference!
    expect(ref.year).toBe(1890)
    expect(ref.compensatedPlayers).toBe(6 * 16)
    expect(compensatedPlayers(s)).toBe(ref.compensatedPlayers)
    expect(ref.averageSalary).toBe(Math.round((ref.projectedRevenue * ref.expectedShare) / ref.compensatedPlayers))
  })

  it('gives every player happiness and an empty unavailability list', () => {
    expect(start().players.every((p) => p.happiness >= 0 && p.happiness <= 100 && p.unavailability.length === 0)).toBe(true)
  })
})

describe('annual processing', () => {
  it('runs once: repeating the Start of League Year step or the year-end step changes nothing', () => {
    const s = start()
    expect(startLaborYear(s)).toBe(s)
    const once = closeLaborYear(closeFinancialYear(s))
    expect(labor(once).updatedYear).toBe(1890)
    expect(closeLaborYear(once)).toBe(once)
  })

  it('ignores the founding year when evolving expectations', () => {
    const s1 = finishYear(start())
    expect(s1.clock.leagueYear).toBe(1891)
    expect(labor(s1).expectedShare).toBe(0.45)
    expect(laborHistory(s1, 5)).toHaveLength(0)
  })

  it('evolves expectations once a year, and the end-of-phase refresh never evolves them again', () => {
    const s2 = finishYear(finishYear(start()))
    const share = labor(s2).expectedShare
    expect(share).not.toBe(0.45)
    expect(Math.abs(share - 0.45)).toBeLessThanOrEqual(EXPECTED_SHARE.maxChangePerYear + 1e-9)
    const refreshed = refreshSalaryReference(s2)
    expect(labor(refreshed).expectedShare).toBe(share)
    expect(labor(refreshed).salaryReference!.year).toBe(s2.clock.leagueYear)
  })

  it('records consolidated money and the final labor values in the year record', () => {
    const s1 = finishYear(start())
    const rec = s1.leagueFinances!.history[0]!
    const franchises = Object.values(s1.finances).map((f) => f.history[0]!)
    const franchiseRevenue = franchises.reduce((t, r) => t + r.revenue.tickets + r.revenue.media + r.revenue.other, 0)
    // Internal transfers are out; franchise investment income (in `other`) is in.
    expect(rec.consolidatedRevenue).toBe(franchiseRevenue + rec.revenue.media + rec.revenue.sponsorship + rec.revenue.other)
    expect(rec.playerSalaries).toBe(franchises.reduce((t, r) => t + r.expenses.players, 0))
    expect(rec.playerRevenueShare).toBeCloseTo(rec.playerSalaries / rec.consolidatedRevenue)
    expect(rec.labor.relations).toBe(labor(s1).relations)
    expect(labor(s1).updatedYear).toBe(1890)
  })

  it('pools the window by money, not by averaging margins', () => {
    const s = finishYear(finishYear(finishYear(start())))
    const recs = laborHistory(s, 5)
    const rev = recs.reduce((t, r) => t + r.consolidatedRevenue, 0)
    expect(pooled(recs).share).toBeCloseTo(recs.reduce((t, r) => t + r.playerSalaries, 0) / rev)
  })
})

describe('expected compensation share', () => {
  // Two completed years after the founding one, with chosen results.
  const withHistory = (share: number, margin: number, expected: number): GameState => {
    const s = finishYear(finishYear(finishYear(start())))
    const history = s.leagueFinances!.history.map((r) => ({
      ...r,
      consolidatedRevenue: 1_000_000,
      consolidatedExpenses: 1_000_000 * (1 - margin),
      playerSalaries: 1_000_000 * share,
    }))
    return withLabor({ ...s, leagueFinances: { ...s.leagueFinances!, history } }, { expectedShare: expected })
  }

  it('rises when owners are very profitable, but never faster than the yearly cap', () => {
    const s = withHistory(0.3, 0.3, 0.3)
    const next = evolveExpectedShare(s, labor(s))
    expect(next).toBeGreaterThan(0.3)
    expect(next - 0.3).toBeLessThanOrEqual(EXPECTED_SHARE.maxChangePerYear + 1e-9)
  })

  it('barely moves when revenue grows but profits are ordinary and pay matches', () => {
    const s = withHistory(0.3, EXPECTED_SHARE.normalMargin, 0.3)
    expect(Math.abs(evolveExpectedShare(s, labor(s)) - 0.3)).toBeLessThan(0.002)
  })

  it('accepts underpayment only slowly', () => {
    const s = withHistory(0.2, EXPECTED_SHARE.normalMargin, 0.4)
    const next = evolveExpectedShare(s, labor(s))
    expect(next).toBeLessThan(0.4)
    expect(0.4 - next).toBeLessThan(0.01)
  })

  it('stops rising at the practical ceiling', () => {
    const s = withHistory(0.9, 0.3, EXPECTED_SHARE.ceiling)
    expect(evolveExpectedShare(s, labor(s))).toBe(EXPECTED_SHARE.ceiling)
  })
})

describe('player happiness', () => {
  it('rises with pay: a generous compensation philosophy makes players happier', () => {
    const s = start()
    const p = s.players.find((x) => x.teamId === s.userFranchiseId)!
    const fin = s.finances[s.userFranchiseId]!
    const stingy = setPolicy(s, s.userFranchiseId, 'playerCompensation', 0)
    const generous = setPolicy(s, s.userFranchiseId, 'playerCompensation', 100)
    expect(fin).toBeDefined()
    expect(targetHappiness(generous, p, marketContext(generous))).toBeGreaterThan(targetHappiness(stingy, p, marketContext(stingy)))
  })

  it('stays within 0-100 after many seasons', () => {
    let s = start()
    for (let i = 0; i < 5; i++) s = finishYear(s)
    expect(s.players.every((p) => p.happiness >= 0 && p.happiness <= 100)).toBe(true)
  })
})

describe('player availability', () => {
  const at = '1890-10-08'
  const player = (u: Player['unavailability']): Player => ({ ...start().players[0]!, unavailability: u })

  it('needs every reason to be gone: ending a strike leaves an injury in force', () => {
    const p = player([
      { type: 'STRIKE', startDate: '1890-10-01', expirationDate: null, sourceId: 'strike-1' },
      { type: 'INJURY', startDate: '1890-09-20', expirationDate: '1890-12-15' },
    ])
    expect(isAvailable(p, at)).toBe(false)
    const [afterStrike] = removeUnavailabilityFrom([p], 'strike-1')
    expect(afterStrike!.unavailability).toHaveLength(1)
    expect(isAvailable(afterStrike!, at)).toBe(false)
    expect(isAvailable(afterStrike!, '1890-12-15')).toBe(true)
  })

  it('ignores records that have not started yet', () => {
    const p = player([{ type: 'SUSPENSION', startDate: '1891-03-01', expirationDate: null }])
    expect(isAvailable(p, at)).toBe(true)
  })

  it('leaves unavailable players out of the available roster but under contract', () => {
    const s = start()
    const mine = s.players.filter((p) => p.teamId === s.userFranchiseId)
    const hurt = mine[0]!.id
    const players = s.players.map((p) =>
      p.id === hurt ? { ...p, unavailability: [{ type: 'INJURY' as const, startDate: '1890-03-01', expirationDate: null }] } : p,
    )
    expect(availableRoster({ ...s, players }, s.userFranchiseId)).toHaveLength(mine.length - 1)
  })
})

it('uses a seeded RNG for happiness noise, so a replay matches', () => {
  expect(createRng(1).next()).toBe(createRng(1).next())
  const a = finishYear(start(9))
  const b = finishYear(start(9))
  expect(a.players.map((p) => p.happiness)).toEqual(b.players.map((p) => p.happiness))
})
