import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from './league/difficulty'
import { createNewGame } from './league/newGame'
import { simulateOne } from './sim/harness'
import { readyToPlay } from './testSupport'

describe('readyToPlay', () => {
  const era = getEra(1983)
  const league = (leagueType: 'new' | 'existing') =>
    createNewGame({ startYear: 1983, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, leagueType, options: buildOptions('normal', era) }, 7)

  it('lets the simulation page play a new league nobody has signed for yet (Jeff, Dec 16)', () => {
    const s = league('new')
    const [a, b] = s.franchises
    const options = { homeId: a!.id, awayId: b!.id, teams: 'random' as const, games: 3, seed: 1 }
    expect(() => simulateOne(s, options, 0)).toThrow(/no players signed/)
    const ready = readyToPlay(s)
    for (let i = 0; i < 3; i++) expect(simulateOne(ready, options, i).plays.length).toBeGreaterThan(50)
    expect(ready.clock).toEqual(s.clock)
    expect(s.players.every((p) => !p.teamId)).toBe(true)
  })

  it('leaves a league with full rosters alone', () => {
    const s = league('existing')
    expect(readyToPlay(s)).toBe(s)
  })
})
