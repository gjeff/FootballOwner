import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { acquisitionOf } from '../players/acquisition'
import { createStaffedGame } from '../testSupport'
import { signPlayer } from './contracts'
import { openBook, valueOf } from './pricing'
import { acceptDeal, exploreTradeOffers } from './requests'

// Shopping a player around, and the record of how he came (Jeff, Dec 28).

const start = (seed = 3) =>
  createStaffedGame({ startYear: 1966, cityId: 'chicago-il', teamLocationName: 'X', leagueName: 'L', teamCount: 24, options: buildOptions('normal', getEra(1966)) }, seed)
const best = (s: GameState, position?: string) => {
  const book = openBook(s, s.userFranchiseId, Infinity)
  return s.players.filter((p) => p.teamId === s.userFranchiseId && (!position || p.position === position)).sort((a, b) => valueOf(s, book, b) - valueOf(s, book, a))[0]!
}

describe('shopping a star', () => {
  // A league where his quarterback is one of the ten best (the other's is among the worst: nobody asks for him).
  const s = start(5)
  const qb = best(s, 'QB')
  const offers = exploreTradeOffers(s, qb.id).deals

  it('finds a club that wants the starting quarterback, with an opinion from each of the staff', () => {
    expect(offers.length).toBeGreaterThan(0)
    for (const d of offers) expect(d.kind === 'trade' && d.voices!.map((v) => v.who)).toEqual(['coach', 'gm', 'scout'])
  })

  it('can be accepted as offered, and records where he went', () => {
    const { state, ok } = acceptDeal(s, offers[0]!)
    expect(ok).toBe(true)
    const p = state.players.find((x) => x.id === qb.id)!
    expect(p.teamId).not.toBe(s.userFranchiseId)
    expect(acquisitionOf(state, p).current).toBe('Acquired via trade with X, 1966')
  })
})

describe('how he was acquired', () => {
  const s = start()
  const free = s.players.find((p) => !p.teamId)!
  const at = (phase: GameState['clock']['phase'], gameWeek: number | null): GameState => ({ ...s, clock: { ...s.clock, phase, gameWeek } })
  const signed = (x: GameState) => signPlayer(x, free.id, s.userFranchiseId, { salary: 1500, years: 2 })
  const who = (x: GameState) => x.players.find((p) => p.id === free.id)!

  it('says when he signed and for how much', () => {
    expect(acquisitionOf(s, who(signed(at('FreeAgency', null)))).current).toBe('Acquired in Free Agency, 1966, for $1,500 a year')
    expect(acquisitionOf(s, who(signed(at('RegularSeason', 4)))).current).toBe('Signed as a free agent, Week 4, 1966, for $1,500 a year')
  })

  it('is not changed by a new contract with the same club', () => {
    const again = signPlayer(signed(at('FreeAgency', null)), free.id, s.userFranchiseId, { salary: 9000, years: 3 })
    expect(who(again).moves).toHaveLength(1)
  })

  it('gives the round, the pick and the overall number of a drafted player', () => {
    const p = { ...free, teamId: s.userFranchiseId, drafted: { year: 1973, round: 2, overall: 42, teamId: s.userFranchiseId, pick: 12 } }
    expect(acquisitionOf(s, p).current).toBe('Drafted 2nd round, pick #12 (#42 overall), in 1973')
  })
})
