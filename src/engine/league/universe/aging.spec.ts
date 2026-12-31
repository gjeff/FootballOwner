import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { Player, Position } from '@/types/people'
import { closeScoutingYear } from '../../scouting/yearSteps'
import { ageThresholds } from '../../talent/thresholds'
import { createStaffedGame } from '../../testSupport'
import { createRng } from '../../util/rng'
import { buildOptions } from '../difficulty'
import { developPlayer, expectedFade } from './development'
import { footballCapability } from './ratings'

// How each position ages (Jeff, Dec 30): running backs at their best around 26 and 27 and gone
// soon after, quarterbacks lasting longest, and nobody fooled for long.

const s = createStaffedGame({ startYear: 1983, cityId: 'chicago-il', teamLocationName: 'X', leagueName: 'L', teamCount: 28, options: buildOptions('normal', getEra(1983)) }, 5)

/** The average path of ordinary players at a position from 22 on, by age. */
function path(position: Position): Record<number, number> {
  const rng = createRng(11)
  const th = ageThresholds(s, position)
  const model = s.players.find((p) => p.position === position)!
  let group: Player[] = Array.from({ length: 300 }, () => ({ ...model, seasons: 9, attributes: { ...model.attributes } }))
  const out: Record<number, number> = {}
  for (let age = 23; age <= 36; age++) {
    group = group.map((p) => developPlayer(p, age, th, 1, rng))
    out[age] = group.reduce((t, p) => t + footballCapability(p), 0) / group.length
  }
  return out
}
const best = (p: Record<number, number>) => Number(Object.entries(p).sort((a, b) => b[1] - a[1])[0]![0])

describe('aging by position', () => {
  it('a running back peaks around 26 or 27 and is well past it at 30', () => {
    const rb = path('RB')
    expect(best(rb)).toBeGreaterThanOrEqual(25)
    expect(best(rb)).toBeLessThanOrEqual(27)
    expect(rb[27]! - rb[30]!).toBeGreaterThan(4)
    expect(rb[27]! - rb[32]!).toBeGreaterThan(11)
  })
  it('nobody goes sooner than a running back or later than a quarterback', () => {
    const lost = (pos: Position) => { const p = path(pos); return p[best(p)]! - p[31]! }
    const [qb, rb] = [lost('QB'), lost('RB')]
    for (const pos of ['WR', 'TE', 'OL', 'DL', 'EDGE', 'LB', 'DB'] as Position[]) {
      expect(lost(pos), pos).toBeGreaterThan(qb)
      expect(lost(pos), pos).toBeLessThan(rb)
    }
  })
})

describe('what evaluators expect of age', () => {
  it('opinions of an old running back come down with him, and a young one\'s do not', () => {
    const team = s.userFranchiseId
    const back = s.players.find((p) => p.position === 'RB' && p.teamId === team)!
    const at = (age: number) => {
      const state = { ...s, players: s.players.map((p) => (p.id === back.id ? { ...p, birthYear: s.clock.leagueYear - age } : p)) }
      return closeScoutingYear(state).scouting.views[team]![back.id]!.coach!.run
    }
    expect(at(24) - at(31)).toBeGreaterThan(3)
    expect(expectedFade(back, 24, ageThresholds(s, 'RB'))).toBe(back.attributes)
  })
})
