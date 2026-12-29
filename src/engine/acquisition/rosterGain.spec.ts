import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState, TeamSettings } from '@/types/game'
import type { Position } from '@/types/people'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { actualPassRun, passWeight, positionLevel, startersFor } from '../scouting/perception'
import { createStaffedGame, nextPhase, SUPPORTED } from '../testSupport'
import { pricing, rosterGain } from './pricing'

// Choices compared across positions (Jeff, Dec 29: a backup quarterback in every first round, and
// hardly a defender).

const era = getEra(2026)
const s = createNewGame({ startYear: 2026, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.min, options: buildOptions('normal', era) }, 3)
const OFFENSE: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL']
const DEFENSE: Position[] = ['DL', 'EDGE', 'LB', 'DB']
const withSettings = (over: Partial<TeamSettings>): GameState => ({ ...s, franchises: s.franchises.map((f) => (f.id === s.userFranchiseId ? { ...f, settings: { ...f.settings, ...over } } : f)) })

/** How an average starter at the position rates for the owner, on the shared scale. */
function averageStarter(g: GameState, pos: Position): number {
  const pw = passWeight(g, g.userFranchiseId, pos)
  const n = startersFor(g)[pos] * g.franchises.length
  const xs = g.players.filter((p) => p.position === pos).map(actualPassRun).map((x) => x.run * (1 - pw) + x.pass * pw).sort((a, b) => b - a).slice(0, n)
  return xs.reduce((a, b) => a + b, 0) / xs.length + positionLevel(g, g.userFranchiseId, pos)
}
const side = (g: GameState, list: Position[]) => {
  const n = startersFor(g)
  return list.reduce((t, p) => t + n[p] * averageStarter(g, p), 0) / list.reduce((t, p) => t + n[p], 0)
}

describe('values across positions', () => {
  it('rates an average starter alike on offense and defense', () => {
    const base = withSettings({ offensivePhilosophy: 55, defensivePhilosophy: 55 })
    expect(Math.abs(side(base, OFFENSE) - side(base, DEFENSE))).toBeLessThan(2)
  })
  it("a pass-first philosophy favors receivers over backs, not offense over defense", () => {
    const pass = withSettings({ offensivePhilosophy: 95, defensivePhilosophy: 55 })
    const run = withSettings({ offensivePhilosophy: 10, defensivePhilosophy: 55 })
    expect(averageStarter(pass, 'WR')).toBeGreaterThan(averageStarter(run, 'WR'))
    expect(averageStarter(pass, 'RB')).toBeLessThan(averageStarter(run, 'RB'))
    expect(Math.abs(side(pass, OFFENSE) - side(run, OFFENSE))).toBeLessThan(2)
  })
})

describe('what a choice adds', () => {
  const pr = pricing(s)
  const gain = (pos: Position, depth: number[], value: number) => rosterGain(s, pr, pos, depth, value)
  it('counts a second quarterback behind a good one for next to nothing', () => {
    expect(gain('QB', [80, 55], 66)).toBeLessThan(gain('DB', [60, 60, 60, 58, 50], 62))
    expect(gain('QB', [80, 55], 66)).toBeLessThan(gain('EDGE', [62, 60, 50], 63))
  })
  it('still puts a quarterback first for a team without one', () => {
    for (const pos of ['WR', 'DB', 'OL', 'EDGE'] as const) expect(gain('QB', [], 66)).toBeGreaterThan(gain(pos, [], 66))
  })
})

describe('the choices on draft day', () => {
  const allOffense = { offense: 95, defense: 3, specialTeams: 2 }
  const even = { offense: 49, defense: 49, specialTeams: 2 }
  const start = (allocation: TeamSettings['allocation']) => {
    let g = createStaffedGame({ startYear: 2026, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.min, options: buildOptions('normal', era) }, 3)
    g = { ...g, franchises: g.franchises.map((f) => (f.id === g.userFranchiseId ? { ...f, settings: { ...f.settings, allocation } } : f)) }
    for (let i = 0; i < 4 && g.clock.phase !== 'Draft'; i++) g = nextPhase(g, SUPPORTED)
    const d = g.decisions.find((x) => typeof x.refs.draftPick === 'string')!
    return { d, positions: g.acquisition.offers[d.id]!.filter((o) => o.kind === 'draft').map((o) => g.players.find((p) => p.id === o.playerId)!.position), first: g.acquisition.offers[d.id]![0]!.playerId }
  }
  it('gives each side of the ball its share, and still leads with the GM\'s pick', () => {
    const { d, positions, first } = start(even)
    expect(positions.filter((p) => OFFENSE.includes(p)).length).toBeGreaterThanOrEqual(2)
    expect(positions.filter((p) => DEFENSE.includes(p)).length).toBeGreaterThanOrEqual(2)
    expect(first).toBe(d.refs.suggestedId)
  }, 120000)
  it('leaves an all-offense owner his offense', () => {
    expect(start(allOffense).positions.filter((p) => OFFENSE.includes(p)).length).toBeGreaterThanOrEqual(4)
  }, 120000)
})
