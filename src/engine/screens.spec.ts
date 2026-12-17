import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from './league/difficulty'
import { advance } from './phases/advance'
import { leagueAverageSettings, resetTeamSettings, setTeamAllocation, setTeamSetting } from './league/teamSettings'
import { baselineTeamSettings } from './league/defaults'
import { budgetCosts, estimateStaff } from './finance/estimators'
import { dropSettledMediaDecisions, mediaDecisionId, raiseMediaDecisions } from './finance/decisions'
import { respondToMediaOpportunity } from './finance/edit'
import { finishYear, hireStaffAsSuggested, SUPPORTED, createStaffedGame } from './testSupport'

// Step 6b: what the management screens call — Team Settings edits and expiring media offers.

const start = (seed = 42) =>
  createStaffedGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    seed,
  )
const mine = (s: ReturnType<typeof start>) => s.franchises.find((f) => f.id === s.userFranchiseId)!.settings

describe('Team Settings', () => {
  it('rebalances the allocation to 100 and allows the extremes', () => {
    let s = setTeamAllocation(start(), start().userFranchiseId, 'offense', 70)
    const a = mine(s).allocation
    expect(a.offense).toBe(70)
    expect(a.offense + a.defense + a.specialTeams).toBe(100)
    s = setTeamAllocation(s, s.userFranchiseId, 'offense', 100)
    expect(mine(s).allocation).toEqual({ offense: 100, defense: 0, specialTeams: 0 })
  })

  it('clamps sliders, leaves AI franchises alone and resets to the league default', () => {
    const s0 = start()
    let s = setTeamSetting(s0, s0.userFranchiseId, 'winNowVsFuture', 140)
    expect(mine(s).winNowVsFuture).toBe(100)
    for (const f of s.franchises.filter((x) => x.id !== s.userFranchiseId)) {
      expect(f.settings).toEqual(s0.franchises.find((x) => x.id === f.id)!.settings)
    }
    s = resetTeamSettings(s, s.userFranchiseId, ['winNowVsFuture'])
    expect(mine(s).winNowVsFuture).toBe(baselineTeamSettings(1890).winNowVsFuture)
  })

  it('averages the other franchises for the slider markers', () => {
    const s = start()
    const avg = leagueAverageSettings(s)
    expect(avg.allocation.offense + avg.allocation.defense + avg.allocation.specialTeams).toBeGreaterThanOrEqual(98)
    expect(avg.scoutingBudget).toBeGreaterThan(0)
  })

  it('charges the budgets as part of staff costs, more at higher settings', () => {
    const s = start()
    const lo = budgetCosts(s, 20, 20)
    const hi = budgetCosts(s, 80, 80)
    expect(hi.coachingSupport).toBeGreaterThan(lo.coachingSupport)
    expect(hi.scouting).toBeGreaterThan(lo.scouting)
    const raised = setTeamSetting(s, s.userFranchiseId, 'coachingSupportBudget', 90)
    expect(estimateStaff(raised, s.userFranchiseId)).toBeGreaterThan(estimateStaff(s, s.userFranchiseId))
  })
})

describe('expiring media offers', () => {
  const withOffers = () => {
    // Play into a later League Year so the Start of League Year hooks have run with offers on the table.
    for (let seed = 1; seed < 20; seed++) {
      const s = finishYear(start(seed), SUPPORTED)
      if (s.finances[s.userFranchiseId]!.media.opportunities.length) return s
    }
    throw new Error('no seed produced a media offer')
  }

  it('raises one optional decision per offer, once', () => {
    const s = withOffers()
    const opps = s.finances[s.userFranchiseId]!.media.opportunities
    for (const o of opps) {
      const d = s.decisions.find((x) => x.id === mediaDecisionId(o.id))
      expect(d?.kind).toBe('mediaOfferExpiring')
      expect(d?.mandatory).toBe(false)
    }
    expect(raiseMediaDecisions(s).decisions).toHaveLength(s.decisions.length)
  })

  it('closes the decision when the offer is answered', () => {
    const s = withOffers()
    const opp = s.finances[s.userFranchiseId]!.media.opportunities[0]!
    const answered = dropSettledMediaDecisions(respondToMediaOpportunity(s, s.userFranchiseId, opp.id, null))
    expect(answered.decisions.some((d) => d.id === mediaDecisionId(opp.id))).toBe(false)
  })

  it("doesn't block advancement, and lapses with the Start of League Year", () => {
    // A staff job left vacant over the winter does block it, so fill any first.
    const s = hireStaffAsSuggested(withOffers())
    expect(s.clock.phase).toBe('StartOfLeagueYear')
    const next = advance(s, { kind: 'endOfPhase' }).state
    expect(next.clock.phase).not.toBe('StartOfLeagueYear')
    expect(next.decisions.some((d) => d.kind === 'mediaOfferExpiring')).toBe(false)
  })
})

describe('roster philosophy before the forward pass', () => {
  it('locks to all running and ignores edits until passing is legal', async () => {
    const { effectiveTeamSettings, philosophyLocked } = await import('./league/teamSettings')
    const s = start()
    expect(philosophyLocked(s)).toBe(true)
    expect(setTeamSetting(s, s.userFranchiseId, 'offensivePhilosophy', 80)).toBe(s)
    expect(effectiveTeamSettings(s, mine(s)).offensivePhilosophy).toBe(0)
    const passing = {
      ...s,
      rules: { ...s.rules, enacted: { ...s.rules.enacted, FORWARD_PASS_ALLOWED: true } },
      events: { ...s.events, completed: { ...s.events.completed, FORWARD_PASS: {} as never } },
    }
    expect(philosophyLocked(passing)).toBe(false)
    expect(effectiveTeamSettings(passing, mine(passing)).offensivePhilosophy).toBe(mine(s).offensivePhilosophy)
    expect(mine(setTeamSetting(passing, s.userFranchiseId, 'offensivePhilosophy', 80)).offensivePhilosophy).toBe(80)
  })
})
