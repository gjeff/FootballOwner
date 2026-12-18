import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState, TeamSettings } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { hireStaffAsSuggested, nextPhase } from '../testSupport'
import { refreshAcquisitionDecision } from './market'
import { marginalWorth, pricing } from './pricing'
import { positionPay } from '../labor/market'
import { passWeight, unitWeight } from '../scouting/perception'

// Roster construction (Jeff, Dec 18; claude/Roster Construction - Findings and Proposal.md).

const era = getEra(1983)
const modern = (seed = 11) =>
  hireStaffAsSuggested(createNewGame({ startYear: 1983, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, leagueType: 'new', options: buildOptions('normal', era) }, seed))
const withSettings = (s: GameState, edit: Partial<TeamSettings>): GameState => ({
  ...s, franchises: s.franchises.map((f) => (f.id === s.userFranchiseId ? { ...f, settings: { ...f.settings, ...edit } } : f)),
})

describe('Team Settings in player value', () => {
  it('weighs each unit by its Team Philosophy share: 1 at the league default, stronger or weaker either side', () => {
    const s = modern()
    const me = s.userFranchiseId
    expect(unitWeight(s, me, 'QB')).toBeCloseTo(1)
    const offense = withSettings(s, { allocation: { offense: 100, defense: 0, specialTeams: 0 } })
    expect(unitWeight(offense, me, 'QB')).toBeCloseTo(1.3)
    expect(unitWeight(offense, me, 'DB')).toBeCloseTo(0.7)
    expect(unitWeight(offense, me, 'P')).toBeCloseTo(0.7)
  })

  it('reads each side of the ball from its own philosophy', () => {
    const s = withSettings(modern(), { offensivePhilosophy: 100, defensivePhilosophy: 0 })
    expect(passWeight(s, s.userFranchiseId, 'QB')).toBeGreaterThan(passWeight(s, s.userFranchiseId, 'DB'))
  })
})

describe('marginal worth', () => {
  it('prices a small upgrade on a starter like a backup, and an open starting spot in full', () => {
    const s = modern()
    const pr = pricing(s)
    const me = s.userFranchiseId
    const open = marginalWorth(s, pr, me, 'QB', [], 60)
    const small = marginalWorth(s, pr, me, 'QB', [59], 60)
    const big = marginalWorth(s, pr, me, 'QB', [40], 60)
    expect(small.role).toBe(0)
    expect(small.displaced).toBe(59)
    expect(small.worth).toBeLessThan(0.7 * open.worth)
    expect(big.worth).toBeGreaterThan(small.worth)
    expect(open.displaced).toBeNull()
  })
})

describe('pay by position', () => {
  it('pays positions differently once football is two-platoon, keeping the average at 1', () => {
    const s = modern()
    const scale = positionPay(s)
    expect(scale.QB!).toBeGreaterThan(scale.P! * 3)
    const roster = s.league.universe.roster as Record<string, number>
    const n = Object.values(roster).reduce((a, b) => a + b, 0)
    expect(Object.entries(roster).reduce((t, [pos, k]) => t + k * scale[pos]!, 0) / n).toBeCloseTo(1)
  })

  it('pays everyone alike in one-platoon football', () => {
    const s = createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'C', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 3)
    expect(new Set(Object.values(positionPay(s)))).toEqual(new Set([1]))
  })
})

describe('choices built on Team Settings (Jeff, Dec 18)', () => {
  it('rebuilds an open choice only when his settings changed since it was raised', () => {
    const s = nextPhase(modern(7))
    const d = s.decisions.find((x) => x.kind === 'personnelAcquisition')!
    expect(refreshAcquisitionDecision(s, d.id)).toBe(s)
    const changed = withSettings(s, { allocation: { offense: 0, defense: 100, specialTeams: 0 }, defensivePhilosophy: 0 })
    const next = refreshAcquisitionDecision(changed, d.id)
    expect(next).not.toBe(changed)
    const again = next.decisions.find((x) => x.kind === 'personnelAcquisition')!
    expect(again.refs.settingsKey).not.toBe(d.refs.settingsKey)
    // Rebuilt for a defense-first owner: his options lean to defenders.
    const DEFENSE = ['DL', 'EDGE', 'LB', 'DB']
    const positions = (x: GameState, id: string) => x.acquisition.offers[id]!.map((o) => x.players.find((p) => p.id === o.playerId)!.position)
    expect(positions(next, again.id).filter((p) => DEFENSE.includes(p)).length).toBeGreaterThanOrEqual(2)
    expect(refreshAcquisitionDecision(next, again.id)).toBe(next)
  }, 60000)
})
